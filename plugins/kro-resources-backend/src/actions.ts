import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { PermissionsService, AuthService } from '@backstage/backend-plugin-api';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { ConflictError, InputError } from '@backstage/errors';
import {
  listInstancesPermission,
  listRGDsPermission,
  listResourcesPermission,
  showResourceGraph,
} from '@terasky/backstage-plugin-kro-common';
import { KubernetesService } from './service/KubernetesService';
import {
  eventsPermissionFor,
  filterResourcesByPermission,
} from './service/permissionFilter';

async function getEntityAndKroInfo(catalog: CatalogService, name: string, kind: string = 'component', namespace: string = 'default', credentials?: any): Promise<{ entity: any; kroInfo: { clusterName: string; rgdName: string; rgdId: string; instanceId: string; instanceName: string; crdName: string; namespace: string } }> {
  const filter: Record<string, string> = { 'metadata.name': name };
  filter.kind = kind;
  filter['metadata.namespace'] = namespace;

  const { items } = await catalog.queryEntities(
    { filter },
    { credentials },
  );

  if (items.length === 0) {
    throw new InputError(`No entity found with name "${name}"`);
  }

  if (items.length > 1) {
    throw new ConflictError(
      `Multiple entities found with name "${name}", please provide more specific filters.`,
    );
  }

  const [entity] = items;
  const annotations = entity.metadata.annotations || {};
  const clusterLocation = annotations['backstage.io/managed-by-location'];
  
  if (!clusterLocation) {
    throw new InputError('Entity is missing required annotation: backstage.io/managed-by-location');
  }

  const clusterName = clusterLocation.split(': ')[1];
  const rgdName = annotations['terasky.backstage.io/kro-rgd-name'];
  const rgdId = annotations['terasky.backstage.io/kro-rgd-id'];
  const instanceId = annotations['terasky.backstage.io/kro-instance-uid'];
  const crdName = annotations['terasky.backstage.io/kro-rgd-crd-name'];

  if (!rgdName || !rgdId || !instanceId || !crdName) {
    throw new InputError('Entity is missing required KRO annotations');
  }

  const kroInfo = {
    clusterName,
    rgdName,
    rgdId,
    instanceId,
    instanceName: entity.metadata.name,
    crdName,
    namespace: entity.metadata.namespace || annotations.namespace || 'default',
  };

  return { entity, kroInfo };
}

