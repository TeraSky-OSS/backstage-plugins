import { Config } from '@backstage/config';
import express from 'express';
import {
  LoggerService,
  PermissionsService,
  AuthService,
  HttpAuthService,
  UserInfoService,
  BackstageCredentials,
} from '@backstage/backend-plugin-api';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { SpectroCloudClient } from './client/SpectroCloudClient';
import {
  downloadKubeconfigPermission,
  viewClusterInfoPermission,
  viewPackValuesPermission,
  viewPackManifestsPermission,
  viewProfileInfoPermission,
  createClusterPermission,
} from '@terasky/backstage-plugin-spectrocloud-common';
import { getSessionTokenByEmail } from './tokenCache';

export interface RouterOptions {
  logger: LoggerService;
  config: Config;
  permissions: PermissionsService;
  auth: AuthService;
  httpAuth: HttpAuthService;
  userInfo: UserInfoService;
  catalog: CatalogService;
}

// How long a resolved userEntityRef -> email mapping is kept in memory
const USER_EMAIL_CACHE_TTL_MS = 5 * 60 * 1000;

interface SpectroCloudClientConfig {
  url: string;
  tenant: string;
  apiToken: string;
  name?: string;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { logger, config, permissions, auth, httpAuth, userInfo, catalog } = options;
  
  const router = express.Router();
  router.use(express.json());

  // Load SpectroCloud configuration (object with environments array)
  const spectroCloudConfig = config.getOptionalConfig('spectrocloud');
  const enablePermissions = spectroCloudConfig?.getOptionalBoolean('enablePermissions') ?? false;
  
  const spectroCloudConfigs: SpectroCloudClientConfig[] = [];
  const environmentsArray = spectroCloudConfig?.getOptionalConfigArray('environments');
  
  if (environmentsArray) {
    for (const cfg of environmentsArray) {
      spectroCloudConfigs.push({
        url: cfg.getString('url'),
        tenant: cfg.getString('tenant'),
        apiToken: cfg.getString('apiToken'),
        name: cfg.getOptionalString('name'),
      });
    }
  }

  const getHeader = (req: express.Request, name: string): string | undefined => {
    const value = req.headers[name];
    return Array.isArray(value) ? value[0] : value;
  };

  // Cache of userEntityRef -> verified (lower-cased) emails
  const userEmailCache = new Map<string, { emails: string[]; expiresAt: number }>();

