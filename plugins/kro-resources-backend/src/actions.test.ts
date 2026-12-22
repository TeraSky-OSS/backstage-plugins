import { registerMcpActions } from './actions';
import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { InputError, ConflictError } from '@backstage/errors';
import { KubernetesService } from './service/KubernetesService';
import {
  showEventsInstancesPermission,
  showEventsResourcesPermission,
} from '@terasky/backstage-plugin-kro-common';

describe('registerMcpActions', () => {
  const mockActionsRegistry = {
    register: jest.fn(),
  };

  const mockService = {
    getResources: jest.fn(),
    getEvents: jest.fn(),
    getResourceGraph: jest.fn(),
  } as unknown as KubernetesService;

  const mockCatalog = {
    queryEntities: jest.fn(),
  };

  const mockPermissions = mockServices.permissions.mock();
  const mockAuth = mockServices.auth.mock();
  const userCredentials = mockCredentials.user('user:default/jane');
  const allowAll = () =>
    mockPermissions.authorize.mockImplementation(async (requests: any[]) =>
      requests.map(() => ({ result: AuthorizeResult.ALLOW })) as any,
    );
  const denyAll = () =>
    mockPermissions.authorize.mockImplementation(async (requests: any[]) =>
      requests.map(() => ({ result: AuthorizeResult.DENY })) as any,
    );
  const kroEntity = {
    metadata: {
      name: 'test-entity',
      namespace: 'default',
      annotations: {
        'backstage.io/managed-by-location': 'cluster: test-cluster',
        'terasky.backstage.io/kro-rgd-name': 'test-rgd',
        'terasky.backstage.io/kro-rgd-id': 'rgd-123',
        'terasky.backstage.io/kro-instance-uid': 'instance-123',
        'terasky.backstage.io/kro-rgd-crd-name': 'tests.kro.run',
      },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    allowAll();
  });

  it('should register all MCP actions', () => {
    registerMcpActions(
      mockActionsRegistry as any,
      mockService,
      mockCatalog as any,
      mockPermissions,
      mockAuth,
    );

    expect(mockActionsRegistry.register).toHaveBeenCalledTimes(3);

    const registeredActions = mockActionsRegistry.register.mock.calls.map(
      (call: any[]) => call[0].name
    );

    expect(registeredActions).toContain('get_kro_resources');
    expect(registeredActions).toContain('get_kro_resource_events');
    expect(registeredActions).toContain('get_kro_resource_graph');
  });

  describe('get_kro_resources action', () => {
    let resourcesAction: any;

    beforeEach(() => {
      registerMcpActions(
        mockActionsRegistry as any,
        mockService,
        mockCatalog as any,
        mockPermissions,
        mockAuth,
      );
      resourcesAction = mockActionsRegistry.register.mock.calls.find(
        (call: any[]) => call[0].name === 'get_kro_resources'
      )?.[0];
    });

    it('should throw InputError when all permissions denied', async () => {
      denyAll();

      await expect(
        resourcesAction.action({
          input: { backstageEntityName: 'test-entity' },
          credentials: userCredentials,
        })
      ).rejects.toThrow(InputError);
    });

    it('should throw InputError when entity not found', async () => {
      mockCatalog.queryEntities.mockResolvedValue({ items: [] });

      await expect(
        resourcesAction.action({
          input: { backstageEntityName: 'non-existent' },
          credentials: userCredentials,
        })
      ).rejects.toThrow(InputError);
    });

    it('should throw ConflictError when multiple entities found', async () => {
      mockCatalog.queryEntities.mockResolvedValue({
        items: [
          { metadata: { name: 'entity1' } },
          { metadata: { name: 'entity2' } },
        ],
      });

      await expect(
        resourcesAction.action({
          input: { backstageEntityName: 'ambiguous' },
          credentials: userCredentials,
        })
      ).rejects.toThrow(ConflictError);
    });

    it('should throw InputError when missing required annotations', async () => {
      mockCatalog.queryEntities.mockResolvedValue({
        items: [{
          metadata: {
            name: 'test-entity',
            annotations: {
              'backstage.io/managed-by-location': 'cluster: test-cluster',
            },
          },
        }],
      });

      await expect(
        resourcesAction.action({
          input: { backstageEntityName: 'test-entity' },
          credentials: userCredentials,
        })
      ).rejects.toThrow(InputError);
    });

    it('should fetch resources successfully', async () => {
      mockCatalog.queryEntities.mockResolvedValue({
        items: [{
          metadata: {
            name: 'test-entity',
            namespace: 'default',
            annotations: {
              'backstage.io/managed-by-location': 'cluster: test-cluster',
              'terasky.backstage.io/kro-rgd-name': 'test-rgd',
              'terasky.backstage.io/kro-rgd-id': 'rgd-123',
              'terasky.backstage.io/kro-instance-uid': 'instance-123',
              'terasky.backstage.io/kro-rgd-crd-name': 'tests.kro.run',
            },
          },
        }],
      });

      const mockResult = { resources: [], supportingResources: [] };
      (mockService.getResources as jest.Mock).mockResolvedValue(mockResult);

      const result = await resourcesAction.action({
        input: { backstageEntityName: 'test-entity' },
        credentials: userCredentials,
      });

      expect(mockService.getResources).toHaveBeenCalledWith(
        'test-cluster',
        'default',
        'test-rgd',
        'rgd-123',
        'instance-123',
        'test-entity',
        'tests.kro.run',
        userCredentials,
      );
      expect(result.output).toEqual(mockResult);
    });

    it('should throw InputError when missing managed-by-location annotation', async () => {
      mockCatalog.queryEntities.mockResolvedValue({
        items: [{
          metadata: {
            name: 'test-entity',
            annotations: {},
          },
        }],
      });

      await expect(
        resourcesAction.action({
          input: { backstageEntityName: 'test-entity' },
          credentials: userCredentials,
        })
      ).rejects.toThrow('Entity is missing required annotation');
    });

    it('should wrap generic errors in InputError', async () => {
      mockCatalog.queryEntities.mockRejectedValue(new Error('Database error'));

      await expect(
        resourcesAction.action({
          input: { backstageEntityName: 'test-entity' },
          credentials: userCredentials,
        })
      ).rejects.toThrow(InputError);
    });
  });

  describe('get_kro_resource_events action', () => {
    let eventsAction: any;

    beforeEach(() => {
      registerMcpActions(
        mockActionsRegistry as any,
        mockService,
        mockCatalog as any,
        mockPermissions,
        mockAuth,
      );
      eventsAction = mockActionsRegistry.register.mock.calls.find(
        (call: any[]) => call[0].name === 'get_kro_resource_events'
      )?.[0];
    });

    it.each([
      ["the entity's own instance", 'Test', showEventsInstancesPermission],
      ['a managed resource with the same name', 'Deployment', showEventsResourcesPermission],
    ])('checks the events permission for %s from the catalog entity', async (_, kind, permission) => {
      mockCatalog.queryEntities.mockResolvedValue({ items: [kroEntity] });
      (mockService.getEvents as jest.Mock).mockResolvedValue([]);

      await eventsAction.action({
        input: {
          backstageEntityName: 'test-entity',
          kubernetesNamespace: 'default',
          kubernetesResourceName: 'test-entity',
          kubernetesResourceKind: kind,
        },
        credentials: userCredentials,
      });

      expect(mockPermissions.authorize).toHaveBeenCalledWith(
        [{ permission }],
        { credentials: userCredentials },
      );
    });

    it('should throw InputError when permission denied', async () => {
      denyAll();

      await expect(
        eventsAction.action({
          input: {
            backstageEntityName: 'test-entity',
            kubernetesNamespace: 'default',
            kubernetesResourceName: 'test-resource',
            kubernetesResourceKind: 'Pod',
          },
          credentials: userCredentials,
        })
      ).rejects.toThrow(InputError);
    });

    it('should fetch events successfully', async () => {
      mockCatalog.queryEntities.mockResolvedValue({
        items: [{
          metadata: {
            name: 'test-entity',
            namespace: 'default',
            annotations: {
              'backstage.io/managed-by-location': 'cluster: test-cluster',
              'terasky.backstage.io/kro-rgd-name': 'test-rgd',
              'terasky.backstage.io/kro-rgd-id': 'rgd-123',
              'terasky.backstage.io/kro-instance-uid': 'instance-123',
              'terasky.backstage.io/kro-rgd-crd-name': 'tests.kro.run',
            },
          },
        }],
      });

      const mockEvents = [{ reason: 'Created', message: 'Resource created' }];
      (mockService.getEvents as jest.Mock).mockResolvedValue(mockEvents);

      const result = await eventsAction.action({
        input: {
          backstageEntityName: 'test-entity',
          kubernetesNamespace: 'default',
          kubernetesResourceName: 'test-resource',
          kubernetesResourceKind: 'Pod',
        },
        credentials: userCredentials,
      });

      expect(mockService.getEvents).toHaveBeenCalled();
      expect(result.output.events).toEqual(mockEvents);
    });

    it('should use RGD permission for ResourceGraphDefinition kind', async () => {
      mockCatalog.queryEntities.mockResolvedValue({
        items: [{
          metadata: {
            name: 'test-entity',
            namespace: 'default',
            annotations: {
              'backstage.io/managed-by-location': 'cluster: test-cluster',
              'terasky.backstage.io/kro-rgd-name': 'test-rgd',
              'terasky.backstage.io/kro-rgd-id': 'rgd-123',
              'terasky.backstage.io/kro-instance-uid': 'instance-123',
              'terasky.backstage.io/kro-rgd-crd-name': 'tests.kro.run',
            },
          },
        }],
      });

      const mockEvents: any[] = [];
      (mockService.getEvents as jest.Mock).mockResolvedValue(mockEvents);

      await eventsAction.action({
        input: {
          backstageEntityName: 'test-entity',
          kubernetesNamespace: 'default',
          kubernetesResourceName: 'test-rgd',
          kubernetesResourceKind: 'ResourceGraphDefinition',
        },
        credentials: userCredentials,
      });

      expect(mockPermissions.authorize).toHaveBeenCalled();
    });

    it('should use Instance permission for Application kind', async () => {
      mockCatalog.queryEntities.mockResolvedValue({
        items: [{
          metadata: {
            name: 'test-entity',
            namespace: 'default',
            annotations: {
              'backstage.io/managed-by-location': 'cluster: test-cluster',
              'terasky.backstage.io/kro-rgd-name': 'test-rgd',
              'terasky.backstage.io/kro-rgd-id': 'rgd-123',
              'terasky.backstage.io/kro-instance-uid': 'instance-123',
              'terasky.backstage.io/kro-rgd-crd-name': 'tests.kro.run',
            },
          },
        }],
      });

      const mockEvents: any[] = [];
      (mockService.getEvents as jest.Mock).mockResolvedValue(mockEvents);

      await eventsAction.action({
        input: {
          backstageEntityName: 'test-entity',
          kubernetesNamespace: 'default',
          kubernetesResourceName: 'test-app',
          kubernetesResourceKind: 'Application',
        },
        credentials: userCredentials,
      });

      expect(mockPermissions.authorize).toHaveBeenCalled();
    });

    it('should wrap generic errors in InputError', async () => {
      mockCatalog.queryEntities.mockRejectedValue(new Error('Database error'));

      await expect(
        eventsAction.action({
          input: {
            backstageEntityName: 'test-entity',
            kubernetesNamespace: 'default',
            kubernetesResourceName: 'test-resource',
            kubernetesResourceKind: 'Pod',
          },
          credentials: userCredentials,
        })
      ).rejects.toThrow(InputError);
    });
  });

  describe('get_kro_resource_graph action', () => {
    let graphAction: any;

    beforeEach(() => {
      registerMcpActions(
        mockActionsRegistry as any,
        mockService,
        mockCatalog as any,
        mockPermissions,
        mockAuth,
      );
      graphAction = mockActionsRegistry.register.mock.calls.find(
        (call: any[]) => call[0].name === 'get_kro_resource_graph'
      )?.[0];
    });

    it('should throw InputError when permission denied', async () => {
      denyAll();

      await expect(
        graphAction.action({
          input: { backstageEntityName: 'test-entity' },
          credentials: userCredentials,
        })
      ).rejects.toThrow(InputError);
    });

    it('should fetch resource graph successfully', async () => {
      mockCatalog.queryEntities.mockResolvedValue({
        items: [{
          metadata: {
            name: 'test-entity',
            namespace: 'default',
            annotations: {
              'backstage.io/managed-by-location': 'cluster: test-cluster',
              'terasky.backstage.io/kro-rgd-name': 'test-rgd',
              'terasky.backstage.io/kro-rgd-id': 'rgd-123',
              'terasky.backstage.io/kro-instance-uid': 'instance-123',
              'terasky.backstage.io/kro-rgd-crd-name': 'tests.kro.run',
            },
          },
        }],
      });

      const mockResources = [{ kind: 'Pod', name: 'test-pod' }];
      (mockService.getResourceGraph as jest.Mock).mockResolvedValue(mockResources);

      const result = await graphAction.action({
        input: { backstageEntityName: 'test-entity' },
        credentials: userCredentials,
      });

      expect(mockService.getResourceGraph).toHaveBeenCalled();
      expect(result.output.resources).toEqual(mockResources);
    });

    it('should wrap generic errors in InputError', async () => {
      mockCatalog.queryEntities.mockRejectedValue(new Error('Database error'));

      await expect(
        graphAction.action({
          input: { backstageEntityName: 'test-entity' },
          credentials: userCredentials,
        })
      ).rejects.toThrow(InputError);
    });
  });
  describe('security', () => {
    const getAction = (name: string) => {
      registerMcpActions(
        mockActionsRegistry as any,
        mockService,
        mockCatalog as any,
        mockPermissions,
        mockAuth,
      );
      return mockActionsRegistry.register.mock.calls.find(
        (call: any[]) => call[0].name === name,
      )?.[0];
    };

    beforeEach(() => {
      mockCatalog.queryEntities.mockResolvedValue({ items: [kroEntity] });
    });

    it('authorizes get_kro_resources with the caller credentials and never uses service credentials', async () => {
      (mockService.getResources as jest.Mock).mockResolvedValue({ resources: [], supportingResources: [] });

      await getAction('get_kro_resources').action({
        input: { backstageEntityName: 'test-entity' },
        credentials: userCredentials,
      });

      for (const call of mockPermissions.authorize.mock.calls) {
        expect(call[1]).toEqual({ credentials: userCredentials });
      }
      expect(mockAuth.getOwnServiceCredentials).not.toHaveBeenCalled();
    });

    it('denies get_kro_resources when every list permission is DENY', async () => {
      denyAll();

      await expect(
        getAction('get_kro_resources').action({
          input: { backstageEntityName: 'test-entity' },
          credentials: userCredentials,
        }),
      ).rejects.toThrow(InputError);
      expect(mockService.getResources).not.toHaveBeenCalled();
    });

    it('filters get_kro_resources output to the granted list permissions', async () => {
      (mockService.getResources as jest.Mock).mockResolvedValue({
        resources: [
          { type: 'Instance', name: 'inst' },
          { type: 'Resource', name: 'res' },
        ],
        supportingResources: [{ kind: 'ResourceGraphDefinition' }],
      });
      // instances: ALLOW, rgds: DENY, resources: DENY
      mockPermissions.authorize.mockResolvedValueOnce([
        { result: AuthorizeResult.ALLOW },
        { result: AuthorizeResult.DENY },
        { result: AuthorizeResult.DENY },
      ]);

      const result = await getAction('get_kro_resources').action({
        input: { backstageEntityName: 'test-entity' },
        credentials: userCredentials,
      });

      expect(result.output).toEqual({
        resources: [{ type: 'Instance', name: 'inst' }],
        supportingResources: [],
      });
    });

    it('passes the caller credentials to getEvents and denies on DENY', async () => {
      (mockService.getEvents as jest.Mock).mockResolvedValue([]);
      const input = {
        backstageEntityName: 'test-entity',
        kubernetesNamespace: 'default',
        kubernetesResourceName: 'test-resource',
        kubernetesResourceKind: 'Pod',
      };

      await getAction('get_kro_resource_events').action({ input, credentials: userCredentials });
      expect(mockPermissions.authorize).toHaveBeenCalledWith(expect.anything(), {
        credentials: userCredentials,
      });
      expect(mockService.getEvents).toHaveBeenCalledWith(
        'test-cluster',
        'default',
        'test-resource',
        'Pod',
        userCredentials,
      );

      jest.clearAllMocks();
      denyAll();
      await expect(
        getAction('get_kro_resource_events').action({ input, credentials: userCredentials }),
      ).rejects.toThrow(InputError);
      expect(mockService.getEvents).not.toHaveBeenCalled();
    });

    it('passes the caller credentials to getResourceGraph and denies on DENY', async () => {
      (mockService.getResourceGraph as jest.Mock).mockResolvedValue([]);

      await getAction('get_kro_resource_graph').action({
        input: { backstageEntityName: 'test-entity' },
        credentials: userCredentials,
      });
      expect(mockPermissions.authorize).toHaveBeenCalledWith(expect.anything(), {
        credentials: userCredentials,
      });
      expect(mockService.getResourceGraph).toHaveBeenCalledWith(
        'test-cluster',
        'default',
        'test-rgd',
        'rgd-123',
        'instance-123',
        'test-entity',
        userCredentials,
      );

      jest.clearAllMocks();
      denyAll();
      await expect(
        getAction('get_kro_resource_graph').action({
          input: { backstageEntityName: 'test-entity' },
          credentials: userCredentials,
        }),
      ).rejects.toThrow(InputError);
      expect(mockService.getResourceGraph).not.toHaveBeenCalled();
    });
  });
});

