import express from 'express';
import request from 'supertest';
import { createRouter } from './router';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { KubernetesService } from './KubernetesService';

// Mock KubernetesService
jest.mock('./KubernetesService');

const userCredentials = mockCredentials.user('user:default/jane');
const httpAuth = () =>
  mockServices.httpAuth.mock({
    credentials: jest.fn().mockResolvedValue(userCredentials),
  });

describe('createRouter', () => {
  let app: express.Express;
  let mockKubernetesService: jest.Mocked<KubernetesService>;
  let permissions: ReturnType<typeof mockServices.permissions.mock>;
  let auth: ReturnType<typeof mockServices.auth.mock>;

  beforeEach(async () => {
    jest.clearAllMocks();

    mockKubernetesService = {
      getPolicyReports: jest.fn().mockResolvedValue([]),
      getPolicy: jest.fn().mockResolvedValue({}),
      getCrossplanePolicyReports: jest.fn().mockResolvedValue([]),
    } as any;

    const logger = mockServices.logger.mock();
    permissions = mockServices.permissions.mock();
    const discovery = mockServices.discovery.mock();
    auth = mockServices.auth.mock();

    // Mock permissions to always allow
    permissions.authorize = jest.fn().mockResolvedValue([{ result: 'ALLOW' }]);

    const router = await createRouter({
      logger,
      permissions,
      discovery,
      auth,
      httpAuth: httpAuth(),
      kubernetesService: mockKubernetesService,
    });

    app = express();
    app.use(router);
  });

  describe('authorization', () => {
    it('authorizes the calling user and passes their credentials to the service', async () => {
      await request(app).post('/reports').send({ entity: { metadata: { name: 'e' } } });

      expect(permissions.authorize).toHaveBeenCalledWith(
        [
          { permission: expect.objectContaining({ name: 'kyverno.reports.view' }) },
          { permission: expect.objectContaining({ name: 'kyverno.overview.view' }) },
        ],
        { credentials: userCredentials },
      );
      expect(auth.getOwnServiceCredentials).not.toHaveBeenCalled();
      expect(mockKubernetesService.getPolicyReports).toHaveBeenCalledWith(
        { entity: { metadata: { name: 'e' } } },
        userCredentials,
      );
    });

    it.each(['/reports', '/crossplane-reports'])(
      'allows %s with only the overview permission, for the overview cards',
      async path => {
        permissions.authorize = jest.fn().mockResolvedValue([
          { result: AuthorizeResult.DENY },
          { result: AuthorizeResult.ALLOW },
        ]);

        const response = await request(app).post(path).send({ entity: { metadata: { name: 'e' } } });

        expect(response.status).toBe(200);
      },
    );

    it.each(['/reports', '/crossplane-reports'])(
      'denies %s when neither the reports nor the overview permission is allowed',
      async path => {
        permissions.authorize = jest.fn().mockResolvedValue([
          { result: AuthorizeResult.DENY },
          { result: AuthorizeResult.DENY },
        ]);

        const response = await request(app).post(path).send({ entity: { metadata: { name: 'e' } } });

        expect(response.status).toBe(403);
        expect(mockKubernetesService.getPolicyReports).not.toHaveBeenCalled();
        expect(mockKubernetesService.getCrossplanePolicyReports).not.toHaveBeenCalled();
      },
    );

    it('passes the user credentials to getPolicy and getCrossplanePolicyReports', async () => {
      await request(app)
        .get('/policy')
        .query({ clusterName: 'c', namespace: 'ns', policyName: 'p', source: 'kyverno' });
      await request(app).post('/crossplane-reports').send({ entity: {} });

      expect(mockKubernetesService.getPolicy).toHaveBeenCalledWith(
        userCredentials,
        'c',
        'ns',
        'p',
        'kyverno',
      );
      expect(mockKubernetesService.getCrossplanePolicyReports).toHaveBeenCalledWith(
        { entity: {} },
        userCredentials,
      );
    });

    it.each([
      ['post', '/reports'],
      ['get', '/policy?clusterName=c&policyName=p'],
      ['post', '/crossplane-reports'],
    ])('returns 403 for %s %s when denied and does not call the service', async (method, path) => {
      (permissions.authorize as jest.Mock).mockResolvedValue([
        { result: AuthorizeResult.DENY },
      ]);

      const response = await (request(app) as any)[method](path).send({});

      expect(response.status).toBe(403);
      expect(mockKubernetesService.getPolicyReports).not.toHaveBeenCalled();
      expect(mockKubernetesService.getPolicy).not.toHaveBeenCalled();
      expect(mockKubernetesService.getCrossplanePolicyReports).not.toHaveBeenCalled();
    });
  });

  describe('POST /reports', () => {
    it('should return reports when authorized', async () => {
      mockKubernetesService.getPolicyReports.mockResolvedValueOnce([
        { kind: 'PolicyReport', metadata: { uid: 'report-1', namespace: 'default' } } as any,
      ]);

      const response = await request(app)
        .post('/reports')
        .send({ entityRef: 'component:default/test' });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('items');
    });

    it('should return 403 when unauthorized', async () => {
      const denyingPermissions = mockServices.permissions.mock();
      denyingPermissions.authorize = jest.fn().mockResolvedValue([{ result: 'DENY' }]);

      const router = await createRouter({
        logger: mockServices.logger.mock(),
        permissions: denyingPermissions,
        discovery: mockServices.discovery.mock(),
        auth: mockServices.auth.mock(),
        httpAuth: httpAuth(),
        kubernetesService: mockKubernetesService,
      });

      const unauthorizedApp = express();
      unauthorizedApp.use(router);

      const response = await request(unauthorizedApp)
        .post('/reports')
        .send({ entityRef: 'component:default/test' });

      expect(response.status).toBe(403);
    });
  });

  describe('GET /policy', () => {
    it('should return 400 when required parameters are missing', async () => {
      const response = await request(app).get('/policy');

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Missing required query parameters');
    });

    it('should return policy when all parameters are provided', async () => {
      mockKubernetesService.getPolicy.mockResolvedValueOnce({
        kind: 'ClusterPolicy',
        metadata: { name: 'test-policy' },
      });

      const response = await request(app)
        .get('/policy')
        .query({
          clusterName: 'test-cluster',
          policyName: 'test-policy',
        });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('policy');
    });

    it('should return 403 when unauthorized', async () => {
      const denyingPermissions = mockServices.permissions.mock();
      denyingPermissions.authorize = jest.fn().mockResolvedValue([{ result: 'DENY' }]);

      const router = await createRouter({
        logger: mockServices.logger.mock(),
        permissions: denyingPermissions,
        discovery: mockServices.discovery.mock(),
        auth: mockServices.auth.mock(),
        httpAuth: httpAuth(),
        kubernetesService: mockKubernetesService,
      });

      const unauthorizedApp = express();
      unauthorizedApp.use(router);

      const response = await request(unauthorizedApp)
        .get('/policy')
        .query({
          clusterName: 'test-cluster',
          policyName: 'test-policy',
        });

      expect(response.status).toBe(403);
    });
  });

  describe('POST /crossplane-reports', () => {
    it('should return crossplane reports when authorized', async () => {
      mockKubernetesService.getCrossplanePolicyReports.mockResolvedValueOnce([
        { kind: 'PolicyReport', metadata: { uid: 'crossplane-1', namespace: 'default' } } as any,
      ]);

      const response = await request(app)
        .post('/crossplane-reports')
        .send({ entityRef: 'component:default/test' });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('items');
    });
  });
});

