import request from 'supertest';
import express from 'express';
import { createRouter } from './router';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  showDeploymentResourcesDataPermission,
  supervisorResourceEditPermission,
  viewDeploymentHistoryPermission,
  viewDeploymentsUserEventsPermission,
  viewProjectDetailsPermission,
  vmPowerManagementPermission,
} from '@terasky/backstage-plugin-vcf-automation-common';

const mockVcfService = {
  getDeploymentHistory: jest.fn(),
  getDeploymentEvents: jest.fn(),
  getResourceDetails: jest.fn(),
  getProjectDetails: jest.fn(),
  getDeploymentDetails: jest.fn(),
  getProjects: jest.fn(),
  getDeployments: jest.fn(),
  getDeploymentResources: jest.fn(),
  getSupervisorResources: jest.fn(),
  getSupervisorResource: jest.fn(),
  getSupervisorNamespaces: jest.fn(),
  getSupervisorNamespace: jest.fn(),
  checkVmPowerAction: jest.fn(),
  executeVmPowerAction: jest.fn(),
  getStandaloneVmStatus: jest.fn(),
  executeStandaloneVmPowerAction: jest.fn(),
  getSupervisorResourceManifest: jest.fn(),
  updateSupervisorResourceManifest: jest.fn(),
};

// Mock VcfAutomationService
jest.mock('./services/VcfAutomationService', () => ({
  VcfAutomationService: jest.fn().mockImplementation(() => mockVcfService),
}));

const userCredentials = mockCredentials.user('user:default/jane');

const vmManifestQuery = 'apiVersion=vmoperator.vmware.com/v1alpha3&kind=VirtualMachine';

