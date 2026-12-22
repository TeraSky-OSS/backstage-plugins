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
  showKyvernoReportsPermission,
  viewOverviewPermission,
  viewPolicyYAMLPermission,
} from '@terasky/backstage-plugin-kyverno-common';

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

  // Resolves the calling user's credentials and checks the given permissions
  // for them: all of them by default, or at least one with `anyOf`. Responds
  // with 403 and returns undefined otherwise.
  const authorizeRequest = async (
    req: express.Request,
    res: express.Response,
    requiredPermissions: BasicPermission[],
    { anyOf = false }: { anyOf?: boolean } = {},
  ) => {
    const credentials = await httpAuth.credentials(req);
    const decisions = await permissions.authorize(
      requiredPermissions.map(permission => ({ permission })),
      { credentials },
    );
    const allowed = decisions.map(d => d.result === AuthorizeResult.ALLOW);
    if (anyOf ? !allowed.some(Boolean) : !allowed.every(Boolean)) {
      res.status(403).json({ error: 'Unauthorized' });
      return undefined;
    }
    return credentials;
  };

  router.post('/reports', async (req, res) => {
    // The overview cards load the same reports, so either permission works.
    const credentials = await authorizeRequest(
      req,
      res,
      [showKyvernoReportsPermission, viewOverviewPermission],
      { anyOf: true },
    );
    if (!credentials) return;

    const reports = await kubernetesService.getPolicyReports(req.body, credentials);
    res.json({ items: reports });
  });

  router.get('/policy', async (req, res) => {
    const credentials = await authorizeRequest(req, res, [viewPolicyYAMLPermission]);
    if (!credentials) return;

    const { clusterName, namespace, policyName, source } = req.query;
    if (!clusterName || !policyName || typeof clusterName !== 'string' || typeof policyName !== 'string') {
      res.status(400).json({ error: 'Missing required query parameters' });
      return;
    }
    if (namespace !== undefined && typeof namespace !== 'string') {
      res.status(400).json({ error: 'Invalid namespace query parameter' });
      return;
    }

    const policy = await kubernetesService.getPolicy(
      credentials,
      clusterName,
      namespace || undefined,
      policyName,
      typeof source === 'string' ? source : undefined,
    );
    res.json({ policy });
  });

  router.post('/crossplane-reports', async (req, res) => {
    // The overview cards load the same reports, so either permission works.
    const credentials = await authorizeRequest(
      req,
      res,
      [showKyvernoReportsPermission, viewOverviewPermission],
      { anyOf: true },
    );
    if (!credentials) return;

    const reports = await kubernetesService.getCrossplanePolicyReports(req.body, credentials);
    res.json({ items: reports });
  });

  return router;
}