  /**
   * Resolve the email addresses that belong to the authenticated Backstage
   * user of this request. The identity comes from the verified Backstage
   * credentials; the email comes from the user's catalog entity. Returns an
   * empty list for non-user principals or when nothing can be resolved.
   */
  const getVerifiedUserEmails = async (req: express.Request): Promise<string[]> => {
    try {
      const credentials = await httpAuth.credentials(req, { allow: ['user'] });
      const { userEntityRef } = await userInfo.getUserInfo(credentials);

      const cached = userEmailCache.get(userEntityRef);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.emails;
      }

      // Reading the caller's own user entity is an identity lookup, not an
      // authorization decision, so the plugin's own credentials are used to
      // make sure it is readable.
      const entity = await catalog.getEntityByRef(userEntityRef, {
        credentials: await auth.getOwnServiceCredentials(),
      });
      const email = (entity?.spec as { profile?: { email?: unknown } } | undefined)
        ?.profile?.email;
      const emails =
        typeof email === 'string' && email.trim() ? [email.trim().toLowerCase()] : [];

      userEmailCache.set(userEntityRef, {
        emails,
        expiresAt: Date.now() + USER_EMAIL_CACHE_TTL_MS,
      });
      return emails;
    } catch (error) {
      logger.debug(`Could not resolve email of the authenticated user: ${error}`);
      return [];
    }
  };

  // Helper to get client for a request
  const getClient = async (req: express.Request, res: express.Response, instanceName?: string): Promise<SpectroCloudClient | undefined> => {
    if (spectroCloudConfigs.length === 0) {
      return undefined;
    }

    let clientConfig = spectroCloudConfigs[0];
    
    if (instanceName) {
      const found = spectroCloudConfigs.find(cfg => cfg.name === instanceName);
      if (found) {
        clientConfig = found;
      }
    }

    // Look up the user's cached Palette (HS256) session token.
    //
    // The frontend sends the Palette email in `x-spectrocloud-user-email`.
    // That header is client controlled, so it is only used when it matches
    // an email that belongs to the verified Backstage user making the
    // request (from the catalog user entity's spec.profile.email). Otherwise
    // it is ignored, so a caller can never select another user's session.
    let userToken: string | undefined;
    let needsReAuth = false;

    const headerEmail = getHeader(req, 'x-spectrocloud-user-email');

    if (headerEmail) {
      const verifiedEmails = await getVerifiedUserEmails(req);
      if (verifiedEmails.includes(headerEmail.trim().toLowerCase())) {
        const cachedToken = getSessionTokenByEmail(headerEmail.trim());
        if (cachedToken) {
          userToken = cachedToken;
        } else {
          logger.warn(`No cached token found for user: ${headerEmail} - user needs to re-authenticate`);
          needsReAuth = true;
        }
      } else {
        logger.warn(
          'Ignoring x-spectrocloud-user-email header: it does not match the email of the authenticated Backstage user',
        );
      }
    }

    // Fallback: Try custom header
    if (!userToken) {
      const oidcToken = getHeader(req, 'x-spectrocloud-token');
      if (oidcToken) {
        userToken = oidcToken;
        needsReAuth = false; // Token provided directly
      }
    }
    
    // Add header to indicate re-auth is needed (but allow request to proceed with fallback)
    if (needsReAuth) {
      res.setHeader('X-SpectroCloud-ReAuth-Required', 'true');
    }
    
    if (!userToken && !clientConfig.apiToken) {
      // No token and no fallback - cannot proceed
      logger.error('No authentication token available and no fallback API token configured');
      return undefined;
    }
    
    if (!userToken) {
      logger.warn('No user token available - backend will use fallback API token');
    }

    return new SpectroCloudClient(
      {
        url: clientConfig.url,
        tenant: clientConfig.tenant,
        apiToken: clientConfig.apiToken, // Fallback
        userToken, // Preferred if provided
        instanceName: clientConfig.name,
      },
      logger,
    );
  };

  // Helper to check permission against the credentials of the caller.
  // Never authorize with the plugin's own service credentials: service
  // principals are always allowed by the permission framework.
  const checkPermission = async (
    req: express.Request,
    permission: typeof downloadKubeconfigPermission,
  ): Promise<boolean> => {
    if (!enablePermissions) {
      return true;
    }

    try {
      const credentials: BackstageCredentials = await httpAuth.credentials(req);
      const authorized = await permissions.authorize(
        [{ permission }],
        { credentials }
      );
      return authorized.every(a => a.result === AuthorizeResult.ALLOW);
    } catch (error) {
      logger.warn(`Permission check failed: ${error}`);
      return false;
    }
  };

  // Health check
  router.get('/health', (_, response) => {
    response.json({ status: 'ok' });
  });

  // Debug endpoint to check authentication
  router.get('/auth/debug', async (req, res) => {
    const oidcToken = req.headers['x-spectrocloud-token'] as string | undefined;
    
    return res.json({
      hasOidcToken: !!oidcToken,
      tokenLength: oidcToken?.length || 0,
      tokenPrefix: oidcToken ? `${oidcToken.substring(0, 20)  }...` : 'none',
      headers: Object.keys(req.headers),
    });
  });

  // Get user's accessible projects
  router.get('/users/me/projects', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewClusterInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster info view not allowed' });
    }

    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const paletteUser = await client.getUserInfo();
      const projectPermissions = paletteUser.status?.projectPermissions || {};
      const projectUids = Object.keys(projectPermissions);
      
      // Get project names from the projects API
      const allProjects = await client.getAllProjects();
      const accessibleProjects = allProjects
        .filter(p => projectUids.includes(p.metadata.uid))
        .map(p => ({
          uid: p.metadata.uid,
          name: p.metadata.name,
        }));
      
      logger.info(`User has access to ${accessibleProjects.length} projects`);
      return res.json({ projects: accessibleProjects });
    } catch (error) {
      logger.error(`Failed to get user projects: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get user projects' 
      });
    }
  });

  // Get all clusters (basic metadata)
  router.get('/clusters', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewClusterInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster info view not allowed' });
    }

    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const clusters = await client.getAllClusters();
      logger.info(`Successfully fetched ${clusters.length} clusters from SpectroCloud API`);
      logger.debug(`Cluster UIDs: ${clusters.map(c => c.metadata.uid).join(', ')}`);
      return res.json({ clusters });
    } catch (error) {
      logger.error(`Failed to get clusters: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get clusters' 
      });
    }
  });

  // Get kubeconfig for a cluster
  router.get('/clusters/:clusterUid/kubeconfig', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, downloadKubeconfigPermission)) {
      return res.status(403).json({ error: 'Permission denied: kubeconfig download not allowed' });
    }

    const { clusterUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;
    const frp = req.query.frp !== 'false'; // Default to true

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const kubeconfig = await client.getClientKubeConfig(clusterUid, projectUid, frp);
      
      if (!kubeconfig) {
        return res.status(404).json({ error: 'Kubeconfig not found' });
      }

      res.setHeader('Content-Type', 'application/x-yaml');
      res.setHeader('Content-Disposition', `attachment; filename="${clusterUid}-kubeconfig.yaml"`);
      return res.send(kubeconfig);
    } catch (error) {
      logger.error(`Failed to get kubeconfig for cluster ${clusterUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get kubeconfig' 
      });
    }
  });

  // Get cluster details
  router.get('/clusters/:clusterUid', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewClusterInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster info view not allowed' });
    }

    const { clusterUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const cluster = await client.getCluster(clusterUid, projectUid);
      
      if (!cluster) {
        return res.status(404).json({ error: 'Cluster not found' });
      }

      return res.json(cluster);
    } catch (error) {
      logger.error(`Failed to get cluster ${clusterUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get cluster' 
      });
    }
  });

  // ===== Virtual Clusters Routes =====

  // Get all virtual clusters (filtered by user permissions)
  router.get('/virtualclusters', async (req, res) => {
    // Check permission (reuse cluster permission for now)
    if (!await checkPermission(req, viewClusterInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: virtual cluster info view not allowed' });
    }

    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const virtualClusters = await client.getAllVirtualClusters();
      logger.info(`Successfully fetched ${virtualClusters.length} virtual clusters from SpectroCloud API`);
      logger.debug(`Virtual Cluster UIDs: ${virtualClusters.map(vc => vc.metadata.uid).join(', ')}`);
      return res.json({ virtualClusters });
    } catch (error) {
      logger.error(`Failed to get virtual clusters: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get virtual clusters' 
      });
    }
  });

  // Get virtual cluster details
  router.get('/virtualclusters/:clusterUid', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewClusterInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: virtual cluster info view not allowed' });
    }

    const { clusterUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const virtualCluster = await client.getVirtualCluster(clusterUid, projectUid);
      
      if (!virtualCluster) {
        return res.status(404).json({ error: 'Virtual cluster not found' });
      }

      return res.json(virtualCluster);
    } catch (error) {
      logger.error(`Failed to get virtual cluster ${clusterUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get virtual cluster' 
      });
    }
  });

  /**
   * Get cluster group details
   */
  router.get('/clustergroups/:clusterGroupUid', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewClusterInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster group view not allowed' });
    }

    const { clusterGroupUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const clusterGroup = await client.getClusterGroup(clusterGroupUid, projectUid);
      
      if (!clusterGroup) {
        return res.status(404).json({ error: 'Cluster group not found' });
      }

      return res.json(clusterGroup);
    } catch (error) {
      logger.error(`Failed to get cluster group ${clusterGroupUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get cluster group' 
      });
    }
  });

  // Get kubeconfig for a virtual cluster
  router.get('/virtualclusters/:clusterUid/kubeconfig', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, downloadKubeconfigPermission)) {
      return res.status(403).json({ error: 'Permission denied: kubeconfig download not allowed' });
    }

    const { clusterUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;
    const frp = req.query.frp !== 'false'; // Default to true

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      // Virtual clusters use the same kubeconfig endpoint as regular clusters
      const kubeconfig = await client.getClientKubeConfig(clusterUid, projectUid, frp);
      
      if (!kubeconfig) {
        return res.status(404).json({ error: 'Kubeconfig not found for virtual cluster' });
      }

      res.setHeader('Content-Type', 'application/x-yaml');
      res.setHeader('Content-Disposition', `attachment; filename="${clusterUid}-vcluster-kubeconfig.yaml"`);
      return res.send(kubeconfig);
    } catch (error) {
      logger.error(`Failed to get kubeconfig for virtual cluster ${clusterUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get kubeconfig' 
      });
    }
  });

  // Get cluster profile details
  router.get('/profiles/:profileUid', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewProfileInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: profile info view not allowed' });
    }

    const { profileUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const profile = await client.getClusterProfile(profileUid, projectUid);
      
      if (!profile) {
        return res.status(404).json({ error: 'Profile not found' });
      }

      return res.json(profile);
    } catch (error) {
      logger.error(`Failed to get profile ${profileUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get profile' 
      });
    }
  });

  // Search profiles by names (POST with body containing names array)
  router.post('/profiles/search', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewProfileInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: profile info view not allowed' });
    }

    const { names } = req.body as { names?: string[] };
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    if (!names || !Array.isArray(names) || names.length === 0) {
      return res.status(400).json({ error: 'names array is required in request body' });
    }

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const profiles = await client.searchClusterProfilesByName(names, projectUid);
      return res.json({ profiles });
    } catch (error) {
      logger.error(`Failed to search profiles: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to search profiles' 
      });
    }
  });

  // Get cluster profiles with pack metadata (values, schema, presets)
  router.get('/clusters/:clusterUid/profiles', async (req, res) => {
    // Check permission - need pack values permission to see full pack details
    if (!await checkPermission(req, viewPackValuesPermission)) {
      return res.status(403).json({ error: 'Permission denied: pack values view not allowed' });
    }

    const { clusterUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const profiles = await client.getClusterProfiles(clusterUid, projectUid);
      return res.json(profiles);
    } catch (error) {
      logger.error(`Failed to get cluster profiles for ${clusterUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get cluster profiles' 
      });
    }
  });

  // Get pack manifest content
  router.get('/clusters/:clusterUid/pack/manifests/:manifestUid', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewPackManifestsPermission)) {
      return res.status(403).json({ error: 'Permission denied: pack manifests view not allowed' });
    }

    const { clusterUid, manifestUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const manifest = await client.getPackManifest(clusterUid, manifestUid, projectUid);
      
      if (!manifest) {
        return res.status(404).json({ error: 'Manifest not found' });
      }

      return res.json(manifest);
    } catch (error) {
      logger.error(`Failed to get manifest ${manifestUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get manifest' 
      });
    }
  });

  // ====================
  // Cluster Deployment Endpoints
  // ====================

  // Get all projects
  router.get('/projects', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewClusterInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster info view not allowed' });
    }

    const instanceName = req.query.instance as string | undefined;
    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const projects = await client.getAllProjects();
      return res.json({ projects });
    } catch (error) {
      logger.error(`Failed to get projects: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get projects' 
      });
    }
  });

  // Get cloud accounts for a cloud type
  router.get('/cloudaccounts/:cloudType', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewClusterInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster info view not allowed' });
    }

    const { cloudType } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const accounts = await client.getCloudAccounts(cloudType, projectUid);
      return res.json({ accounts });
    } catch (error) {
      logger.error(`Failed to get ${cloudType} cloud accounts: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get cloud accounts' 
      });
    }
  });

  // Get profiles for a project
  router.get('/projects/:projectUid/profiles', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewProfileInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: profile info view not allowed' });
    }

    const { projectUid } = req.params;
    const cloudType = req.query.cloudType as string | undefined;
    const profileType = req.query.profileType as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const profiles = await client.getProjectClusterProfiles(projectUid, cloudType, profileType);
      return res.json({ profiles });
    } catch (error) {
      logger.error(`Failed to get profiles for project ${projectUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get profiles' 
      });
    }
  });

  // Get profile with pack details
  router.get('/profiles/:profileUid/packs', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewPackValuesPermission)) {
      return res.status(403).json({ error: 'Permission denied: pack values view not allowed' });
    }

    const { profileUid } = req.params;
    const versionUid = req.query.versionUid as string | undefined;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const profile = await client.getProfileWithPacks(profileUid, versionUid, projectUid);
      
      if (!profile) {
        return res.status(404).json({ error: 'Profile not found' });
      }

      return res.json(profile);
    } catch (error) {
      logger.error(`Failed to get profile packs for ${profileUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get profile packs' 
      });
    }
  });

  // Create cluster (cloud type determined from request body)
  router.post('/clusters', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, createClusterPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster creation not allowed' });
    }

    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;
    const clusterConfig = req.body;

    if (!clusterConfig || !clusterConfig.spec || !clusterConfig.spec.cloudType) {
      return res.status(400).json({ error: 'Invalid cluster configuration: cloudType is required' });
    }

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      let result;
      const cloudType = clusterConfig.spec.cloudType.toLowerCase();

      switch (cloudType) {
        case 'eks':
          result = await client.createEKSCluster(clusterConfig, projectUid);
          break;
        case 'aws':
          result = await client.createAWSCluster(clusterConfig, projectUid);
          break;
        case 'aks':
          result = await client.createAKSCluster(clusterConfig, projectUid);
          break;
        case 'azure':
          result = await client.createAzureCluster(clusterConfig, projectUid);
          break;
        case 'vsphere':
          result = await client.createVSphereCluster(clusterConfig, projectUid);
          break;
        case 'nested':
        case 'virtual':
          result = await client.createVirtualCluster(clusterConfig, projectUid);
          break;
        default:
          return res.status(400).json({ error: `Unsupported cloud type: ${cloudType}` });
      }

      return res.status(201).json(result);
    } catch (error) {
      logger.error(`Failed to create cluster: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to create cluster' 
      });
    }
  });

  // Create a virtual cluster
  router.post('/virtualclusters', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, createClusterPermission)) {
      return res.status(403).json({ error: 'Permission denied: virtual cluster creation not allowed' });
    }

    const { clusterConfig } = req.body;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    // Validate required fields
    if (!clusterConfig?.metadata?.name) {
      return res.status(400).json({ error: 'Cluster name is required' });
    }

    if (!clusterConfig?.spec?.clusterConfig?.hostClusterConfig?.clusterGroup?.uid) {
      return res.status(400).json({ error: 'Cluster group UID is required' });
    }

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const result = await client.createVirtualCluster(clusterConfig, projectUid);
      
      logger.info(`Virtual cluster created: ${clusterConfig.metadata.name}`);
      return res.status(201).json(result);
    } catch (error) {
      logger.error(`Failed to create virtual cluster: ${error}`);
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to create virtual cluster'
      });
    }
  });

  // List cluster groups
  router.get('/clustergroups', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewClusterInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster info view not allowed' });
    }

    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const clusterGroups = await client.getClusterGroups(projectUid);
      return res.json(clusterGroups);
    } catch (error) {
      logger.error(`Failed to list cluster groups: ${error}`);
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to list cluster groups'
      });
    }
  });

  // Get profile variables
  router.get('/profiles/:profileUid/variables', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, createClusterPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster creation not allowed' });
    }

    const { profileUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const variables = await client.getProfileVariables(profileUid, projectUid);
      return res.json(variables);
    } catch (error) {
      logger.error(`Failed to get variables for profile ${profileUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get profile variables' 
      });
    }
  });

  // Get vSphere cloud account metadata (must come before generic route)
  router.get('/cloudaccounts/vsphere/:accountUid/metadata', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, createClusterPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster creation not allowed' });
    }

    const { accountUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const metadata = await client.getVSphereCloudAccountMetadata(accountUid, projectUid);
      return res.json(metadata);
    } catch (error) {
      logger.error(`Failed to get metadata for vSphere account ${accountUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get vSphere metadata' 
      });
    }
  });

  // Get vSphere compute cluster resources
  router.get('/cloudaccounts/vsphere/:accountUid/computecluster/resources', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, createClusterPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster creation not allowed' });
    }

    const { accountUid } = req.params;
    const datacenter = req.query.datacenter as string;
    const computecluster = req.query.computecluster as string;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    if (!datacenter || !computecluster) {
      return res.status(400).json({ error: 'datacenter and computecluster are required' });
    }

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const resources = await client.getVSphereComputeClusterResources(accountUid, datacenter, computecluster, projectUid);
      return res.json(resources);
    } catch (error) {
      logger.error(`Failed to get compute cluster resources: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get compute cluster resources' 
      });
    }
  });

  // Get specific cloud account details (generic route, must come after specific routes)
  router.get('/cloudaccounts/:cloudType/:accountUid', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, viewClusterInfoPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster info view not allowed' });
    }

    const { cloudType, accountUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const account = await client.getCloudAccount(cloudType, accountUid, projectUid);
      return res.json(account);
    } catch (error) {
      logger.error(`Failed to get cloud account ${accountUid}: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get cloud account' 
      });
    }
  });

  // Get user SSH keys
  router.get('/users/sshkeys', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, createClusterPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster creation not allowed' });
    }

    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const sshKeys = await client.getUserSSHKeys(projectUid);
      return res.json(sshKeys);
    } catch (error) {
      logger.error(`Failed to get SSH keys: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get SSH keys' 
      });
    }
  });

  // Get overlords
  router.get('/overlords', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, createClusterPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster creation not allowed' });
    }

    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const overlords = await client.getOverlords(projectUid);
      return res.json(overlords);
    } catch (error) {
      logger.error(`Failed to get overlords: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get overlords' 
      });
    }
  });

  // Get vSphere IP pools
  router.get('/overlords/vsphere/:overlordUid/pools', async (req, res) => {
    // Check permission
    if (!await checkPermission(req, createClusterPermission)) {
      return res.status(403).json({ error: 'Permission denied: cluster creation not allowed' });
    }

    const { overlordUid } = req.params;
    const projectUid = req.query.projectUid as string | undefined;
    const instanceName = req.query.instance as string | undefined;

    const client = await getClient(req, res, instanceName);
    
    if (!client) {
      logger.error('No SpectroCloud configuration found');
      return res.status(500).json({ error: 'No SpectroCloud configuration found' });
    }

    try {
      const ipPools = await client.getVSphereIPPools(overlordUid, projectUid);
      return res.json(ipPools);
    } catch (error) {
      logger.error(`Failed to get IP pools: ${error}`);
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get IP pools' 
      });
    }
  });

  return router;
}
