import { KubernetesService } from './KubernetesService';
import { NotAllowedError } from '@backstage/errors';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const userCredentials = mockCredentials.user('user:default/jane');

describe('KubernetesService', () => {
  const mockLogger = mockServices.logger.mock();
  const mockDiscovery = mockServices.discovery.mock();
  const mockAuth = mockServices.auth.mock();
  const mockConfig = new ConfigReader({});

  let service: KubernetesService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockDiscovery.getBaseUrl.mockResolvedValue('http://kubernetes-backend');
    mockAuth.getOwnServiceCredentials.mockResolvedValue({ $$type: '@backstage/BackstageCredentials', principal: { type: 'service', subject: 'test-service' } } as any);
    mockAuth.getPluginRequestToken.mockResolvedValue({ token: 'test-token' });

    service = new KubernetesService(mockLogger, mockDiscovery, mockAuth, mockConfig);
  });

  describe('caller identity and path safety', () => {
    it('requests the kubernetes token on behalf of the calling user', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/apis/kyverno.io/v1/clusterpolicies/test-policy', () =>
          HttpResponse.json({ kind: 'ClusterPolicy' }),
        ),
      );

      await service.getPolicy(userCredentials, 'test-cluster', undefined, 'test-policy');

      expect(mockAuth.getPluginRequestToken).toHaveBeenCalledWith({
        onBehalfOf: userCredentials,
        targetPluginId: 'kubernetes',
      });
      expect(mockAuth.getOwnServiceCredentials).not.toHaveBeenCalled();
    });

    it('fetches workloads on behalf of the calling user and encodes the entity name', async () => {
      const seen: string[] = [];
      server.use(
        http.post('http://kubernetes-backend/services/*', ({ request }) => {
          seen.push(new URL(request.url).pathname);
          return HttpResponse.json({ items: [] });
        }),
      );

      await service.getPolicyReports(
        { entity: { kind: 'Component', metadata: { name: 'a/b?c', namespace: 'default' } } },
        userCredentials,
      );

      expect(seen).toEqual(['/services/a%2Fb%3Fc']);
      expect(mockAuth.getPluginRequestToken).toHaveBeenCalledWith({
        onBehalfOf: userCredentials,
        targetPluginId: 'kubernetes',
      });
      expect(mockAuth.getOwnServiceCredentials).not.toHaveBeenCalled();
    });

    it.each([
      ['../../../../api/v1/secrets', undefined],
      ['..', undefined],
      ['test-policy', '..'],
      ['test-policy', '../../api/v1/secrets'],
    ])('does not let policyName=%p namespace=%p escape the policy APIs', async (policyName, namespace) => {
      const seen: string[] = [];
      server.use(
        http.all('http://kubernetes-backend/*', ({ request }) => {
          seen.push(request.url);
          return HttpResponse.json({ kind: 'SecretList', items: [] });
        }),
      );

      await expect(
        service.getPolicy(userCredentials, 'test-cluster', namespace, policyName),
      ).rejects.toThrow(/Invalid/);
      expect(seen).toEqual([]);
    });

    it('encodes annotation values used to build crossplane paths', async () => {
      const seen: string[] = [];
      server.use(
        http.get('http://kubernetes-backend/proxy/*', ({ request }) => {
          seen.push(new URL(request.url).pathname);
          return new HttpResponse(null, { status: 404 });
        }),
      );

      await service.getCrossplanePolicyReports(
        {
          entity: {
            metadata: {
              name: 'e',
              annotations: {
                'backstage.io/managed-by-location': 'cluster: test-cluster',
                'terasky.backstage.io/crossplane-version': 'v2',
                'terasky.backstage.io/composite-plural': 'secrets',
                'terasky.backstage.io/composite-group': '../../api',
                'terasky.backstage.io/composite-version': 'v1',
                'terasky.backstage.io/composite-name': 'x/../../y',
              },
            },
          },
        },
        userCredentials,
      );

      expect(seen).toEqual(['/proxy/apis/..%2F..%2Fapi/v1/secrets/x%2F..%2F..%2Fy']);
    });
  });

  describe('getPolicyReports', () => {
    it('should fetch policy reports for entity workloads', async () => {
      server.use(
        http.post('http://kubernetes-backend/services/test-entity', () => {
          return HttpResponse.json({
            items: [
              {
                cluster: { name: 'test-cluster' },
                resources: [
                  {
                    resources: [
                      {
                        metadata: {
                          uid: 'pod-uid-123',
                          namespace: 'default',
                        },
                      },
                    ],
                  },
                ],
              },
            ],
          });
        }),
        http.get('http://kubernetes-backend/proxy/apis/wgpolicyk8s.io/v1alpha2/namespaces/default/policyreports/pod-uid-123', () => {
          return HttpResponse.json({
            metadata: { uid: 'report-123', namespace: 'default' },
            scope: { kind: 'Pod', name: 'test-pod' },
            summary: { error: 0, fail: 1, pass: 5, skip: 0, warn: 0 },
            results: [],
          });
        }),
      );

      const result = await service.getPolicyReports({
        entity: {
          kind: 'Component',
          metadata: { name: 'test-entity', namespace: 'default' },
        },
      }, userCredentials);

      expect(result).toHaveLength(1);
      expect(result[0].clusterName).toBe('test-cluster');
    });

    it('should handle missing metadata gracefully', async () => {
      server.use(
        http.post('http://kubernetes-backend/services/test-entity', () => {
          return HttpResponse.json({
            items: [
              {
                cluster: { name: 'test-cluster' },
                resources: [
                  {
                    resources: [
                      {
                        metadata: {},
                      },
                    ],
                  },
                ],
              },
            ],
          });
        }),
      );

      const result = await service.getPolicyReports({
        entity: {
          kind: 'Component',
          metadata: { name: 'test-entity', namespace: 'default' },
        },
      }, userCredentials);

      expect(result).toHaveLength(0);
    });

    it('should throw error when workloads fetch fails', async () => {
      server.use(
        http.post('http://kubernetes-backend/services/test-entity', () => {
          return new HttpResponse('Internal Server Error', { status: 500 });
        }),
      );

      await expect(
        service.getPolicyReports({
          entity: {
            kind: 'Component',
            metadata: { name: 'test-entity', namespace: 'default' },
          },
        }, userCredentials)
      ).rejects.toThrow('Failed to fetch workloads');
    });
  });

  describe('getPolicy', () => {
    it('treats an empty namespace as a cluster-scoped lookup', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/apis/kyverno.io/v1/clusterpolicies/test-policy', () =>
          HttpResponse.json({ kind: 'ClusterPolicy', metadata: { name: 'test-policy' } }),
        ),
      );

      const result = await service.getPolicy(userCredentials, 'test-cluster', '', 'test-policy');

      expect(result.kind).toBe('ClusterPolicy');
    });

    it('still rejects an empty policy name', async () => {
      await expect(
        service.getPolicy(userCredentials, 'test-cluster', undefined, ''),
      ).rejects.toThrow('Invalid policy name');
    });

    it('reports a Kubernetes access denial instead of "not found"', async () => {
      server.use(
        http.get(/http:\/\/kubernetes-backend\/proxy\/.*/, () =>
          new HttpResponse('Forbidden', { status: 403 }),
        ),
      );

      await expect(
        service.getPolicy(userCredentials, 'test-cluster', undefined, 'test-policy'),
      ).rejects.toThrow(NotAllowedError);
    });

    it('should fetch cluster policy', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/apis/kyverno.io/v1/clusterpolicies/test-policy', () => {
          return HttpResponse.json({
            apiVersion: 'kyverno.io/v1',
            kind: 'ClusterPolicy',
            metadata: { name: 'test-policy' },
            spec: { rules: [] },
          });
        }),
      );

      const result = await service.getPolicy(userCredentials, 'test-cluster', undefined, 'test-policy');

      expect(result.kind).toBe('ClusterPolicy');
      expect(result.metadata.name).toBe('test-policy');
    });

    it('should fetch namespaced policy when cluster policy not found', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/apis/kyverno.io/v1/clusterpolicies/test-policy', () => {
          return new HttpResponse('Not Found', { status: 404 });
        }),
        http.get('http://kubernetes-backend/proxy/apis/kyverno.io/v1/namespaces/default/policies/test-policy', () => {
          return HttpResponse.json({
            apiVersion: 'kyverno.io/v1',
            kind: 'Policy',
            metadata: { name: 'test-policy', namespace: 'default' },
            spec: { rules: [] },
          });
        }),
      );

      const result = await service.getPolicy(userCredentials, 'test-cluster', 'default', 'test-policy');

      expect(result.kind).toBe('Policy');
      expect(result.metadata.namespace).toBe('default');
    });

    it('should throw error when policy not found', async () => {
      server.use(
        http.get(/http:\/\/kubernetes-backend\/proxy\/.*/, () => {
          return new HttpResponse('Not Found', { status: 404 });
        }),
      );

      await expect(
        service.getPolicy(userCredentials, 'test-cluster', undefined, 'non-existent')
      ).rejects.toThrow();
    });

    it('should fetch cluster-scoped ValidatingPolicy using source hint', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/apis/policies.kyverno.io/v1/validatingpolicies/allowed-annotations', () => {
          return HttpResponse.json({
            apiVersion: 'policies.kyverno.io/v1',
            kind: 'ValidatingPolicy',
            metadata: { name: 'allowed-annotations' },
            spec: {},
          });
        }),
      );

      const result = await service.getPolicy(userCredentials, 'test-cluster', undefined, 'allowed-annotations', 'KyvernoValidatingPolicy');

      expect(result.kind).toBe('ValidatingPolicy');
      expect(result.apiVersion).toBe('policies.kyverno.io/v1');
    });

    it('should fetch namespaced NamespacedValidatingPolicy using source hint', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/apis/policies.kyverno.io/v1/namespaces/default/namespacedvalidatingpolicies/my-policy', () => {
          return HttpResponse.json({
            apiVersion: 'policies.kyverno.io/v1',
            kind: 'NamespacedValidatingPolicy',
            metadata: { name: 'my-policy', namespace: 'default' },
            spec: {},
          });
        }),
      );

      const result = await service.getPolicy(userCredentials, 'test-cluster', 'default', 'my-policy', 'KyvernoNamespacedValidatingPolicy');

      expect(result.kind).toBe('NamespacedValidatingPolicy');
      expect(result.metadata.namespace).toBe('default');
    });

    it('should fall back to full order when source path returns 404', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/apis/policies.kyverno.io/v1/validatingpolicies/my-policy', () => {
          return new HttpResponse('Not Found', { status: 404 });
        }),
        http.get('http://kubernetes-backend/proxy/apis/kyverno.io/v1/clusterpolicies/my-policy', () => {
          return HttpResponse.json({
            apiVersion: 'kyverno.io/v1',
            kind: 'ClusterPolicy',
            metadata: { name: 'my-policy' },
            spec: { rules: [] },
          });
        }),
      );

      const result = await service.getPolicy(userCredentials, 'test-cluster', undefined, 'my-policy', 'KyvernoValidatingPolicy');

      expect(result.kind).toBe('ClusterPolicy');
    });

    it('should throw when all paths are exhausted', async () => {
      server.use(
        http.get(/http:\/\/kubernetes-backend\/proxy\/.*/, () => {
          return new HttpResponse('Not Found', { status: 404 });
        }),
      );

      await expect(
        service.getPolicy(userCredentials, 'test-cluster', 'default', 'non-existent-policy')
      ).rejects.toThrow('Policy non-existent-policy not found');
    });

    it('should fetch MutatingPolicy using source hint', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/apis/policies.kyverno.io/v1/mutatingpolicies/add-labels', () => {
          return HttpResponse.json({
            apiVersion: 'policies.kyverno.io/v1',
            kind: 'MutatingPolicy',
            metadata: { name: 'add-labels' },
            spec: {},
          });
        }),
      );

      const result = await service.getPolicy(userCredentials, 'test-cluster', undefined, 'add-labels', 'KyvernoMutatingPolicy');

      expect(result.kind).toBe('MutatingPolicy');
    });

    it('should fetch deprecated ClusterPolicy using kyverno source hint', async () => {
      server.use(
        http.get('http://kubernetes-backend/proxy/apis/kyverno.io/v1/clusterpolicies/old-policy', () => {
          return HttpResponse.json({
            apiVersion: 'kyverno.io/v1',
            kind: 'ClusterPolicy',
            metadata: { name: 'old-policy' },
            spec: { rules: [] },
          });
        }),
      );

      const result = await service.getPolicy(userCredentials, 'test-cluster', undefined, 'old-policy', 'kyverno');

      expect(result.kind).toBe('ClusterPolicy');
      expect(result.apiVersion).toBe('kyverno.io/v1');
    });
  });

  describe('getCrossplanePolicyReports', () => {
    it('reports a Kubernetes access denial instead of returning no reports', async () => {
      const entity = {
        metadata: {
          name: 'test-entity',
          annotations: {
            'backstage.io/managed-by-location': 'cluster: test-cluster',
            'backstage.io/kubernetes-label-selector': 'crossplane.io/claim-namespace=default',
            'terasky.backstage.io/crossplane-version': 'v1',
            'terasky.backstage.io/claim-plural': 'testclaims',
            'terasky.backstage.io/claim-group': 'test.example.com',
            'terasky.backstage.io/claim-version': 'v1alpha1',
            'terasky.backstage.io/claim-name': 'my-claim',
          },
        },
      };
      server.use(
        http.get(/http:\/\/kubernetes-backend\/proxy\/.*/, () =>
          new HttpResponse('Forbidden', { status: 403 }),
        ),
      );

      await expect(
        service.getCrossplanePolicyReports({ entity }, userCredentials),
      ).rejects.toThrow(NotAllowedError);
    });

    it('should fetch policy reports for v1 crossplane resources', async () => {
      const entity = {
        metadata: {
          name: 'test-entity',
          annotations: {
            'backstage.io/managed-by-location': 'cluster: test-cluster',
            'backstage.io/kubernetes-label-selector': 'crossplane.io/claim-namespace=default',
            'terasky.backstage.io/crossplane-version': 'v1',
            'terasky.backstage.io/claim-plural': 'testclaims',
            'terasky.backstage.io/claim-group': 'test.example.com',
            'terasky.backstage.io/claim-version': 'v1alpha1',
            'terasky.backstage.io/claim-name': 'my-claim',
          },
        },
      };

      server.use(
        http.get('http://kubernetes-backend/proxy/apis/test.example.com/v1alpha1/namespaces/default/testclaims/my-claim', () => {
          return HttpResponse.json({
            apiVersion: 'test.example.com/v1alpha1',
            kind: 'TestClaim',
            metadata: {
              name: 'my-claim',
              namespace: 'default',
              uid: 'claim-uid-123',
            },
          });
        }),
        http.get('http://kubernetes-backend/proxy/apis/wgpolicyk8s.io/v1alpha2/namespaces/default/policyreports/claim-uid-123', () => {
          return HttpResponse.json({
            metadata: { uid: 'report-123', namespace: 'default' },
            scope: { kind: 'TestClaim', name: 'my-claim' },
            summary: { error: 0, fail: 0, pass: 3, skip: 0, warn: 0 },
          });
        }),
      );

      const result = await service.getCrossplanePolicyReports({ entity }, userCredentials);

      expect(result).toHaveLength(1);
      expect(result[0].clusterName).toBe('test-cluster');
    });

    it('should fetch policy reports for v2 namespaced composite', async () => {
      const entity = {
        metadata: {
          name: 'test-entity',
          annotations: {
            'backstage.io/managed-by-location': 'cluster: test-cluster',
            'backstage.io/kubernetes-label-selector': 'crossplane.io/composite-namespace=default',
            'terasky.backstage.io/crossplane-version': 'v2',
            'terasky.backstage.io/composite-plural': 'composites',
            'terasky.backstage.io/composite-group': 'test.example.com',
            'terasky.backstage.io/composite-version': 'v1alpha1',
            'terasky.backstage.io/composite-name': 'my-composite',
            'terasky.backstage.io/crossplane-scope': 'Namespaced',
          },
        },
      };

      server.use(
        http.get('http://kubernetes-backend/proxy/apis/test.example.com/v1alpha1/namespaces/default/composites/my-composite', () => {
          return HttpResponse.json({
            apiVersion: 'test.example.com/v1alpha1',
            kind: 'Composite',
            metadata: {
              name: 'my-composite',
              namespace: 'default',
              uid: 'composite-uid-123',
            },
          });
        }),
        http.get('http://kubernetes-backend/proxy/apis/wgpolicyk8s.io/v1alpha2/namespaces/default/policyreports/composite-uid-123', () => {
          return HttpResponse.json({
            metadata: { uid: 'report-123', namespace: 'default' },
            scope: { kind: 'Composite', name: 'my-composite' },
            summary: { error: 0, fail: 0, pass: 5, skip: 0, warn: 0 },
          });
        }),
      );

      const result = await service.getCrossplanePolicyReports({ entity }, userCredentials);

      expect(result).toHaveLength(1);
    });

    it('should fetch cluster-scoped policy reports', async () => {
      const entity = {
        metadata: {
          name: 'test-entity',
          annotations: {
            'backstage.io/managed-by-location': 'cluster: test-cluster',
            'terasky.backstage.io/crossplane-version': 'v2',
            'terasky.backstage.io/composite-plural': 'composites',
            'terasky.backstage.io/composite-group': 'test.example.com',
            'terasky.backstage.io/composite-version': 'v1alpha1',
            'terasky.backstage.io/composite-name': 'my-composite',
            'terasky.backstage.io/crossplane-scope': 'Cluster',
          },
        },
      };

      server.use(
        http.get('http://kubernetes-backend/proxy/apis/test.example.com/v1alpha1/composites/my-composite', () => {
          return HttpResponse.json({
            apiVersion: 'test.example.com/v1alpha1',
            kind: 'Composite',
            metadata: {
              name: 'my-composite',
              uid: 'composite-uid-123',
            },
          });
        }),
        http.get('http://kubernetes-backend/proxy/apis/wgpolicyk8s.io/v1alpha2/clusterpolicyreports/composite-uid-123', () => {
          return HttpResponse.json({
            metadata: { uid: 'report-123' },
            scope: { kind: 'Composite', name: 'my-composite' },
            summary: { error: 0, fail: 0, pass: 5, skip: 0, warn: 0 },
          });
        }),
      );

      const result = await service.getCrossplanePolicyReports({ entity }, userCredentials);

      expect(result).toHaveLength(1);
    });

    it('should throw error when cluster annotation is missing', async () => {
      const entity = {
        metadata: {
          name: 'test-entity',
          annotations: {},
        },
      };

      await expect(
        service.getCrossplanePolicyReports({ entity }, userCredentials)
      ).rejects.toThrow('Missing cluster annotation');
    });
  });

  describe('getAnnotation', () => {
    it('should use custom annotation prefix from config', () => {
      const customConfig = new ConfigReader({
        kubernetesIngestor: {
          annotationPrefix: 'custom.example.com',
        },
      });

      const customService = new KubernetesService(
        mockLogger,
        mockDiscovery,
        mockAuth,
        customConfig,
      );

      // Access private method via any
      const getAnnotation = (customService as any).getAnnotation.bind(customService);
      
      const annotations = {
        'custom.example.com/test-key': 'custom-value',
        'terasky.backstage.io/test-key': 'default-value',
      };

      expect(getAnnotation(annotations, 'test-key')).toBe('custom-value');
    });

    it('should fall back to default prefix', () => {
      // Access private method via any
      const getAnnotation = (service as any).getAnnotation.bind(service);
      
      const annotations = {
        'terasky.backstage.io/test-key': 'default-value',
      };

      expect(getAnnotation(annotations, 'test-key')).toBe('default-value');
    });
  });
});