export function registerMcpActions(
  actionsRegistry: typeof actionsRegistryServiceRef.T,
  service: KubernetesService,
  catalog: CatalogService,
  permissions: PermissionsService,
  _auth: AuthService
) {
  // Get Resources
  actionsRegistry.register({
    name: 'get_kro_resources',
    title: 'Get KRO Resources',
    description: 'Get all resources for a KRO instance',
    schema: {
      input: z => z.object({
        backstageEntityName: z.string().describe('The name of the Backstage entity'),
        backstageEntityKind: z.string().describe('The kind of the Backstage entity. Defaults to component.').optional(),
        backstageEntityNamespace: z.string().describe('The namespace of the Backstage entity. Defaults to default.').optional(),
      }),
      output: z => z.object({
        resources: z.array(z.object({
          type: z.enum(['RGD', 'Instance', 'Resource']),
          name: z.string(),
          namespace: z.string().optional(),
          group: z.string(),
          kind: z.string(),
          status: z.object({
            synced: z.boolean(),
            ready: z.boolean(),
            conditions: z.array(z.object({}).passthrough()),
          }),
          createdAt: z.string(),
          resource: z.object({}).passthrough(),
          level: z.number(),
          parentId: z.string().optional(),
        })).transform(resources => resources as { [k: string]: unknown }[]),
        supportingResources: z.array(z.object({}).passthrough()).transform(resources => resources as { [k: string]: unknown }[]),
      }),
    },
    action: async ({ input, credentials }) => {
      try {
        const decisions = await permissions.authorize(
          [
            { permission: listInstancesPermission },
            { permission: listRGDsPermission },
            { permission: listResourcesPermission },
          ],
          { credentials },
        );
        const [canListInstances, canListRGDs, canListResources] = decisions.map(
          d => d.result === AuthorizeResult.ALLOW,
        );

        // At least one list permission is needed; the result is then filtered
        // to the parts covered by a granted permission.
        if (!canListInstances && !canListRGDs && !canListResources) {
          throw new InputError('Access denied. You do not have permission to list KRO resources.');
        }

        const { kroInfo } = await getEntityAndKroInfo(
          catalog,
          input.backstageEntityName,
          input.backstageEntityKind,
          input.backstageEntityNamespace,
          credentials
        );

        const result = await service.getResources(
          kroInfo.clusterName,
          kroInfo.namespace,
          kroInfo.rgdName,
          kroInfo.rgdId,
          kroInfo.instanceId,
          kroInfo.instanceName,
          kroInfo.crdName,
          credentials,
        );
        const filtered = filterResourcesByPermission(result, {
          instances: canListInstances,
          rgds: canListRGDs,
          resources: canListResources,
        });
        return {
          output: {
            resources: filtered.resources as unknown as { [k: string]: unknown }[],
            supportingResources: filtered.supportingResources as unknown as { [k: string]: unknown }[],
          },
        };
      } catch (error) {
        if (error instanceof InputError || error instanceof ConflictError) {
          throw error;
        }
        throw new InputError(`Failed to get KRO resources: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    attributes: {
      destructive: false,
      idempotent: true,
      readOnly: true,
    },
  });

  // Get Events
  actionsRegistry.register({
    name: 'get_kro_resource_events',
    title: 'Get KRO Resource Events',
    description: 'Get events for a Kubernetes resource managed by KRO',
    schema: {
      input: z => z.object({
        backstageEntityName: z.string().describe('The name of the Backstage entity'),
        backstageEntityKind: z.string().describe('The kind of the Backstage entity. Defaults to component.').optional(),
        backstageEntityNamespace: z.string().describe('The namespace of the Backstage entity. Defaults to default.').optional(),
        kubernetesNamespace: z.string().describe('The namespace of the Kubernetes resource'),
        kubernetesResourceName: z.string().describe('The name of the resource'),
        kubernetesResourceKind: z.string().describe('The kind of the resource'),
      }),
      output: z => z.object({
        events: z.array(z.object({
          metadata: z.object({
            name: z.string().optional(),
            namespace: z.string().optional(),
            creationTimestamp: z.string().optional(),
          }).optional(),
          involvedObject: z.object({
            kind: z.string().optional(),
            name: z.string().optional(),
            namespace: z.string().optional(),
          }).optional(),
          reason: z.string().optional(),
          message: z.string().optional(),
          type: z.string().optional(),
          firstTimestamp: z.string().optional(),
          lastTimestamp: z.string().optional(),
          count: z.number().optional(),
        })),
      }),
    },
    action: async ({ input, credentials }) => {
      try {
        const { kroInfo } = await getEntityAndKroInfo(
          catalog,
          input.backstageEntityName,
          input.backstageEntityKind,
          input.backstageEntityNamespace,
          credentials
        );

        // The resource is this entity's KRO instance when its name, namespace
        // and kind match the instance the catalog entity describes. The kind
        // check uses the plural in the instance CRD name (e.g. webapps.kro.run).
        const kind = input.kubernetesResourceKind;
        const crdPlural = kroInfo.crdName.split('.')[0].toLowerCase();
        const isInstance =
          input.kubernetesResourceName === kroInfo.instanceName &&
          input.kubernetesNamespace === kroInfo.namespace &&
          crdPlural.startsWith(kind.toLowerCase());
        const permission = eventsPermissionFor(kind, isInstance);

        const decision = await permissions.authorize(
          [{ permission }],
          { credentials }
        );

        if (decision[0].result !== AuthorizeResult.ALLOW) {
          throw new InputError('Access denied. You do not have permission to view events for this resource type.');
        }

        const events = await service.getEvents(
          kroInfo.clusterName,
          input.kubernetesNamespace,
          input.kubernetesResourceName,
          input.kubernetesResourceKind,
          credentials,
        );
        return {
          output: {
            events,
          },
        };
      } catch (error) {
        if (error instanceof InputError || error instanceof ConflictError) {
          throw error;
        }
        throw new InputError(`Failed to get KRO resource events: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    attributes: {
      destructive: false,
      idempotent: true,
      readOnly: true,
    },
  });

  // Get Resource Graph
  actionsRegistry.register({
    name: 'get_kro_resource_graph',
    title: 'Get KRO Resource Graph',
    description: 'Get the resource graph for a KRO instance',
    schema: {
      input: z => z.object({
        backstageEntityName: z.string().describe('The name of the Backstage entity'),
        backstageEntityKind: z.string().describe('The kind of the Backstage entity. Defaults to component.').optional(),
        backstageEntityNamespace: z.string().describe('The namespace of the Backstage entity. Defaults to default.').optional(),
      }),
      output: z => z.object({
        resources: z.array(z.object({}).passthrough()).transform(resources => resources as { [k: string]: unknown }[]),
      }),
    },
    action: async ({ input, credentials }) => {
      try {
        const decision = await permissions.authorize(
          [{ permission: showResourceGraph }],
          { credentials }
        );

        if (decision[0].result !== AuthorizeResult.ALLOW) {
          throw new InputError('Access denied. You do not have permission to view the KRO resource graph.');
        }

        const { kroInfo } = await getEntityAndKroInfo(
          catalog,
          input.backstageEntityName,
          input.backstageEntityKind,
          input.backstageEntityNamespace,
          credentials
        );

        const resources = await service.getResourceGraph(
          kroInfo.clusterName,
          kroInfo.namespace,
          kroInfo.rgdName,
          kroInfo.rgdId,
          kroInfo.instanceId,
          kroInfo.instanceName,
          credentials,
        );
        return {
          output: {
            resources: resources as unknown as { [k: string]: unknown }[],
          },
        };
      } catch (error) {
        if (error instanceof InputError || error instanceof ConflictError) {
          throw error;
        }
        throw new InputError(`Failed to get KRO resource graph: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    attributes: {
      destructive: false,
      idempotent: true,
      readOnly: true,
    },
  });
}
