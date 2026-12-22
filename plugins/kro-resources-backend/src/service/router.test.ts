import express from 'express';
import request from 'supertest';
import { createRouter } from './router';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  listInstancesPermission,
  listRGDsPermission,
  listResourcesPermission,
  showEventsInstancesPermission,
  showEventsRGDsPermission,
  showEventsResourcesPermission,
  showResourceGraph,
} from '@terasky/backstage-plugin-kro-common';

// Mock KubernetesService
const mockGetResources = jest.fn().mockResolvedValue({ resources: [], supportingResources: [] });
const mockProxyKubernetesRequest = jest.fn().mockResolvedValue({ items: [] });
const mockGetEvents = jest.fn().mockResolvedValue([]);
const mockGetResourceGraph = jest.fn().mockResolvedValue({ nodes: [], edges: [] });

jest.mock('./KubernetesService', () => ({
  KubernetesService: jest.fn().mockImplementation(() => ({
    getResources: mockGetResources,
    getEvents: mockGetEvents,
    getResourceGraph: mockGetResourceGraph,
    proxyKubernetesRequest: mockProxyKubernetesRequest,
  })),
}));

describe('kro-resources router', () => {
  let app: express.Express;
  let mockPermissions: any;
  let mockAuth: any;
  const userCredentials = mockCredentials.user('user:default/jane');

  beforeEach(async () => {
    jest.clearAllMocks();
    
    const mockLogger = mockServices.logger.mock();
    mockPermissions = {
      authorize: jest.fn(async (requests: any[]) =>
        requests.map(() => ({ result: AuthorizeResult.ALLOW })),
      ),
    };
    const mockDiscovery = mockServices.discovery.mock();
    mockAuth = {
      getOwnServiceCredentials: jest.fn().mockResolvedValue({ principal: { type: 'service' } }),
    };

    const router = await createRouter({
      logger: mockLogger,
      permissions: mockPermissions as any,
      discovery: mockDiscovery,
      auth: mockAuth as any,
      httpAuth: mockServices.httpAuth.mock({
        credentials: jest.fn().mockResolvedValue(userCredentials),
      }),
    });

    app = express();
    app.use(router);
  });

  describe('GET /health', () => {
    it('should return ok status', async () => {
      const response = await request(app).get('/health');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ok' });
    });
  });

  describe('GET /resources', () => {
    it('should return resources when all parameters provided', async () => {
      const response = await request(app)
        .get('/resources')
        .query({
          clusterName: 'test-cluster',
          namespace: 'default',
          rgdName: 'test-rgd',
          rgdId: 'rgd-1',
          instanceId: 'instance-1',
          instanceName: 'my-instance',
          crdName: 'test.io/v1/tests',
        });

      expect(response.status).toBe(200);
    });

    it('should return 400 when parameters missing', async () => {
      const response = await request(app).get('/resources').query({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Missing required parameters: clusterName, namespace, instanceId, instanceName');
    });

    it('should return 403 when permission denied', async () => {
      mockPermissions.authorize.mockImplementation(async (requests: any[]) =>
        requests.map(() => ({ result: AuthorizeResult.DENY })),
      );

      const response = await request(app)
        .get('/resources')
        .query({
          clusterName: 'test-cluster',
          namespace: 'default',
          rgdName: 'test-rgd',
          rgdId: 'rgd-1',
          instanceId: 'instance-1',
          instanceName: 'my-instance',
          crdName: 'test.io/v1/tests',
        });

      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Insufficient permissions');
    });

    it('should return 500 when service throws error', async () => {
      mockGetResources.mockRejectedValueOnce(new Error('Service error'));

      const response = await request(app)
        .get('/resources')
        .query({
          clusterName: 'test-cluster',
          namespace: 'default',
          rgdName: 'test-rgd',
          rgdId: 'rgd-1',
          instanceId: 'instance-1',
          instanceName: 'my-instance',
          crdName: 'test.io/v1/tests',
        });

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Failed to fetch resources');
    });
  });

  describe('GET /events', () => {
    it('should return events when all parameters provided', async () => {
      const response = await request(app)
        .get('/events')
        .query({
          clusterName: 'test-cluster',
          namespace: 'default',
          resourceName: 'test-resource',
          resourceKind: 'Application',
        });

      expect(response.status).toBe(200);
    });

    it('should return 400 when parameters missing', async () => {
      const response = await request(app).get('/events').query({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Missing required parameters');
    });

    it('should return 403 when permission denied', async () => {
      mockPermissions.authorize.mockImplementation(async (requests: any[]) =>
        requests.map(() => ({ result: AuthorizeResult.DENY })),
      );

      const response = await request(app)
        .get('/events')
        .query({
          clusterName: 'test-cluster',
          namespace: 'default',
          resourceName: 'test-resource',
          resourceKind: 'Pod',
        });

      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Insufficient permissions');
    });

    it.each([
      ['an instance of any kind', { resourceKind: 'Test', resourceType: 'Instance' }, showEventsInstancesPermission],
      ['the legacy Application kind', { resourceKind: 'Application' }, showEventsInstancesPermission],
      ['a managed resource', { resourceKind: 'Test', resourceType: 'Resource' }, showEventsResourcesPermission],
    ])('checks the matching events permission for %s', async (_, query, permission) => {
      await request(app)
        .get('/events')
        .query({ clusterName: 'test-cluster', namespace: 'default', resourceName: 'r', ...query });

      expect(mockPermissions.authorize).toHaveBeenCalledWith(
        [{ permission }],
        expect.anything(),
      );
    });

    it('should use RGD permission for ResourceGraphDefinition kind', async () => {
      const response = await request(app)
        .get('/events')
        .query({
          clusterName: 'test-cluster',
          namespace: 'default',
          resourceName: 'test-rgd',
          resourceKind: 'ResourceGraphDefinition',
        });

      expect(response.status).toBe(200);
      expect(mockPermissions.authorize).toHaveBeenCalled();
    });

    it('should use default permission for generic resource kinds', async () => {
      const response = await request(app)
        .get('/events')
        .query({
          clusterName: 'test-cluster',
          namespace: 'default',
          resourceName: 'test-deployment',
          resourceKind: 'Deployment',
        });

      expect(response.status).toBe(200);
    });

    it('should return 500 when service throws error', async () => {
      mockGetEvents.mockRejectedValueOnce(new Error('Service error'));

      const response = await request(app)
        .get('/events')
        .query({
          clusterName: 'test-cluster',
          namespace: 'default',
          resourceName: 'test-resource',
          resourceKind: 'Pod',
        });

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Failed to fetch events');
    });
  });

  describe('GET /graph', () => {
    it('should return resource graph when all parameters provided', async () => {
      const response = await request(app)
        .get('/graph')
        .query({
          clusterName: 'test-cluster',
          namespace: 'default',
          rgdName: 'test-rgd',
          rgdId: 'rgd-1',
          instanceId: 'instance-1',
          instanceName: 'my-instance',
        });

      expect(response.status).toBe(200);
    });

    it('should return 400 when parameters missing', async () => {
      const response = await request(app).get('/graph').query({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Missing required parameters');
    });

    it('should return 403 when permission denied', async () => {
      mockPermissions.authorize.mockImplementation(async (requests: any[]) =>
        requests.map(() => ({ result: AuthorizeResult.DENY })),
      );

      const response = await request(app)
        .get('/graph')
        .query({
          clusterName: 'test-cluster',
          namespace: 'default',
          rgdName: 'test-rgd',
          rgdId: 'rgd-1',
          instanceId: 'instance-1',
          instanceName: 'my-instance',
        });

      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Insufficient permissions');
    });

    it('should return 500 when service throws error', async () => {
      mockGetResourceGraph.mockRejectedValueOnce(new Error('Service error'));

      const response = await request(app)
        .get('/graph')
        .query({
          clusterName: 'test-cluster',
          namespace: 'default',
          rgdName: 'test-rgd',
          rgdId: 'rgd-1',
          instanceId: 'instance-1',
          instanceName: 'my-instance',
        });

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Failed to fetch resource graph');
    });
  });
  describe('authorization', () => {
    const resourcesQuery = {
      clusterName: 'test-cluster',
      namespace: 'default',
      rgdName: 'test-rgd',
      rgdId: 'rgd-1',
      instanceId: 'instance-1',
      instanceName: 'my-instance',
      crdName: 'tests.kro.run',
    };
    const graphQuery = {
      clusterName: 'test-cluster',
      namespace: 'default',
      rgdName: 'test-rgd',
      rgdId: 'rgd-1',
      instanceId: 'instance-1',
      instanceName: 'my-instance',
    };

    const denyAll = () =>
      mockPermissions.authorize.mockImplementation(async (requests: any[]) =>
        requests.map(() => ({ result: AuthorizeResult.DENY })),
      );

    it('authorizes /resources with the user credentials and passes them to the service', async () => {
      const response = await request(app).get('/resources').query(resourcesQuery);

      expect(response.status).toBe(200);
      expect(mockPermissions.authorize).toHaveBeenCalledWith(
        [
          { permission: listInstancesPermission },
          { permission: listRGDsPermission },
          { permission: listResourcesPermission },
        ],
        { credentials: userCredentials },
      );
      expect(mockAuth.getOwnServiceCredentials).not.toHaveBeenCalled();
      expect(mockGetResources).toHaveBeenCalledWith(
        'test-cluster',
        'default',
        'test-rgd',
        'rgd-1',
        'instance-1',
        'my-instance',
        'tests.kro.run',
        userCredentials,
      );
    });

    it('returns 403 for /resources on DENY without calling the cluster', async () => {
      denyAll();
      const response = await request(app)
        .get('/resources')
        .query({ ...resourcesQuery, kind: 'Test', group: 'kro.run', version: 'v1alpha1' });

      expect(response.status).toBe(403);
      expect(mockGetResources).not.toHaveBeenCalled();
      expect(mockProxyKubernetesRequest).not.toHaveBeenCalled();
    });

    it('filters /resources output to the granted list permissions', async () => {
      mockGetResources.mockResolvedValueOnce({
        resources: [
          { type: 'Instance', name: 'inst' },
          { type: 'Resource', name: 'res' },
        ],
        supportingResources: [{ kind: 'ResourceGraphDefinition' }],
      });
      // instances: DENY, rgds: DENY, resources: ALLOW
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.DENY },
        { result: AuthorizeResult.DENY },
        { result: AuthorizeResult.ALLOW },
      ]);

      const response = await request(app).get('/resources').query(resourcesQuery);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        resources: [{ type: 'Resource', name: 'res' }],
        supportingResources: [],
      });
    });

    it('passes the user credentials to the nested RGD lookup', async () => {
      await request(app)
        .get('/resources')
        .query({ ...resourcesQuery, kind: 'Test', group: 'kro.run', version: 'v1alpha1' });

      expect(mockProxyKubernetesRequest).toHaveBeenCalledWith(
        userCredentials,
        'test-cluster',
        '/apis/kro.run/v1alpha1/resourcegraphdefinitions',
      );
    });

    it('authorizes /events with the user credentials and passes them to the service', async () => {
      const response = await request(app).get('/events').query({
        clusterName: 'test-cluster',
        namespace: 'default',
        resourceName: 'test-rgd',
        resourceKind: 'ResourceGraphDefinition',
      });

      expect(response.status).toBe(200);
      expect(mockPermissions.authorize).toHaveBeenCalledWith(
        [{ permission: showEventsRGDsPermission }],
        { credentials: userCredentials },
      );
      expect(mockGetEvents).toHaveBeenCalledWith(
        'test-cluster',
        'default',
        'test-rgd',
        'ResourceGraphDefinition',
        userCredentials,
      );
    });

    it('returns 403 for /events on DENY without calling the service', async () => {
      denyAll();
      const response = await request(app).get('/events').query({
        clusterName: 'test-cluster',
        namespace: 'kube-system/secrets#',
        resourceName: 'x',
        resourceKind: 'Pod',
      });

      expect(response.status).toBe(403);
      expect(mockGetEvents).not.toHaveBeenCalled();
    });

    it('authorizes /graph with the user credentials and passes them to the service', async () => {
      const response = await request(app).get('/graph').query(graphQuery);

      expect(response.status).toBe(200);
      expect(mockPermissions.authorize).toHaveBeenCalledWith(
        [{ permission: showResourceGraph }],
        { credentials: userCredentials },
      );
      expect(mockGetResourceGraph).toHaveBeenCalledWith(
        'test-cluster',
        'default',
        'test-rgd',
        'rgd-1',
        'instance-1',
        'my-instance',
        userCredentials,
      );
    });

    it('returns 403 for /graph on DENY without calling the service', async () => {
      denyAll();
      const response = await request(app).get('/graph').query(graphQuery);

      expect(response.status).toBe(403);
      expect(mockGetResourceGraph).not.toHaveBeenCalled();
    });
  });
});
