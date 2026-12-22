import { Config } from '@backstage/config';
import express from 'express';
import Router from 'express-promise-router';
import {
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import { AuthorizeResult, BasicPermission } from '@backstage/plugin-permission-common';
import {
  showDeploymentResourcesDataPermission,
  supervisorResourceEditPermission,
  viewDeploymentHistoryPermission,
  viewDeploymentsUserEventsPermission,
  viewProjectDetailsPermission,
  vmPowerManagementPermission,
} from '@terasky/backstage-plugin-vcf-automation-common';
import { VcfAutomationService } from './services/VcfAutomationService';
import {
  getAllowedManifestKinds,
  validateManifestBody,
  validateManifestTarget,
} from './services/manifestKinds';

export interface RouterOptions {
  logger: LoggerService;
  config: Config;
  permissions: PermissionsService;
  httpAuth: HttpAuthService;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { logger, config, permissions, httpAuth } = options;

  const router = Router();
  router.use(express.json());

  const vcfService = new VcfAutomationService(config, logger);
  const allowedManifestKinds = getAllowedManifestKinds(config);

  // All VCF Automation calls run with the configured service account, so the
  // calling user must be authorized here before anything is sent upstream.
  // Responds with 403 and returns false unless the permission is allowed.
  const authorizeRequest = async (
    req: express.Request,
    res: express.Response,
    permission: BasicPermission,
  ): Promise<boolean> => {
    const credentials = await httpAuth.credentials(req);
    const [decision] = await permissions.authorize([{ permission }], { credentials });
    if (decision?.result !== AuthorizeResult.ALLOW) {
      res.status(403).json({ error: 'Unauthorized' });
      return false;
    }
    return true;
  };

  router.get('/health', (_, response) => {
    response.json({ status: 'ok' });
  });

  router.get('/deployments/:deploymentId/history', async (req, res) => {
    if (!(await authorizeRequest(req, res, viewDeploymentHistoryPermission))) return;
    const { deploymentId } = req.params;
    const instanceName = req.query.instance as string | undefined;
    const history = await vcfService.getDeploymentHistory(deploymentId, instanceName);
    res.json(history);
  });

  router.get('/deployments/:deploymentId/events', async (req, res) => {
    if (!(await authorizeRequest(req, res, viewDeploymentsUserEventsPermission))) return;
    const { deploymentId } = req.params;
    const instanceName = req.query.instance as string | undefined;
    const events = await vcfService.getDeploymentEvents(deploymentId, instanceName);
    res.json(events);
  });

  router.get('/deployments/:deploymentId/resources/:resourceId', async (req, res) => {
    if (!(await authorizeRequest(req, res, showDeploymentResourcesDataPermission))) return;
    const { deploymentId, resourceId } = req.params;
    const instanceName = req.query.instance as string | undefined;
    const resource = await vcfService.getResourceDetails(deploymentId, resourceId, instanceName);
    res.json(resource);
  });

  router.get('/projects/:projectId', async (req, res) => {
    if (!(await authorizeRequest(req, res, viewProjectDetailsPermission))) return;
    const { projectId } = req.params;
    const instanceName = req.query.instance as string | undefined;
    const project = await vcfService.getProjectDetails(projectId, instanceName);
    res.json(project);
  });

  router.get('/deployments/:deploymentId', async (req, res) => {
    if (!(await authorizeRequest(req, res, viewDeploymentHistoryPermission))) return;
    const { deploymentId } = req.params;
    const instanceName = req.query.instance as string | undefined;
    const deployment = await vcfService.getDeploymentDetails(deploymentId, instanceName);
    res.json(deployment);
  });

  router.get('/projects', async (req, res) => {
    if (!(await authorizeRequest(req, res, viewProjectDetailsPermission))) return;
    const instanceName = req.query.instance as string | undefined;
    const projects = await vcfService.getProjects(instanceName);
    res.json(projects);
  });

  router.get('/deployments', async (req, res) => {
    if (!(await authorizeRequest(req, res, viewDeploymentHistoryPermission))) return;
    const instanceName = req.query.instance as string | undefined;
    const deployments = await vcfService.getDeployments(instanceName);
    res.json(deployments);
  });

  router.get('/deployments/:deploymentId/resources', async (req, res) => {
    if (!(await authorizeRequest(req, res, showDeploymentResourcesDataPermission))) return;
    const { deploymentId } = req.params;
    const instanceName = req.query.instance as string | undefined;
    const resources = await vcfService.getDeploymentResources(deploymentId, instanceName);
    res.json(resources);
  });

  router.get('/supervisor-resources', async (req, res) => {
    if (!(await authorizeRequest(req, res, showDeploymentResourcesDataPermission))) return;
    const instanceName = req.query.instance as string | undefined;
    const resources = await vcfService.getSupervisorResources(instanceName);
    res.json(resources);
  });

  router.get('/supervisor-resources/:resourceId', async (req, res) => {
    if (!(await authorizeRequest(req, res, showDeploymentResourcesDataPermission))) return;
    const { resourceId } = req.params;
    const instanceName = req.query.instance as string | undefined;
    const resource = await vcfService.getSupervisorResource(resourceId, instanceName);
    res.json(resource);
  });

  router.get('/supervisor-namespaces', async (req, res) => {
    if (!(await authorizeRequest(req, res, showDeploymentResourcesDataPermission))) return;
    const instanceName = req.query.instance as string | undefined;
    const namespaces = await vcfService.getSupervisorNamespaces(instanceName);
    res.json(namespaces);
  });

  router.get('/supervisor-namespaces/:namespaceId', async (req, res) => {
    if (!(await authorizeRequest(req, res, showDeploymentResourcesDataPermission))) return;
    const { namespaceId } = req.params;
    const instanceName = req.query.instance as string | undefined;
    const namespace = await vcfService.getSupervisorNamespace(namespaceId, instanceName);
    res.json(namespace);
  });

  // VM Power Management for deployment-managed VMs
  router.get('/resources/:resourceId/power-actions/:action', async (req, res) => {
    if (!(await authorizeRequest(req, res, showDeploymentResourcesDataPermission))) return undefined;
    const { resourceId, action } = req.params;
    const instanceName = req.query.instance as string | undefined;

    if (action !== 'PowerOn' && action !== 'PowerOff') {
      return res.status(400).json({ error: 'Invalid action. Must be PowerOn or PowerOff' });
    }

    const result = await vcfService.checkVmPowerAction(resourceId, action, instanceName);
    return res.json(result);
  });

  router.post('/resources/:resourceId/power-actions/:action', async (req, res) => {
    if (!(await authorizeRequest(req, res, vmPowerManagementPermission))) return undefined;
    const { resourceId, action } = req.params;
    const instanceName = req.query.instance as string | undefined;

    if (action !== 'PowerOn' && action !== 'PowerOff') {
      return res.status(400).json({ error: 'Invalid action. Must be PowerOn or PowerOff' });
    }

    const result = await vcfService.executeVmPowerAction(resourceId, action, instanceName);
    return res.json(result);
  });

  // VM Power Management for standalone VMs
  router.get('/standalone-vms/:namespaceUrnId/:namespaceName/:vmName/status', async (req, res) => {
    if (!(await authorizeRequest(req, res, showDeploymentResourcesDataPermission))) return undefined;
    const { namespaceUrnId, namespaceName, vmName } = req.params;
    const instanceName = req.query.instance as string | undefined;

    const result = await vcfService.getStandaloneVmStatus(namespaceUrnId, namespaceName, vmName, instanceName);
    return res.json(result);
  });

  router.put('/standalone-vms/:namespaceUrnId/:namespaceName/:vmName/power-state', async (req, res) => {
    if (!(await authorizeRequest(req, res, vmPowerManagementPermission))) return undefined;
    const { namespaceUrnId, namespaceName, vmName } = req.params;
    const { powerState } = req.body ?? {};
    const instanceName = req.query.instance as string | undefined;

    if (powerState !== 'PoweredOn' && powerState !== 'PoweredOff') {
      return res.status(400).json({ error: 'Invalid powerState. Must be PoweredOn or PoweredOff' });
    }

    // The power permission only covers the power state, so the VM object that
    // is written back is the current one read from the API, never the
    // client-supplied `vmData` (which could carry any other spec change).
    const currentVm = await vcfService.getStandaloneVmStatus(namespaceUrnId, namespaceName, vmName, instanceName);
    if (!currentVm || 'error' in currentVm) {
      // Reading the current VM failed, so nothing is written. Report it as a
      // failure so the frontend shows an error instead of success.
      return res.status(502).json(currentVm ?? { error: 'Failed to read the current VM' });
    }

    const result = await vcfService.executeStandaloneVmPowerAction(namespaceUrnId, namespaceName, vmName, powerState, currentVm, instanceName);
    return res.json(result);
  });

  // Supervisor Resource Manifest Management
  //
  // Both routes require the edit permission: the frontend only fetches raw
  // manifests to populate the manifest editor, which it shows only to users
  // with supervisorResourceEditPermission.
  router.get('/supervisor-resource-manifest/:namespaceUrnId/:namespaceName/:resourceName', async (req, res) => {
    if (!(await authorizeRequest(req, res, supervisorResourceEditPermission))) return undefined;
    const { namespaceUrnId, namespaceName, resourceName } = req.params;
    const instanceName = req.query.instance as string | undefined;
    const apiVersion = req.query.apiVersion;
    const kind = req.query.kind;

    if (!apiVersion || !kind) {
      return res.status(400).json({ error: 'apiVersion and kind query parameters are required' });
    }
    const targetError = validateManifestTarget(apiVersion, kind, allowedManifestKinds);
    if (targetError) {
      return res.status(400).json({ error: targetError });
    }

    const result = await vcfService.getSupervisorResourceManifest(
      namespaceUrnId, namespaceName, resourceName, apiVersion as string, kind as string, instanceName,
    );
    return res.json(result);
  });

  router.put('/supervisor-resource-manifest/:namespaceUrnId/:namespaceName/:resourceName', async (req, res) => {
    if (!(await authorizeRequest(req, res, supervisorResourceEditPermission))) return undefined;
    const { namespaceUrnId, namespaceName, resourceName } = req.params;
    const { manifest } = req.body ?? {};
    const instanceName = req.query.instance as string | undefined;
    const apiVersion = req.query.apiVersion;
    const kind = req.query.kind;

    if (!manifest) {
      return res.status(400).json({ error: 'manifest is required' });
    }
    if (!apiVersion || !kind) {
      return res.status(400).json({ error: 'apiVersion and kind query parameters are required' });
    }
    const targetError = validateManifestTarget(apiVersion, kind, allowedManifestKinds);
    if (targetError) {
      return res.status(400).json({ error: targetError });
    }
    const bodyError = validateManifestBody(manifest, {
      apiVersion: apiVersion as string,
      kind: kind as string,
      namespaceName,
      resourceName,
    });
    if (bodyError) {
      return res.status(400).json({ error: bodyError });
    }

    const result = await vcfService.updateSupervisorResourceManifest(
      namespaceUrnId, namespaceName, resourceName, apiVersion as string, kind as string, manifest, instanceName,
    );
    return res.json(result);
  });

  // Invalid input detected by the service (for example a "." or ".." path
  // segment) is reported as a 400 instead of a generic server error.
  router.use(
    (error: Error, _req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (error instanceof InputError || error?.name === 'InputError') {
        res.status(400).json({ error: error.message });
        return;
      }
      next(error);
    },
  );

  return router;
}
