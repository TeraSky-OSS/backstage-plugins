import express from 'express';
import Router from 'express-promise-router';
import {
  LoggerService,
  PermissionsService,
  DiscoveryService,
  AuthService,
  HttpAuthService,
} from '@backstage/backend-plugin-api';
import { AuthorizeResult, BasicPermission } from '@backstage/plugin-permission-common';
import { KubernetesService } from './KubernetesService';
import {
  listClaimsPermission,
  listCompositeResourcesPermission,
  listManagedResourcesPermission,
  showEventsClaimsPermission,
  showEventsCompositeResourcesPermission,
  showEventsManagedResourcesPermission,
  listManagedResourceDefinitionsPermission,
} from '@terasky/backstage-plugin-crossplane-common';

export interface RouterOptions {
  logger: LoggerService;
  permissions: PermissionsService;
  discovery: DiscoveryService;
  auth: AuthService;
  httpAuth: HttpAuthService;
  kubernetesService: KubernetesService;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { permissions, httpAuth, kubernetesService } = options;
  const router = Router();
  router.use(express.json());

  // Resolves the calling user's credentials and checks that every given
  // permission is allowed for them. Responds with 403 and returns undefined
  // otherwise.
  const authorizeRequest = async (
    req: express.Request,
    res: express.Response,
    requiredPermissions: BasicPermission[],
  ) => {
    const credentials = await httpAuth.credentials(req);
    const decisions = await permissions.authorize(
      requiredPermissions.map(permission => ({ permission })),
      { credentials },
    );
    if (decisions.some(d => d.result !== AuthorizeResult.ALLOW)) {
      res.status(403).json({ error: 'Unauthorized' });
      return undefined;
    }
    return credentials;
  };

  router.post('/resources', async (req, res) => {
    const credentials = await authorizeRequest(req, res, [
      listClaimsPermission,
      listCompositeResourcesPermission,
      listManagedResourcesPermission,
    ]);
    if (!credentials) return;

    const resources = await kubernetesService.getResources(req.body, credentials);
    res.json(resources);
  });

  router.get('/events', async (req, res) => {
    const credentials = await authorizeRequest(req, res, [
      showEventsClaimsPermission,
      showEventsCompositeResourcesPermission,
      showEventsManagedResourcesPermission,
    ]);
    if (!credentials) return;

    const { clusterName, namespace, resourceName, resourceKind } = req.query;
    if (!clusterName || !namespace || !resourceName || !resourceKind ||
        typeof clusterName !== 'string' || typeof namespace !== 'string' ||
        typeof resourceName !== 'string' || typeof resourceKind !== 'string') {
      res.status(400).json({ error: 'Missing required query parameters' });
      return;
    }

    const events = await kubernetesService.getEvents({
      clusterName,
      namespace,
      resourceName,
      resourceKind,
    }, credentials);
    res.json(events);
  });

  router.get('/graph', async (req, res) => {
    const credentials = await authorizeRequest(req, res, [
      listClaimsPermission,
      listCompositeResourcesPermission,
      listManagedResourcesPermission,
    ]);
    if (!credentials) return;

    const { 
      clusterName, 
      namespace, 
      xrdName, 
      xrdId, 
      claimId, 
      claimName,
      claimGroup,
      claimVersion,
      claimPlural,
    } = req.query;
    if (!clusterName || !namespace || !xrdName || !xrdId || !claimId || !claimName ||
        !claimGroup || !claimVersion || !claimPlural ||
        typeof clusterName !== 'string' || typeof namespace !== 'string' ||
        typeof xrdName !== 'string' || typeof xrdId !== 'string' ||
        typeof claimId !== 'string' || typeof claimName !== 'string' ||
        typeof claimGroup !== 'string' || typeof claimVersion !== 'string' ||
        typeof claimPlural !== 'string') {
      res.status(400).json({ error: 'Missing required query parameters' });
      return;
    }

    const graph = await kubernetesService.getResourceGraph({
      clusterName,
      namespace,
      xrdName,
      xrdId,
      claimId,
      claimName,
      claimGroup,
      claimVersion,
      claimPlural,
    }, credentials);
    res.json(graph);
  });

  router.get('/v2/graph', async (req, res) => {
    const credentials = await authorizeRequest(req, res, [
      listCompositeResourcesPermission,
      listManagedResourcesPermission,
    ]);
    if (!credentials) return;

    const { 
      clusterName, 
      namespace, 
      name,
      group,
      version,
      plural,
      scope,
    } = req.query;
    if (!clusterName || !namespace || !name || !group || !version || !plural || !scope ||
        typeof clusterName !== 'string' || typeof namespace !== 'string' ||
        typeof name !== 'string' || typeof group !== 'string' ||
        typeof version !== 'string' || typeof plural !== 'string' ||
        typeof scope !== 'string' ||
        !['Namespaced', 'Cluster'].includes(scope)) {
      res.status(400).json({ error: 'Missing required query parameters' });
      return;
    }

    const graph = await kubernetesService.getV2ResourceGraph({
      clusterName,
      namespace,
      name,
      group,
      version,
      plural,
      scope: scope as 'Namespaced' | 'Cluster',
    }, credentials);
    res.json(graph);
  });

  router.get('/managed-resource-definitions', async (req, res) => {
    const credentials = await authorizeRequest(req, res, [
      listManagedResourceDefinitionsPermission,
    ]);
    if (!credentials) return;

    const { clusterName, providerName } = req.query;
    if (!clusterName || typeof clusterName !== 'string') {
      res.status(400).json({ error: 'Missing required query parameter: clusterName' });
      return;
    }

    const result = await kubernetesService.getManagedResourceDefinitions(
      clusterName,
      credentials,
      typeof providerName === 'string' ? providerName : undefined,
    );
    res.json(result);
  });

  return router;
}