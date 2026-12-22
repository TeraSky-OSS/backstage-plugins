import { KubernetesService } from './KubernetesService';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { InputError } from '@backstage/errors';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('KubernetesService', () => {
  const mockLogger = mockServices.logger.mock();
  const mockDiscovery = mockServices.discovery.mock();
  const mockAuth = mockServices.auth.mock();
  const userCredentials = mockCredentials.user('user:default/jane');

  let service: KubernetesService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockDiscovery.getBaseUrl.mockResolvedValue('http://kubernetes-backend');
    mockAuth.getPluginRequestToken.mockResolvedValue({ token: 'test-token' });

    service = new KubernetesService(mockLogger, mockDiscovery, mockAuth);
  });

  describe('getResources', () => {
    it('should fetch KRO resources', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/apis/kro.run/v1alpha1/resourcegraphdefinitions/test-rgd', () => {
          return HttpResponse.json({
            apiVersion: 'kro.run/v1alpha1',
            kind: 'ResourceGraphDefinition',
            metadata: { 
              name: 'test-rgd',
              uid: 'rgd-123',
            },
            spec: {
              schema: {
                group: 'kro.run',
                kind: 'Test',
              },
              resources: [
                {
                  id: 'deployment',
                  template: {
                    apiVersion: 'apps/v1',
                    kind: 'Deployment',
                    metadata: { name: 'test-deployment' },
                  },
                },
              ],
            },
          });
        }),
        // GraphRevisions endpoint — return 404 to simulate kro < 0.9.0 (no GraphRevision CRD)
        http.get('http://kubernetes-backend/proxy/apis/kro.run/v1alpha1/graphrevisions', () => {
          return new HttpResponse(null, { status: 404 });
        }),
        http.get('http://kubernetes-backend/proxy/apis/apiextensions.k8s.io/v1/customresourcedefinitions/tests.kro.run', () => {
          return HttpResponse.json({
            apiVersion: 'apiextensions.k8s.io/v1',
            kind: 'CustomResourceDefinition',
            metadata: { name: 'tests.kro.run' },
            spec: {
              group: 'kro.run',
              names: { plural: 'tests' },
              versions: [{ name: 'v1alpha1', served: true, storage: true }],
            },
          });
        }),
        http.get('http://kubernetes-backend/proxy/apis/kro.run/v1alpha1/namespaces/default/tests/test-entity', () => {
          return HttpResponse.json({
            apiVersion: 'kro.run/v1alpha1',
            kind: 'Test',
            metadata: {
              name: 'test-entity',
              namespace: 'default',
              uid: 'instance-123',
              creationTimestamp: '2024-01-01T00:00:00Z',
            },
            spec: { name: 'test' },
            status: {
              conditions: [
                { type: 'InstanceSynced', status: 'True' },
              ],
            },
          });
        }),
        http.get('http://kubernetes-backend/proxy/apis/apps/v1/namespaces/default/deployments', () => {
          // Label selector query returns empty list
          return HttpResponse.json({ items: [] });
        }),
        http.get('http://kubernetes-backend/proxy/apis/apps/v1/namespaces/default/deployments/test-deployment', () => {
          // Direct fetch by name also returns 404 (resource doesn't exist)
          return HttpResponse.json({ message: 'Not found' }, { status: 404 });
        }),
      );

      const result = await service.getResources(
        'test-cluster',
        'default',
        'test-rgd',
        'rgd-123',
        'instance-123',
        'test-entity',
        'tests.kro.run',
        userCredentials,
      );

      expect(result.resources).toHaveLength(1);
      expect(result.resources[0].type).toBe('Instance');
      expect(result.supportingResources).toHaveLength(2);
    });

    it('should throw error on failed request', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/*', () => {
          return new HttpResponse('Not Found', { status: 404 });
        }),
      );

      await expect(
        service.getResources(
          'test-cluster',
          'default',
          'test-rgd',
          'rgd-123',
          'instance-123',
          'test-entity',
          'tests.kro.run',
          userCredentials,
        )
      ).rejects.toThrow('Failed to fetch Kubernetes resources');
    });
  });

  describe('getEvents', () => {
    it('should fetch events for a resource', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/api/v1/namespaces/default/events', () => {
          return HttpResponse.json({
            items: [
              {
                metadata: { name: 'event-1', namespace: 'default' },
                involvedObject: { kind: 'Pod', name: 'my-pod' },
                reason: 'Created',
                message: 'Pod created',
                type: 'Normal',
              },
            ],
          });
        }),
      );

      const result = await service.getEvents(
        'test-cluster',
        'default',
        'my-pod',
        'Pod',
        userCredentials,
      );

      expect(result).toHaveLength(1);
      expect(result[0].reason).toBe('Created');
    });

    it('should throw error on failed request', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/*', () => {
          return new HttpResponse('Internal Server Error', { status: 500 });
        }),
      );

      await expect(
        service.getEvents('test-cluster', 'default', 'my-pod', 'Pod', userCredentials)
      ).rejects.toThrow();
    });
  });

  describe('getResourceGraph', () => {
    it('should fetch resource graph', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/apis/kro.run/v1alpha1/resourcegraphdefinitions/test-rgd', () => {
          return HttpResponse.json({
            apiVersion: 'kro.run/v1alpha1',
            kind: 'ResourceGraphDefinition',
            metadata: { 
              name: 'test-rgd',
              uid: 'rgd-123',
            },
            spec: {
              schema: {
                group: 'kro.run',
                kind: 'Test',
              },
              resources: [],
            },
          });
        }),
        http.get('http://kubernetes-backend/proxy/apis/apiextensions.k8s.io/v1/customresourcedefinitions/tests.kro.run', () => {
          return HttpResponse.json({
            apiVersion: 'apiextensions.k8s.io/v1',
            kind: 'CustomResourceDefinition',
            metadata: { name: 'tests.kro.run' },
            spec: {
              group: 'kro.run',
              names: { plural: 'tests' },
              versions: [{ name: 'v1alpha1', served: true, storage: true }],
            },
          });
        }),
        http.get('http://kubernetes-backend/proxy/apis/kro.run/v1alpha1/namespaces/default/tests/test-entity', () => {
          return HttpResponse.json({
            apiVersion: 'kro.run/v1alpha1',
            kind: 'Test',
            metadata: {
              name: 'test-entity',
              namespace: 'default',
            },
            spec: { name: 'test' },
          });
        }),
      );

      const result = await service.getResourceGraph(
        'test-cluster',
        'default',
        'test-rgd',
        'rgd-123',
        'instance-123',
        'test-entity',
        userCredentials,
      );

      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe('getPluralKind', () => {
    it('should handle special plural forms', () => {
      // Access private method via any
      const getPluralKind = (service as any).getPluralKind.bind(service);
      
      expect(getPluralKind('Ingress')).toBe('ingresses');
      expect(getPluralKind('Proxy')).toBe('proxies');
      expect(getPluralKind('Index')).toBe('indices');
      expect(getPluralKind('Matrix')).toBe('matrices');
      expect(getPluralKind('Vertex')).toBe('vertices');
      expect(getPluralKind('Pod')).toBe('pods');
      expect(getPluralKind('Deployment')).toBe('deployments');
    });
  });

  describe('getApiGroup', () => {
    it('should extract API group from apiVersion', () => {
      // Access private method via any
      const getApiGroup = (service as any).getApiGroup.bind(service);
      
      expect(getApiGroup('apps/v1')).toBe('apps');
      expect(getApiGroup('networking.k8s.io/v1')).toBe('networking.k8s.io');
      expect(getApiGroup('v1')).toBe('core');
      expect(getApiGroup(undefined)).toBe('Unknown');
    });
  });
  describe('security', () => {
    it('requests the proxy token on behalf of the calling user', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/api/v1/namespaces/default/events', () =>
          HttpResponse.json({ items: [] }),
        ),
      );

      await service.getEvents('test-cluster', 'default', 'my-pod', 'Pod', userCredentials);

      expect(mockAuth.getPluginRequestToken).toHaveBeenCalledWith({
        onBehalfOf: userCredentials,
        targetPluginId: 'kubernetes',
      });
      expect(mockAuth.getOwnServiceCredentials).not.toHaveBeenCalled();
    });

    it('encodes caller-controlled namespace values as a single path segment', async () => {
      let requestedUrl: string | undefined;
      server.use(
        http.get('http://kubernetes-backend/proxy/*', ({ request }) => {
          requestedUrl = request.url;
          return HttpResponse.json({ items: [] });
        }),
      );

      await service.getEvents('test-cluster', 'kube-system/secrets#', 'my-pod', 'Pod', userCredentials);

      expect(requestedUrl).toContain(
        '/proxy/api/v1/namespaces/kube-system%2Fsecrets%23/events?fieldSelector=',
      );
      expect(requestedUrl).not.toContain('/namespaces/kube-system/secrets');
    });

    it('rejects dot segments in caller-controlled values', async () => {
      await expect(
        service.getEvents('test-cluster', '..', 'my-pod', 'Pod', userCredentials),
      ).rejects.toThrow(InputError);
      await expect(
        service.getResourceGraph('test-cluster', 'default', '..', 'rgd-1', 'i-1', 'x', userCredentials),
      ).rejects.toThrow(InputError);
      expect(mockAuth.getPluginRequestToken).not.toHaveBeenCalled();
    });

    it('encodes the RGD name in getResources', async () => {
      let requestedUrl: string | undefined;
      server.use(
        http.get('http://kubernetes-backend/proxy/*', ({ request }) => {
          requestedUrl = requestedUrl ?? request.url;
          return new HttpResponse('Not Found', { status: 404 });
        }),
      );

      await expect(
        service.getResources(
          'test-cluster',
          'default',
          '../../../api/v1/secrets',
          'rgd-1',
          'i-1',
          'x',
          'tests.kro.run',
          userCredentials,
        ),
      ).rejects.toThrow();
      expect(requestedUrl).toBe(
        'http://kubernetes-backend/proxy/apis/kro.run/v1alpha1/resourcegraphdefinitions/..%2F..%2F..%2Fapi%2Fv1%2Fsecrets',
      );
    });
  });
});

