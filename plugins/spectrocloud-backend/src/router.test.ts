import express from 'express';
import request from 'supertest';
import { createRouter } from './router';
import { ConfigReader } from '@backstage/config';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { SpectroCloudClient } from './client/SpectroCloudClient';
import { storeSessionToken } from './tokenCache';

// Mock SpectroCloudClient
jest.mock('./client/SpectroCloudClient', () => ({
  SpectroCloudClient: jest.fn().mockImplementation(() => ({
    getClientKubeConfig: jest.fn().mockResolvedValue('apiVersion: v1\nkind: Config\n...'),
    getCluster: jest.fn().mockResolvedValue({ uid: 'cluster-1', metadata: { name: 'test-cluster' } }),
    getClusterProfile: jest.fn().mockResolvedValue({ uid: 'profile-1', metadata: { name: 'test-profile' } }),
    searchClusterProfilesByName: jest.fn().mockResolvedValue([{ uid: 'profile-1' }]),
    getClusterProfiles: jest.fn().mockResolvedValue([{ uid: 'profile-1' }]),
    getPackManifest: jest.fn().mockResolvedValue({ content: 'manifest content' }),
    createAWSCluster: jest.fn().mockResolvedValue({ uid: 'new-cluster' }),
  })),
}));

describe('createRouter', () => {
  let app: express.Express;
  const mockLogger = mockServices.logger.mock();
  const mockPermissions = mockServices.permissions.mock();
  const mockAuth = mockServices.auth.mock();
  const userCredentials = mockCredentials.user('user:default/jane');
  const mockHttpAuth = mockServices.httpAuth.mock({
    credentials: jest.fn().mockResolvedValue(userCredentials),
  });
  const mockCatalog = catalogServiceMock({
    entities: [
      {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'User',
        metadata: { name: 'jane', namespace: 'default' },
        spec: { profile: { email: 'Jane@Example.com' } },
      },
      {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'User',
        metadata: { name: 'bob', namespace: 'default' },
        spec: { profile: { email: 'bob@example.com' } },
      },
    ],
  });
  const extraDeps = () => ({
    httpAuth: mockHttpAuth,
    userInfo: mockServices.userInfo(),
    catalog: mockCatalog,
  });

  const validConfig = new ConfigReader({
    spectrocloud: {
      enablePermissions: false,
      environments: [
        {
          name: 'test',
          url: 'https://api.spectrocloud.com',
          tenant: 'test-tenant',
          apiToken: 'test-token',
        },
        {
          name: 'prod',
          url: 'https://api.prod.spectrocloud.com',
          tenant: 'prod-tenant',
          apiToken: 'prod-token',
        },
      ],
    },
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    mockHttpAuth.credentials.mockResolvedValue(userCredentials);
    mockAuth.getOwnServiceCredentials.mockResolvedValue({ $$type: '@backstage/BackstageCredentials', principal: { type: 'service', subject: 'plugin:spectrocloud-backend' } } as any);
    mockPermissions.authorize.mockResolvedValue([{ result: 'ALLOW' }]);

    const router = await createRouter({
      logger: mockLogger,
      config: validConfig,
      permissions: mockPermissions,
      auth: mockAuth,
      ...extraDeps(),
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

  describe('GET /clusters/:clusterUid/kubeconfig', () => {
    it('should return kubeconfig', async () => {
      const response = await request(app).get('/clusters/test-cluster/kubeconfig');
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('yaml');
      expect(response.headers['content-disposition']).toContain('kubeconfig.yaml');
    });

    it('should support projectUid parameter', async () => {
      const response = await request(app).get('/clusters/test-cluster/kubeconfig?projectUid=proj-1');
      expect(response.status).toBe(200);
    });

    it('should support instance parameter', async () => {
      const response = await request(app).get('/clusters/test-cluster/kubeconfig?instance=prod');
      expect(response.status).toBe(200);
    });

    it('should support frp parameter', async () => {
      const response = await request(app).get('/clusters/test-cluster/kubeconfig?frp=false');
      expect(response.status).toBe(200);
    });

    it('should return 500 when no client is configured', async () => {
      const config = new ConfigReader({});
      const router = await createRouter({
        logger: mockLogger,
        config,
        permissions: mockPermissions,
        auth: mockAuth,
        ...extraDeps(),
      });
      const emptyApp = express();
      emptyApp.use(router);

      const response = await request(emptyApp).get('/clusters/test-cluster/kubeconfig');
      expect(response.status).toBe(500);
      expect(response.body.error).toContain('No SpectroCloud configuration');
    });

    it('should return 403 when permission denied', async () => {
      const configWithPermissions = new ConfigReader({
        spectrocloud: {
          enablePermissions: true,
          environments: [{ name: 'test', url: 'https://api.spectrocloud.com', tenant: 'test', apiToken: 'token' }],
        },
      });
      mockPermissions.authorize.mockResolvedValue([{ result: 'DENY' }]);

      const router = await createRouter({
        logger: mockLogger,
        config: configWithPermissions,
        permissions: mockPermissions,
        auth: mockAuth,
        ...extraDeps(),
      });
      const permApp = express();
      permApp.use(router);

      const response = await request(permApp).get('/clusters/test-cluster/kubeconfig');
      expect(response.status).toBe(403);
    });
  });

  describe('GET /clusters/:clusterUid', () => {
    it('should return cluster details', async () => {
      const response = await request(app).get('/clusters/test-cluster');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('uid');
    });

    it('should support projectUid and instance parameters', async () => {
      const response = await request(app).get('/clusters/test-cluster?projectUid=proj-1&instance=test');
      expect(response.status).toBe(200);
    });

    it('should return 500 when no client is configured', async () => {
      const config = new ConfigReader({});
      const router = await createRouter({
        logger: mockLogger,
        config,
        permissions: mockPermissions,
        auth: mockAuth,
        ...extraDeps(),
      });
      const emptyApp = express();
      emptyApp.use(router);

      const response = await request(emptyApp).get('/clusters/test-cluster');
      expect(response.status).toBe(500);
    });
  });

  describe('GET /profiles/:profileUid', () => {
    it('should return profile details', async () => {
      const response = await request(app).get('/profiles/test-profile');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('uid');
    });

    it('should support projectUid and instance parameters', async () => {
      const response = await request(app).get('/profiles/test-profile?projectUid=proj-1&instance=test');
      expect(response.status).toBe(200);
    });

    it('should return 500 when no client is configured', async () => {
      const config = new ConfigReader({});
      const router = await createRouter({
        logger: mockLogger,
        config,
        permissions: mockPermissions,
        auth: mockAuth,
        ...extraDeps(),
      });
      const emptyApp = express();
      emptyApp.use(router);

      const response = await request(emptyApp).get('/profiles/test-profile');
      expect(response.status).toBe(500);
    });
  });

  describe('POST /profiles/search', () => {
    it('should search profiles by names', async () => {
      const response = await request(app)
        .post('/profiles/search')
        .send({ names: ['profile-1', 'profile-2'] });
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('profiles');
    });

    it('should support projectUid and instance parameters', async () => {
      const response = await request(app)
        .post('/profiles/search?projectUid=proj-1&instance=test')
        .send({ names: ['profile-1'] });
      expect(response.status).toBe(200);
    });

    it('should return 400 when names array is missing', async () => {
      const response = await request(app)
        .post('/profiles/search')
        .send({});
      expect(response.status).toBe(400);
      expect(response.body.error).toContain('names array is required');
    });

    it('should return 400 when names is empty array', async () => {
      const response = await request(app)
        .post('/profiles/search')
        .send({ names: [] });
      expect(response.status).toBe(400);
    });

    it('should return 400 when names is not an array', async () => {
      const response = await request(app)
        .post('/profiles/search')
        .send({ names: 'not-an-array' });
      expect(response.status).toBe(400);
    });

    it('should return 500 when no client is configured', async () => {
      const config = new ConfigReader({});
      const router = await createRouter({
        logger: mockLogger,
        config,
        permissions: mockPermissions,
        auth: mockAuth,
        ...extraDeps(),
      });
      const emptyApp = express();
      emptyApp.use(router);

      const response = await request(emptyApp)
        .post('/profiles/search')
        .send({ names: ['profile-1'] });
      expect(response.status).toBe(500);
    });
  });

  describe('GET /clusters/:clusterUid/profiles', () => {
    it('should return cluster profiles', async () => {
      const response = await request(app).get('/clusters/test-cluster/profiles');
      expect(response.status).toBe(200);
      expect(response.body).toBeInstanceOf(Array);
    });

    it('should support projectUid and instance parameters', async () => {
      const response = await request(app).get('/clusters/test-cluster/profiles?projectUid=proj-1&instance=test');
      expect(response.status).toBe(200);
    });

    it('should return 500 when no client is configured', async () => {
      const config = new ConfigReader({});
      const router = await createRouter({
        logger: mockLogger,
        config,
        permissions: mockPermissions,
        auth: mockAuth,
        ...extraDeps(),
      });
      const emptyApp = express();
      emptyApp.use(router);

      const response = await request(emptyApp).get('/clusters/test-cluster/profiles');
      expect(response.status).toBe(500);
    });
  });

  describe('GET /clusters/:clusterUid/pack/manifests/:manifestUid', () => {
    it('should return pack manifest', async () => {
      const response = await request(app).get('/clusters/test-cluster/pack/manifests/manifest-1');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('content');
    });

    it('should support projectUid and instance parameters', async () => {
      const response = await request(app).get('/clusters/test-cluster/pack/manifests/manifest-1?projectUid=proj-1&instance=test');
      expect(response.status).toBe(200);
    });

    it('should return 500 when no client is configured', async () => {
      const config = new ConfigReader({});
      const router = await createRouter({
        logger: mockLogger,
        config,
        permissions: mockPermissions,
        auth: mockAuth,
        ...extraDeps(),
      });
      const emptyApp = express();
      emptyApp.use(router);

      const response = await request(emptyApp).get('/clusters/test-cluster/pack/manifests/manifest-1');
      expect(response.status).toBe(500);
    });
  });

  describe('permission handling', () => {
    it('should allow all operations when permissions are disabled', async () => {
      // All requests should succeed with permissions disabled (default config)
      const response = await request(app).get('/clusters/test-cluster');
      expect(response.status).toBe(200);
    });

    it('should check permissions when enabled', async () => {
      const configWithPermissions = new ConfigReader({
        spectrocloud: {
          enablePermissions: true,
          environments: [{ name: 'test', url: 'https://api.spectrocloud.com', tenant: 'test', apiToken: 'token' }],
        },
      });
      mockPermissions.authorize.mockResolvedValue([{ result: 'ALLOW' }]);

      const router = await createRouter({
        logger: mockLogger,
        config: configWithPermissions,
        permissions: mockPermissions,
        auth: mockAuth,
        ...extraDeps(),
      });
      const permApp = express();
      permApp.use(router);

      const response = await request(permApp).get('/clusters/test-cluster');
      expect(response.status).toBe(200);
      expect(mockPermissions.authorize).toHaveBeenCalled();
    });

    it('should handle permission check errors gracefully', async () => {
      const configWithPermissions = new ConfigReader({
        spectrocloud: {
          enablePermissions: true,
          environments: [{ name: 'test', url: 'https://api.spectrocloud.com', tenant: 'test', apiToken: 'token' }],
        },
      });
      mockPermissions.authorize.mockRejectedValue(new Error('Permission service unavailable'));

      const router = await createRouter({
        logger: mockLogger,
        config: configWithPermissions,
        permissions: mockPermissions,
        auth: mockAuth,
        ...extraDeps(),
      });
      const permApp = express();
      permApp.use(router);

      const response = await request(permApp).get('/clusters/test-cluster');
      expect(response.status).toBe(403);
    });
  });
  describe('permission enforcement with caller credentials', () => {
    const MockedClient = SpectroCloudClient as unknown as jest.Mock;
    let permApp: express.Express;

    beforeEach(async () => {
      const configWithPermissions = new ConfigReader({
        spectrocloud: {
          enablePermissions: true,
          environments: [{ name: 'test', url: 'https://api.spectrocloud.com', tenant: 'test', apiToken: 'token' }],
        },
      });
      const router = await createRouter({
        logger: mockLogger,
        config: configWithPermissions,
        permissions: mockPermissions,
        auth: mockAuth,
        ...extraDeps(),
      });
      permApp = express();
      permApp.use(router);
      MockedClient.mockClear();
    });

    it('authorizes with the request user credentials', async () => {
      mockPermissions.authorize.mockResolvedValue([{ result: AuthorizeResult.ALLOW }]);

      const response = await request(permApp).get('/clusters/test-cluster/kubeconfig');

      expect(response.status).toBe(200);
      expect(mockPermissions.authorize).toHaveBeenCalledWith(
        [{ permission: expect.objectContaining({ name: 'spectrocloud.cluster.download-kubeconfig' }) }],
        { credentials: userCredentials },
      );
      expect(mockAuth.getOwnServiceCredentials).not.toHaveBeenCalled();
    });

    it('returns 403 for kubeconfig download on DENY and never builds a client', async () => {
      mockPermissions.authorize.mockResolvedValue([{ result: AuthorizeResult.DENY }]);

      const response = await request(permApp).get('/clusters/test-cluster/kubeconfig');

      expect(response.status).toBe(403);
      expect(MockedClient).not.toHaveBeenCalled();
    });

    it('returns 403 for cluster creation on DENY and never builds a client', async () => {
      mockPermissions.authorize.mockResolvedValue([{ result: AuthorizeResult.DENY }]);

      const response = await request(permApp)
        .post('/clusters')
        .send({ metadata: { name: 'x' }, spec: { cloudType: 'aws' } });

      expect(response.status).toBe(403);
      expect(mockPermissions.authorize).toHaveBeenCalledWith(
        [{ permission: expect.objectContaining({ name: 'spectrocloud.cluster.create' }) }],
        { credentials: userCredentials },
      );
      expect(MockedClient).not.toHaveBeenCalled();
    });

    it.each([
      '/users/me/projects',
      '/clustergroups',
      '/profiles/p1/variables',
      '/cloudaccounts/vsphere/a1/metadata',
      '/cloudaccounts/vsphere/a1/computecluster/resources?datacenter=d&computecluster=c',
      '/users/sshkeys',
      '/overlords',
      '/overlords/vsphere/o1/pools',
    ])('previously unchecked route %s returns 403 on DENY', async path => {
      mockPermissions.authorize.mockResolvedValue([{ result: AuthorizeResult.DENY }]);

      const response = await request(permApp).get(path);

      expect(response.status).toBe(403);
      expect(MockedClient).not.toHaveBeenCalled();
    });
  });

  describe('cached Palette session token selection', () => {
    const MockedClient = SpectroCloudClient as unknown as jest.Mock;
    const future = Math.floor(Date.now() / 1000) + 3600;

    beforeEach(() => {
      storeSessionToken('bob@example.com', 'bob-session-token', future);
      storeSessionToken('jane@example.com', 'jane-session-token', future);
      MockedClient.mockClear();
    });

    const lastUserToken = () =>
      MockedClient.mock.calls[MockedClient.mock.calls.length - 1][0].userToken;

    it('ignores a spoofed x-spectrocloud-user-email for another user', async () => {
      const response = await request(app)
        .get('/clusters/test-cluster')
        .set('x-spectrocloud-user-email', 'bob@example.com');

      expect(response.status).toBe(200);
      expect(lastUserToken()).toBeUndefined();
      expect(response.headers['x-spectrocloud-reauth-required']).toBeUndefined();
    });

    it('uses the cached token when the header matches the verified user (case-insensitive)', async () => {
      const response = await request(app)
        .get('/clusters/test-cluster')
        .set('x-spectrocloud-user-email', 'JANE@example.com');

      expect(response.status).toBe(200);
      expect(lastUserToken()).toBe('jane-session-token');
    });

    it('still accepts a token the user supplies directly', async () => {
      const response = await request(app)
        .get('/clusters/test-cluster')
        .set('x-spectrocloud-user-email', 'bob@example.com')
        .set('x-spectrocloud-token', 'my-own-token');

      expect(response.status).toBe(200);
      expect(lastUserToken()).toBe('my-own-token');
    });

    it('ignores the header for non-user principals', async () => {
      mockHttpAuth.credentials.mockRejectedValue(new Error('not a user'));

      const response = await request(app)
        .get('/clusters/test-cluster')
        .set('x-spectrocloud-user-email', 'bob@example.com');

      expect(response.status).toBe(200);
      expect(lastUserToken()).toBeUndefined();
    });
  });
});