describe('createRouter', () => {
  let app: express.Express;
  const mockLogger = mockServices.logger.mock();
  const mockPermissions = mockServices.permissions.mock();
  const mockHttpAuth = mockServices.httpAuth.mock({
    credentials: jest.fn().mockResolvedValue(userCredentials),
  });

  const mockConfig = new ConfigReader({
    vcfAutomation: {
      baseUrl: 'http://vcf.example.com',
      majorVersion: 8,
      authentication: {
        username: 'admin',
        password: 'password',
        domain: 'test-domain',
      },
    },
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    mockHttpAuth.credentials.mockResolvedValue(userCredentials as any);
    mockPermissions.authorize.mockImplementation(async requests =>
      requests.map(() => ({ result: AuthorizeResult.ALLOW })),
    );
    mockVcfService.getDeploymentHistory.mockResolvedValue({ history: [] });
    mockVcfService.getDeploymentEvents.mockResolvedValue({ events: [] });
    mockVcfService.getResourceDetails.mockResolvedValue({ id: 'res-1' });
    mockVcfService.getProjectDetails.mockResolvedValue({ id: 'proj-1' });
    mockVcfService.getDeploymentDetails.mockResolvedValue({ id: 'dep-1' });
    mockVcfService.getProjects.mockResolvedValue({ content: [] });
    mockVcfService.getDeployments.mockResolvedValue({ content: [] });
    mockVcfService.getDeploymentResources.mockResolvedValue({ content: [] });
    mockVcfService.getSupervisorResources.mockResolvedValue({ content: [] });
    mockVcfService.getSupervisorResource.mockResolvedValue({ id: 'sup-res-1' });
    mockVcfService.getSupervisorNamespaces.mockResolvedValue({ items: [] });
    mockVcfService.getSupervisorNamespace.mockResolvedValue({ metadata: { name: 'ns-1' } });
    mockVcfService.checkVmPowerAction.mockResolvedValue({ allowed: true });
    mockVcfService.executeVmPowerAction.mockResolvedValue({ success: true });
    mockVcfService.getStandaloneVmStatus.mockResolvedValue({
      powerState: 'PoweredOn',
      spec: { powerState: 'PoweredOn', imageName: 'server-image' },
    });
    mockVcfService.executeStandaloneVmPowerAction.mockResolvedValue({ success: true });
    mockVcfService.getSupervisorResourceManifest.mockResolvedValue({ manifest: {} });
    mockVcfService.updateSupervisorResourceManifest.mockResolvedValue({ success: true });

    const router = await createRouter({
      logger: mockLogger,
      config: mockConfig,
      permissions: mockPermissions,
      httpAuth: mockHttpAuth,
    });
    app = express();
    app.use(router);
  });

  describe('authorization', () => {
    const routes: Array<{
      name: string;
      send: () => request.Test;
      permission: { name: string };
      serviceMethod: keyof typeof mockVcfService;
    }> = [
      { name: 'GET /deployments/:id/history', send: () => request(app).get('/deployments/dep-1/history'), permission: viewDeploymentHistoryPermission, serviceMethod: 'getDeploymentHistory' },
      { name: 'GET /deployments/:id/events', send: () => request(app).get('/deployments/dep-1/events'), permission: viewDeploymentsUserEventsPermission, serviceMethod: 'getDeploymentEvents' },
      { name: 'GET /deployments/:id/resources/:rid', send: () => request(app).get('/deployments/dep-1/resources/res-1'), permission: showDeploymentResourcesDataPermission, serviceMethod: 'getResourceDetails' },
      { name: 'GET /projects/:id', send: () => request(app).get('/projects/proj-1'), permission: viewProjectDetailsPermission, serviceMethod: 'getProjectDetails' },
      { name: 'GET /deployments/:id', send: () => request(app).get('/deployments/dep-1'), permission: viewDeploymentHistoryPermission, serviceMethod: 'getDeploymentDetails' },
      { name: 'GET /projects', send: () => request(app).get('/projects'), permission: viewProjectDetailsPermission, serviceMethod: 'getProjects' },
      { name: 'GET /deployments', send: () => request(app).get('/deployments'), permission: viewDeploymentHistoryPermission, serviceMethod: 'getDeployments' },
      { name: 'GET /deployments/:id/resources', send: () => request(app).get('/deployments/dep-1/resources'), permission: showDeploymentResourcesDataPermission, serviceMethod: 'getDeploymentResources' },
      { name: 'GET /supervisor-resources', send: () => request(app).get('/supervisor-resources'), permission: showDeploymentResourcesDataPermission, serviceMethod: 'getSupervisorResources' },
      { name: 'GET /supervisor-resources/:id', send: () => request(app).get('/supervisor-resources/sr-1'), permission: showDeploymentResourcesDataPermission, serviceMethod: 'getSupervisorResource' },
      { name: 'GET /supervisor-namespaces', send: () => request(app).get('/supervisor-namespaces'), permission: showDeploymentResourcesDataPermission, serviceMethod: 'getSupervisorNamespaces' },
      { name: 'GET /supervisor-namespaces/:id', send: () => request(app).get('/supervisor-namespaces/ns-1'), permission: showDeploymentResourcesDataPermission, serviceMethod: 'getSupervisorNamespace' },
      { name: 'GET power action check', send: () => request(app).get('/resources/res-1/power-actions/PowerOn'), permission: showDeploymentResourcesDataPermission, serviceMethod: 'checkVmPowerAction' },
      { name: 'POST power action', send: () => request(app).post('/resources/res-1/power-actions/PowerOff'), permission: vmPowerManagementPermission, serviceMethod: 'executeVmPowerAction' },
      { name: 'GET standalone VM status', send: () => request(app).get('/standalone-vms/urn-1/ns-1/vm-1/status'), permission: showDeploymentResourcesDataPermission, serviceMethod: 'getStandaloneVmStatus' },
      { name: 'PUT standalone VM power state', send: () => request(app).put('/standalone-vms/urn-1/ns-1/vm-1/power-state').send({ powerState: 'PoweredOff' }), permission: vmPowerManagementPermission, serviceMethod: 'executeStandaloneVmPowerAction' },
      { name: 'GET supervisor resource manifest', send: () => request(app).get(`/supervisor-resource-manifest/urn-1/ns-1/vm-1?${vmManifestQuery}`), permission: supervisorResourceEditPermission, serviceMethod: 'getSupervisorResourceManifest' },
      { name: 'PUT supervisor resource manifest', send: () => request(app).put(`/supervisor-resource-manifest/urn-1/ns-1/vm-1?${vmManifestQuery}`).send({ manifest: { kind: 'VirtualMachine' } }), permission: supervisorResourceEditPermission, serviceMethod: 'updateSupervisorResourceManifest' },
    ];

    it.each(routes)('$name authorizes the calling user with $permission.name', async ({ send, permission, serviceMethod }) => {
      const response = await send();

      expect(response.status).toBe(200);
      expect(mockHttpAuth.credentials).toHaveBeenCalled();
      expect(mockPermissions.authorize).toHaveBeenCalledTimes(1);
      expect(mockPermissions.authorize).toHaveBeenCalledWith(
        [{ permission: expect.objectContaining({ name: permission.name }) }],
        { credentials: userCredentials },
      );
      expect(mockVcfService[serviceMethod]).toHaveBeenCalled();
    });

    it.each(routes)('$name returns 403 and does not call VCF Automation when denied', async ({ send }) => {
      mockPermissions.authorize.mockResolvedValue([{ result: AuthorizeResult.DENY }]);

      const response = await send();

      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: 'Unauthorized' });
      for (const method of Object.values(mockVcfService)) {
        expect(method).not.toHaveBeenCalled();
      }
    });

    it('does not authorize /health', async () => {
      const response = await request(app).get('/health');
      expect(response.status).toBe(200);
      expect(mockPermissions.authorize).not.toHaveBeenCalled();
    });
  });

  describe('input errors', () => {
    it('returns 400 when the service rejects a path segment', async () => {
      mockVcfService.getDeploymentDetails.mockRejectedValue(new InputError('Invalid path segment: ".."'));
      const response = await request(app).get('/deployments/x');
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('Invalid path segment');
    });
  });

  describe('GET /health', () => {
    it('should return health status', async () => {
      const response = await request(app).get('/health');
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ok' });
    });
  });

  describe('GET /deployments/:deploymentId/history', () => {
    it('should return deployment history', async () => {
      const response = await request(app).get('/deployments/dep-123/history');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('history');
    });

    it('should support instance query parameter', async () => {
      const response = await request(app).get('/deployments/dep-123/history?instance=vcf-2');
      expect(response.status).toBe(200);
    });
  });

  describe('GET /deployments/:deploymentId/events', () => {
    it('should return deployment events', async () => {
      const response = await request(app).get('/deployments/dep-123/events');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('events');
    });
  });

  describe('GET /deployments/:deploymentId/resources/:resourceId', () => {
    it('should return resource details', async () => {
      const response = await request(app).get('/deployments/dep-123/resources/res-456');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id');
    });
  });

  describe('GET /projects/:projectId', () => {
    it('should return project details', async () => {
      const response = await request(app).get('/projects/proj-123');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id');
    });
  });

  describe('GET /deployments/:deploymentId', () => {
    it('should return deployment details', async () => {
      const response = await request(app).get('/deployments/dep-123');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id');
    });
  });

  describe('GET /projects', () => {
    it('should return projects list', async () => {
      const response = await request(app).get('/projects');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('content');
    });
  });

  describe('GET /deployments', () => {
    it('should return deployments list', async () => {
      const response = await request(app).get('/deployments');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('content');
    });
  });

  describe('GET /deployments/:deploymentId/resources', () => {
    it('should return deployment resources', async () => {
      const response = await request(app).get('/deployments/dep-123/resources');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('content');
    });
  });

  describe('GET /supervisor-resources', () => {
    it('should return supervisor resources', async () => {
      const response = await request(app).get('/supervisor-resources');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('content');
    });
  });

  describe('GET /supervisor-resources/:resourceId', () => {
    it('should return supervisor resource details', async () => {
      const response = await request(app).get('/supervisor-resources/sup-res-1');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id');
    });
  });

  describe('GET /supervisor-namespaces', () => {
    it('should return supervisor namespaces', async () => {
      const response = await request(app).get('/supervisor-namespaces');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('items');
    });
  });

  describe('GET /supervisor-namespaces/:namespaceId', () => {
    it('should return supervisor namespace details', async () => {
      const response = await request(app).get('/supervisor-namespaces/ns-1');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('metadata');
    });
  });

  describe('GET /resources/:resourceId/power-actions/:action', () => {
    it('should check PowerOn action', async () => {
      const response = await request(app).get('/resources/res-1/power-actions/PowerOn');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('allowed');
    });

    it('should check PowerOff action', async () => {
      const response = await request(app).get('/resources/res-1/power-actions/PowerOff');
      expect(response.status).toBe(200);
    });

    it('should return 400 for invalid action', async () => {
      const response = await request(app).get('/resources/res-1/power-actions/Restart');
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('Invalid action');
    });
  });

  describe('POST /resources/:resourceId/power-actions/:action', () => {
    it('should execute PowerOn action', async () => {
      const response = await request(app).post('/resources/res-1/power-actions/PowerOn');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('success');
    });

    it('should execute PowerOff action', async () => {
      const response = await request(app).post('/resources/res-1/power-actions/PowerOff');
      expect(response.status).toBe(200);
    });

    it('should return 400 for invalid action', async () => {
      const response = await request(app).post('/resources/res-1/power-actions/Suspend');
      expect(response.status).toBe(400);
    });
  });

  describe('GET /standalone-vms/:namespaceUrnId/:namespaceName/:vmName/status', () => {
    it('should return VM status', async () => {
      const response = await request(app).get('/standalone-vms/urn-1/ns-1/vm-1/status');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('powerState');
    });
  });

  describe('PUT /standalone-vms/:namespaceUrnId/:namespaceName/:vmName/power-state', () => {
    it('should update VM power state to PoweredOn', async () => {
      const response = await request(app)
        .put('/standalone-vms/urn-1/ns-1/vm-1/power-state')
        .send({ powerState: 'PoweredOn', vmData: { id: 'vm-1' } });
      expect(response.status).toBe(200);
    });

    it('should update VM power state to PoweredOff', async () => {
      const response = await request(app)
        .put('/standalone-vms/urn-1/ns-1/vm-1/power-state')
        .send({ powerState: 'PoweredOff', vmData: { id: 'vm-1' } });
      expect(response.status).toBe(200);
    });

    it('should return 400 for invalid power state', async () => {
      const response = await request(app)
        .put('/standalone-vms/urn-1/ns-1/vm-1/power-state')
        .send({ powerState: 'Suspended', vmData: {} });
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('Invalid powerState');
    });

    it('ignores client-supplied vmData and writes back the current VM with only the power state changed', async () => {
      const response = await request(app)
        .put('/standalone-vms/urn-1/ns-1/vm-1/power-state')
        .send({ powerState: 'PoweredOff', vmData: { spec: { imageName: 'attacker-image', powerState: 'PoweredOn' } } });
      expect(response.status).toBe(200);
      expect(mockVcfService.getStandaloneVmStatus).toHaveBeenCalledWith('urn-1', 'ns-1', 'vm-1', undefined);
      expect(mockVcfService.executeStandaloneVmPowerAction).toHaveBeenCalledWith(
        'urn-1', 'ns-1', 'vm-1', 'PoweredOff',
        { powerState: 'PoweredOn', spec: { powerState: 'PoweredOn', imageName: 'server-image' } },
        undefined,
      );
    });

    it('does not write and returns an error status when the current VM cannot be read', async () => {
      mockVcfService.getStandaloneVmStatus.mockResolvedValue({ error: 'Service temporarily unavailable', status: 'error' });
      const response = await request(app)
        .put('/standalone-vms/urn-1/ns-1/vm-1/power-state')
        .send({ powerState: 'PoweredOff' });
      expect(response.status).toBe(502);
      expect(response.body.error).toBe('Service temporarily unavailable');
      expect(mockVcfService.executeStandaloneVmPowerAction).not.toHaveBeenCalled();
    });
  });

  describe('GET /supervisor-resource-manifest/:namespaceUrnId/:namespaceName/:resourceName', () => {
    it('should return resource manifest', async () => {
      const response = await request(app)
        .get(`/supervisor-resource-manifest/urn-1/ns-1/res-1?${vmManifestQuery}`);
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('manifest');
    });

    it('should return 400 when apiVersion is missing', async () => {
      const response = await request(app)
        .get('/supervisor-resource-manifest/urn-1/ns-1/res-1?kind=VirtualMachine');
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('apiVersion and kind');
    });

    it('should return 400 when kind is missing', async () => {
      const response = await request(app)
        .get('/supervisor-resource-manifest/urn-1/ns-1/res-1?apiVersion=v1');
      expect(response.status).toBe(400);
    });
  });

  describe('PUT /supervisor-resource-manifest/:namespaceUrnId/:namespaceName/:resourceName', () => {
    it('should update resource manifest', async () => {
      const response = await request(app)
        .put(`/supervisor-resource-manifest/urn-1/ns-1/res-1?${vmManifestQuery}`)
        .send({ manifest: { metadata: { name: 'res-1' } } });
      expect(response.status).toBe(200);
    });

    it('should return 400 when manifest is missing', async () => {
      const response = await request(app)
        .put(`/supervisor-resource-manifest/urn-1/ns-1/res-1?${vmManifestQuery}`)
        .send({});
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('manifest is required');
    });

    it('should return 400 when apiVersion/kind is missing', async () => {
      const response = await request(app)
        .put('/supervisor-resource-manifest/urn-1/ns-1/res-1')
        .send({ manifest: {} });
      expect(response.status).toBe(400);
    });
  });

  describe('supervisor resource manifest kind allowlist', () => {
    it.each(['get', 'put'] as const)('%s rejects kind=Secret with 400', async method => {
      const response = await request(app)[method]('/supervisor-resource-manifest/urn-1/ns-1/db-creds?apiVersion=v1&kind=Secret')
        .send({ manifest: { kind: 'Secret' } });
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('not supported');
      expect(mockVcfService.getSupervisorResourceManifest).not.toHaveBeenCalled();
      expect(mockVcfService.updateSupervisorResourceManifest).not.toHaveBeenCalled();
    });

    it.each(['ConfigMap', 'Pod', 'ServiceAccount', 'RoleBinding'])('rejects kind=%s with 400', async kind => {
      const response = await request(app)
        .get(`/supervisor-resource-manifest/urn-1/ns-1/x?apiVersion=v1&kind=${kind}`);
      expect(response.status).toBe(400);
      expect(mockVcfService.getSupervisorResourceManifest).not.toHaveBeenCalled();
    });

    it('rejects an apiVersion that does not match the kind', async () => {
      const response = await request(app)
        .get('/supervisor-resource-manifest/urn-1/ns-1/x?apiVersion=v1&kind=VirtualMachine');
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('does not match');
    });

    it('rejects a malformed apiVersion', async () => {
      const response = await request(app)
        .get('/supervisor-resource-manifest/urn-1/ns-1/x?apiVersion=../../v1&kind=VirtualMachine');
      expect(response.status).toBe(400);
    });

    it('rejects repeated query parameters', async () => {
      const response = await request(app)
        .get('/supervisor-resource-manifest/urn-1/ns-1/x?apiVersion=v1&kind=PersistentVolumeClaim&kind=Secret');
      expect(response.status).toBe(400);
      expect(mockVcfService.getSupervisorResourceManifest).not.toHaveBeenCalled();
    });

    it('allows a core PersistentVolumeClaim', async () => {
      const response = await request(app)
        .get('/supervisor-resource-manifest/urn-1/ns-1/pvc-1?apiVersion=v1&kind=PersistentVolumeClaim');
      expect(response.status).toBe(200);
      expect(mockVcfService.getSupervisorResourceManifest).toHaveBeenCalledWith(
        'urn-1', 'ns-1', 'pvc-1', 'v1', 'PersistentVolumeClaim', undefined,
      );
    });

    it('rejects a manifest body whose kind differs from the kind query parameter', async () => {
      const response = await request(app)
        .put(`/supervisor-resource-manifest/urn-1/ns-1/vm-1?${vmManifestQuery}`)
        .send({ manifest: { apiVersion: 'v1', kind: 'Secret', metadata: { name: 'vm-1' } } });
      expect(response.status).toBe(400);
      expect(mockVcfService.updateSupervisorResourceManifest).not.toHaveBeenCalled();
    });

    it('rejects a manifest body for a different object', async () => {
      const response = await request(app)
        .put(`/supervisor-resource-manifest/urn-1/ns-1/vm-1?${vmManifestQuery}`)
        .send({ manifest: { kind: 'VirtualMachine', metadata: { name: 'other-vm', namespace: 'ns-1' } } });
      expect(response.status).toBe(400);
      expect(mockVcfService.updateSupervisorResourceManifest).not.toHaveBeenCalled();
    });

    it('allows extra kinds configured in vcfAutomation.supervisorResourceKinds, except denied ones', async () => {
      const router = await createRouter({
        logger: mockLogger,
        config: new ConfigReader({
          vcfAutomation: {
            baseUrl: 'http://vcf.example.com',
            authentication: { username: 'a', password: 'b', domain: 'c' },
            supervisorResourceKinds: ['VirtualMachineImage', 'Secret'],
          },
        }),
        permissions: mockPermissions,
        httpAuth: mockHttpAuth,
      });
      const customApp = express().use(router);

      const allowed = await request(customApp)
        .get('/supervisor-resource-manifest/urn-1/ns-1/img?apiVersion=vmoperator.vmware.com/v1alpha3&kind=VirtualMachineImage');
      expect(allowed.status).toBe(200);

      const denied = await request(customApp)
        .get('/supervisor-resource-manifest/urn-1/ns-1/s?apiVersion=v1&kind=Secret');
      expect(denied.status).toBe(400);
    });
  });
});
