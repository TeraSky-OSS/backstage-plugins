import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { Entity, parseEntityRef } from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { CacheService, LoggerService, SchedulerServiceTaskRunner, UrlReaderService } from '@backstage/backend-plugin-api';
import { DefaultKubernetesResourceFetcher, ApiDefinitionFetcher } from '../services';
import { KubernetesResourceFilter } from '../types';
import {
  createBuiltInResourceEligibilityChecker,
  getDisabledResourceType,
  KubernetesDataProvider,
  passesResourceFilters,
} from './KubernetesDataProvider';
import { Logger } from 'winston';
import { CRDDataProvider } from './CRDDataProvider';
import { XRDDataProvider } from './XRDDataProvider';
import { RGDDataProvider } from './RGDDataProvider';
import { ClusterFetchResult, ForbiddenClusterTracker, forbiddenGraceRuns } from './fetchResult';
import yaml from 'js-yaml';
import pluralize from 'pluralize';

export interface DeltaEvent {
  action: 'upsert' | 'delete';
  apiVersion: string;
  kind: string;
  name: string;
  namespace?: string;
  clusterName: string;
  /**
   * Optional list of Backstage entity names (e.g. "component:default/my-app")
   * to use for delete operations. When present on a delete event, these are used
   * directly instead of synthesizing a resource and translating it, avoiding
   * mismatches when annotation-based naming was used on the original resource.
   */
  entityNames?: string[];
}

interface BackstageLink {
  url: string;
  title: string;
  icon: string;
  [key: string]: string;
}

/**
 * Resolves owner reference from annotation value.
 * If the annotation contains a full entity ref (with kind like "group:" or "user:"),
 * it returns it as-is. Otherwise, it prefixes with the namespace.
 */
export function resolveOwnerRef(
  ownerAnnotation: string | undefined,
  namespacePrefix: string,
  defaultOwner: string,
): string {
  if (!ownerAnnotation) {
    return `${namespacePrefix}/${defaultOwner}`;
  }
  // If owner annotation contains a colon, it's a full entity ref (e.g., "group:default/team")
  if (ownerAnnotation.includes(':')) {
    return ownerAnnotation;
  }
  // Otherwise, prefix with namespace
  return `${namespacePrefix}/${ownerAnnotation}`;
}

/**
 * Splits annotation values that can be either comma-separated or newline-separated.
 * Trims whitespace from each entry and filters out empty entries.
 * A trailing newline at the end of the string is ignored.
 * An empty string returns an empty array.
 *
 * @param value - The annotation string to split, or undefined
 * @returns The split and trimmed array, or undefined if input is undefined
 */
export function splitAnnotationValues(value: string | undefined): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  return value
    .split(/[,\n]/)
    .map(s => s.trim())
    .filter(Boolean);
}

export class XRDTemplateEntityProvider implements EntityProvider {
  private connection?: EntityProviderConnection;

  constructor(
    private readonly taskRunner: SchedulerServiceTaskRunner,
    logger: LoggerService,
    private readonly config: Config,
    private readonly resourceFetcher: DefaultKubernetesResourceFetcher,
    private readonly cache?: CacheService,
  ) {
    this.logger = {
      silent: true,
      format: undefined,
      levels: { error: 0, warn: 1, info: 2, debug: 3 },
      level: 'warn',
      error: logger.error.bind(logger),
      warn: logger.warn.bind(logger),
      info: logger.info.bind(logger),
      debug: logger.debug.bind(logger),
      transports: [],
      exceptions: { handle() {} },
      rejections: { handle() {} },
      profilers: {},
      exitOnError: false,
      log: (level: string, msg: string) => {
        switch (level) {
          case 'error': logger.error(msg); break;
          case 'warn': logger.warn(msg); break;
          case 'info': logger.info(msg); break;
          case 'debug': logger.debug(msg); break;
          default: logger.info(msg);
        }
      },
    } as unknown as Logger;
  }

  private readonly logger: Logger;
  private readonly xrdRefsKey = 'k8s-ingestor:xrd-refs';
  /**
   * Refs upserted by cold runs whose full sync was deferred. Kept apart from
   * xrdRefsKey, which must stay missing until the full sync succeeds, so a
   * later complete run can still remove these entities if they disappear.
   */
  private readonly xrdColdAcceptedKey = 'k8s-ingestor:xrd-refs:cold-accepted';
  /** In-memory stand-ins for xrdRefsKey / xrdColdAcceptedKey when no cache is supplied. */
  private xrdRefsInMemory: string[] | undefined;
  private xrdColdAcceptedInMemory: string[] | undefined;
  private xrdForbiddenTracker?: ForbiddenClusterTracker;

  private async readXrdColdAccepted(): Promise<string[]> {
    if (!this.cache) return this.xrdColdAcceptedInMemory ?? [];
    return (await this.cache.get<string[]>(this.xrdColdAcceptedKey)) ?? [];
  }
  private async writeXrdColdAccepted(refs: Set<string>): Promise<void> {
    if (refs.size === 0) {
      await this.clearXrdColdAccepted();
    } else if (this.cache) {
      await this.cache.set(this.xrdColdAcceptedKey, [...refs]);
    } else {
      this.xrdColdAcceptedInMemory = [...refs];
    }
  }
  private async clearXrdColdAccepted(): Promise<void> {
    this.xrdColdAcceptedInMemory = undefined;
    await this.cache?.delete(this.xrdColdAcceptedKey);
  }

  private xrdToRef(entity: Entity): string {
    const ns = entity.metadata.namespace ?? 'default';
    return `${entity.kind.toLowerCase()}:${ns}/${entity.metadata.name}`;
  }

  private xrdBuildStub(ref: string): Entity {
    const parsed = parseEntityRef(ref, { defaultKind: 'Template', defaultNamespace: 'default' });
    return {
      apiVersion: 'backstage.io/v1alpha1',
      kind: parsed.kind,
      metadata: { name: parsed.name, namespace: parsed.namespace ?? 'default' },
    } as Entity;
  }

  /** The stored refs, or undefined when there is no record of a previous run. */
  private async readStoredXrdRefs(): Promise<string[] | undefined> {
    if (!this.cache) return this.xrdRefsInMemory;
    return this.cache.get<string[]>(this.xrdRefsKey);
  }
  private async readXrdRefs(): Promise<Set<string>> {
    return new Set((await this.readStoredXrdRefs()) ?? []);
  }
  private async writeXrdRefs(refs: Set<string>): Promise<void> {
    if (!this.cache) {
      this.xrdRefsInMemory = [...refs];
      return;
    }
    await this.cache.set(this.xrdRefsKey, [...refs]);
  }
  private async clearXrdRefs(): Promise<void> {
    this.xrdRefsInMemory = undefined;
    await this.cache?.delete(this.xrdRefsKey);
  }

  private validateEntityName(entity: Entity): boolean {
    if (entity.metadata.name.length > 63) {
      this.logger.warn(
        `The entity ${entity.metadata.name} of type ${entity.kind} cant be ingested as its auto generated name would be over 63 characters long. please consider chaning the naming conventions via the config of the plugin or shorten the names in the relevant sources of info to allow this resource to be ingested.`
      );
      return false;
    }
    return true;
  }

  private getAnnotationPrefix(): string {
    return this.config.getOptionalString('kubernetesIngestor.annotationPrefix') || 'terasky.backstage.io';
  }

  private getDefaultOwner(): string {
    return this.config.getOptionalString('kubernetesIngestor.defaultOwner') || 'kubernetes-auto-ingested';
  }

  /**
   * Normalizes a cluster name by stripping configured prefixes for use in entity naming/organization.
   * This ensures consistent naming regardless of whether SA or OIDC auth prefixes are used.
   * 
   * @param clusterName - The original cluster name (e.g., 'sa-cls-01' or 'oidc-cls-01')
   * @returns The normalized cluster name (e.g., 'cls-01')
   */
  private getNormalizedClusterName(clusterName: string): string {
    const mappingConfig = this.config.getOptionalConfig('kubernetesIngestor.clusterNameMapping');
    
    if (!mappingConfig) {
      return clusterName;
    }

    const mode = mappingConfig.getOptionalString('mode');

    if (mode === 'prefix-replacement') {
      const sourcePrefix = mappingConfig.getOptionalString('sourcePrefix');
      const targetPrefix = mappingConfig.getOptionalString('targetPrefix');

      // Strip source prefix if present
      if (sourcePrefix && clusterName.startsWith(sourcePrefix)) {
        return clusterName.substring(sourcePrefix.length);
      }
      
      // Strip target prefix if present
      if (targetPrefix && clusterName.startsWith(targetPrefix)) {
        return clusterName.substring(targetPrefix.length);
      }
    } else if (mode === 'explicit') {
      // For explicit mode, try to find a pattern by checking if multiple mappings
      // share the same base name after removing common prefixes
      const mappings = mappingConfig.getOptionalConfig('mappings');
      if (mappings) {
        // Check if this cluster is a key (source) in the mappings
        const mappedValue = mappings.getOptionalString(clusterName);
        if (mappedValue) {
          // This is a source cluster, try to detect common prefix with its target
          const commonPrefixLength = this.findCommonPrefixDifference(clusterName, mappedValue);
          if (commonPrefixLength > 0) {
            return clusterName.substring(commonPrefixLength);
          }
        }
        
        // Check if this cluster is a value (target) in the mappings
        const allKeys = mappings.keys();
        for (const key of allKeys) {
          const value = mappings.getOptionalString(key);
          if (value === clusterName) {
            // This is a target cluster, try to detect common prefix with its source
            const commonPrefixLength = this.findCommonPrefixDifference(key, clusterName);
            if (commonPrefixLength > 0) {
              return clusterName.substring(commonPrefixLength);
            }
          }
        }
      }
    }

    return clusterName;
  }

  /**
   * Helper to find where two strings diverge to detect prefix differences.
   */
  private findCommonPrefixDifference(str1: string, str2: string): number {
    // Find where the strings start to be the same (after different prefixes)
    // e.g., "sa-cls-01" and "oidc-cls-01" should return the position of "cls-01"
    for (let i = 0; i < Math.min(str1.length, str2.length); i++) {
      const remaining1 = str1.substring(i);
      const remaining2 = str2.substring(i);
      if (remaining1 === remaining2) {
        return i;
      }
    }
    return 0;
  }

  getProviderName(): string {
    return 'XRDTemplateEntityProvider';
  }

  async connect(connection: EntityProviderConnection): Promise<void> {
    this.connection = connection;
    await this.taskRunner.run({
      id: this.getProviderName(),
      fn: async () => {
        await this.run();
      },
    });
  }

  async run(): Promise<void> {
    if (!this.connection) {
      throw new Error('Connection not initialized');
    }
    try {
      const isCrossplaneEnabled = this.config.getOptionalBoolean('kubernetesIngestor.crossplane.enabled') ?? true;
      const wrap = (entities: Entity[]) => entities.map(entity => ({
        entity,
        locationKey: `provider:${this.getProviderName()}`,
      }));

      if (!isCrossplaneEnabled) {
        // Remove all previously tracked entities, including those upserted by
        // cold runs whose full sync was deferred.
        const prevRefs = new Set([
          ...(await this.readXrdRefs()),
          ...(await this.readXrdColdAccepted()),
        ]);
        if (prevRefs.size > 0) {
          const removed = [...prevRefs].map(r => this.xrdBuildStub(r));
          await this.connection.applyMutation({ type: 'delta', added: [], removed: wrap(removed) });
          await this.clearXrdRefs();
          await this.clearXrdColdAccepted();
        }
        return;
      }

      const templateDataProvider = new XRDDataProvider(this.resourceFetcher, this.config, this.logger);
      const crdDataProvider = new CRDDataProvider(this.resourceFetcher, this.config, this.logger);

      let allEntities: Entity[] = [];

      const crdResult = await crdDataProvider.fetchCRDObjectsWithStatus();
      const crdData = crdResult.objects;
      let fetchComplete = crdResult.complete;
      const forbiddenClusters = new Set(crdResult.forbiddenClusters);

      if (this.config.getOptionalBoolean('kubernetesIngestor.crossplane.xrds.enabled') !== false) {
        const xrdResult = await templateDataProvider.fetchXRDObjectsWithStatus();
        const xrdData = xrdResult.objects;
        fetchComplete = fetchComplete && xrdResult.complete;
        xrdResult.forbiddenClusters.forEach(c => forbiddenClusters.add(c));
        const xrdIngestOnlyAsAPI = this.config.getOptionalBoolean('kubernetesIngestor.crossplane.xrds.ingestOnlyAsAPI') ?? false;

        if (!xrdIngestOnlyAsAPI) {
          allEntities = allEntities.concat(xrdData.flatMap((xrd: any) => this.translateXRDVersionsToTemplates(xrd)));
        }
        allEntities = allEntities.concat(xrdData.flatMap((xrd: any) => this.translateXRDVersionsToAPI(xrd)));
      }

      const crdIngestOnlyAsAPI = this.config.getOptionalBoolean('kubernetesIngestor.genericCRDTemplates.ingestOnlyAsAPI') ?? false;
      if (!crdIngestOnlyAsAPI) {
        allEntities = allEntities.concat(crdData.flatMap(crd => this.translateCRDToTemplate(crd)));
      }
      allEntities = allEntities.concat(crdData.flatMap(crd => this.translateCRDVersionsToAPI(crd)));

      // A 403 counts as unread until it has lasted for the grace period.
      this.xrdForbiddenTracker ??= new ForbiddenClusterTracker(forbiddenGraceRuns(this.config));
      const forbidden = this.xrdForbiddenTracker.record(forbiddenClusters);
      if (forbidden.withinGrace.length > 0) fetchComplete = false;
      for (const cluster of forbidden.accepted) {
        this.logger.warn(
          `Cluster ${cluster} has answered 403 for XRD/CRD reads for several runs; treating it as having none. ` +
            'Grant read access to keep its templates and APIs.',
        );
      }

      const byRef = new Map<string, Entity>();
      for (const e of allEntities) byRef.set(this.xrdToRef(e), e);
      const entities = [...byRef.values()];
      const currentRefs = new Set(byRef.keys());

      // A missing refs key (not an empty set) means there is no record of a
      // previous run, e.g. after a restart with the in-memory cache. Apply a full
      // mutation so the catalog removes whatever this provider no longer
      // supplies. Skipped when a cluster could not be read, so a partial fetch
      // cannot wipe entities. A complete fetch may be empty: discovery failures
      // and an empty cluster list already count as incomplete, so an empty
      // complete fetch means every cluster really has nothing to offer.
      const storedRefs = await this.readStoredXrdRefs();
      const coldCache = storedRefs === undefined;
      if (coldCache && fetchComplete) {
        await this.connection.applyMutation({
          type: 'full',
          entities: wrap(entities),
        });
        await this.writeXrdRefs(currentRefs);
        await this.clearXrdColdAccepted();
        this.logger.info(
          `XRD full sync (no previous ref state): ${entities.length} entities`,
        );
        return;
      }

      // On a cold run the full sync was skipped: diff against what earlier
      // cold runs upserted instead, so those entities can still be removed.
      const prevRefs = new Set(
        coldCache
          ? await this.readXrdColdAccepted()
          : storedRefs ?? [],
      );
      // Re-emit every current entity, not only the new refs: the catalog's delta
      // upsert skips unchanged entities, and this is the only way changes to
      // already-ingested resources reach the catalog.
      const added = entities;
      const newCount = [...currentRefs].filter(r => !prevRefs.has(r)).length;
      // A partial fetch says nothing about the clusters it missed: remove
      // nothing, and keep their refs so a later complete fetch can.
      const removed = fetchComplete
        ? [...prevRefs]
            .filter(r => !currentRefs.has(r))
            .map(r => this.xrdBuildStub(r))
        : [];

      await this.connection.applyMutation({
        type: 'delta',
        added: wrap(added),
        removed: wrap(removed),
      });
      const nextRefs = fetchComplete
        ? currentRefs
        : new Set([...prevRefs, ...currentRefs]);
      if (coldCache) {
        // The full sync was skipped: leave the refs key missing so the next
        // run retries it instead of treating the cache as warm, and record
        // what this run upserted under its own key.
        await this.writeXrdColdAccepted(nextRefs);
        this.logger.info(
          'XRD full sync deferred (incomplete fetch); retrying on the next run',
        );
      } else {
        await this.writeXrdRefs(nextRefs);
      }

      this.logger.info(
        `XRD delta sync: upserted=${added.length} (new=${newCount}) / removed=${removed.length}`,
      );
    } catch (error) {
      this.logger.error(`Failed to run TemplateEntityProvider: ${error}`);
    }
  }

  private translateXRDVersionsToTemplates(xrd: any): Entity[] {
    if (!xrd?.metadata || !xrd?.spec) {
      this.logger.warn(`Skipping XRD ${xrd?.metadata?.name || 'unknown'} due to missing metadata or spec`);
      return [];
    }
    
    if (!Array.isArray(xrd.spec.versions) || xrd.spec.versions.length === 0) {
      this.logger.warn(`Skipping XRD ${xrd.metadata.name} due to missing or empty versions array`);
      return [];
    }
    // --- BEGIN VERSION/SCOPE LOGIC REFACTOR ---
    // Use presence of xrd.spec.scope to determine v2, otherwise v1
    const isV2 = !!xrd.spec?.scope;
    const crossplaneVersion = isV2 ? 'v2' : 'v1';
    const scope = xrd.spec?.scope || (isV2 ? 'LegacyCluster' : 'Cluster');
    const isLegacyCluster = isV2 && scope === 'LegacyCluster';
    const isCluster = scope === 'Cluster';
    const isNamespaced = scope === 'Namespaced';
    // --- END VERSION/SCOPE LOGIC REFACTOR ---
    const clusters = xrd.clusters || ["kubetopus"];
    const templates = xrd.spec.versions.map((version: any) => {
      // For v2 Cluster/Namespaced, do not generate claim-based templates
      if (isV2 && !isLegacyCluster && (isCluster || isNamespaced)) {
        // No claimNames, use spec.name as resource type
        const parameters = this.extractParameters(version, clusters, xrd);
        const prefix = this.getAnnotationPrefix();
        const steps = this.extractSteps(version, xrd);
        const clusterTags = clusters.map((cluster: any) => `cluster:${this.getNormalizedClusterName(cluster)}`);
        const tags = ['crossplane', ...clusterTags];
        const crossplaneAnnotations = {
          [`${prefix}/crossplane-version`]: crossplaneVersion,
          [`${prefix}/crossplane-scope`]: scope,
        };
        const description =
          xrd.metadata?.annotations?.[`${prefix}/template-description`] ||
          version.schema?.openAPIV3Schema?.description ||
          `A template to create a ${xrd.metadata.name} instance`;
        return {
          apiVersion: 'scaffolder.backstage.io/v1beta3',
          kind: 'Template',
          metadata: {
            name: `${xrd.metadata.name}-${version.name}`,
            title: `${xrd.spec.claimNames?.kind || xrd.spec.names?.kind}`,
            description,
            labels: {
              forEntity: "system",
              source: "crossplane",
            },
            tags: tags,
            annotations: {
              'backstage.io/managed-by-location': `cluster origin: ${xrd.clusterName}`,
              'backstage.io/managed-by-origin-location': `cluster origin: ${xrd.clusterName}`,
              ...crossplaneAnnotations,
            },
          },
          spec: {
            type: xrd.metadata.name,
            parameters,
            steps,
            output: {
              links: [
                {
                  title: 'Download YAML Manifest',
                  url: 'data:application/yaml;base64,${{ steps.generateManifest.output.manifestEncoded }}'
                },
                {
                  title: 'Open Pull Request',
                  if: '${{ parameters.pushToGit }}',
                  url: this.getPullRequestUrl()
                }
              ]
            },
          },
        };
      }
      // v1 or v2 LegacyCluster or claim-based
      const parameters = this.extractParameters(version, clusters, xrd);
      const prefix = this.getAnnotationPrefix();
      const steps = this.extractSteps(version, xrd);
      const clusterTags = clusters.map((cluster: any) => `cluster:${this.getNormalizedClusterName(cluster)}`);
      const tags = ['crossplane', ...clusterTags];
      const crossplaneAnnotations = {
        [`${prefix}/crossplane-version`]: crossplaneVersion,
        [`${prefix}/crossplane-scope`]: scope,
      };
      const description =
        xrd.metadata?.annotations?.[`${prefix}/template-description`] ||
        version.schema?.openAPIV3Schema?.description ||
        `A template to create a ${xrd.metadata.name} instance`;
      return {
        apiVersion: 'scaffolder.backstage.io/v1beta3',
        kind: 'Template',
        metadata: {
          name: `${xrd.metadata.name}-${version.name}`,
          title: `${xrd.spec.claimNames?.kind || xrd.spec.names?.kind}`,
          description,
          labels: {
            forEntity: "system",
            source: "crossplane",
          },
          tags: tags,
          annotations: {
            'backstage.io/managed-by-location': `cluster origin: ${xrd.clusterName}`,
            'backstage.io/managed-by-origin-location': `cluster origin: ${xrd.clusterName}`,
            [`${prefix}/crossplane-claim`]: 'true',
            ...crossplaneAnnotations,
          },
        },
        spec: {
          type: xrd.metadata.name,
          parameters,
          steps,
          output: {
            links: [
              {
                title: 'Download YAML Manifest',
                url: 'data:application/yaml;base64,${{ steps.generateManifest.output.manifestEncoded }}'
              },
              {
                title: 'Open Pull Request',
                if: '${{ parameters.pushToGit }}',
                url: this.getPullRequestUrl()
              }
            ]
          },
        },
      };
    });
    // Filter out invalid templates
    return templates.filter((template: Entity) => this.validateEntityName(template));
  }

  private extractApiAnnotations(annotations: Record<string, string>): Record<string, string> {
    const prefix = this.getAnnotationPrefix();
    const apiAnnotationsKey = `${prefix}/api-annotations`;

    if (!annotations[apiAnnotationsKey]) {
      return {};
    }

    return (splitAnnotationValues(annotations[apiAnnotationsKey]) || []).reduce((acc: Record<string, string>, pair) => {
      const separatorIndex = pair.indexOf('=');
      if (separatorIndex !== -1) {
        const key = pair.substring(0, separatorIndex).trim();
        const value = pair.substring(separatorIndex + 1).trim();
        if (key && value) {
          acc[key] = value;
        }
      }
      return acc;
    }, {});
  }

  private translateXRDVersionsToAPI(xrd: any): Entity[] {
    if (!xrd?.metadata || !xrd?.spec) {
      this.logger.warn(`Skipping XRD API generation for ${xrd?.metadata?.name || 'unknown'} due to missing metadata or spec`);
      return [];
    }
    
    if (!Array.isArray(xrd.spec.versions) || xrd.spec.versions.length === 0) {
      this.logger.warn(`Skipping XRD API generation for ${xrd.metadata.name} due to missing or empty versions array`);
      return [];
    }

    // --- BEGIN VERSION/SCOPE LOGIC REFACTOR ---
    // Use presence of xrd.spec.scope to determine v2, otherwise v1
    const isV2 = !!xrd.spec?.scope;
    const scope = xrd.spec?.scope || (isV2 ? 'LegacyCluster' : 'Cluster');
    const isLegacyCluster = isV2 && scope === 'LegacyCluster';
    // --- END VERSION/SCOPE LOGIC REFACTOR ---

    // Extract custom annotations for API entities from XRD annotations
    const xrdAnnotations = xrd.metadata.annotations || {};
    const apiAnnotations = this.extractApiAnnotations(xrdAnnotations);

    // Prefer spec.names.plural/kind if available, fallback to metadata.name
    const resourcePlural = (!isV2 || isLegacyCluster)
      ? xrd.spec.claimNames?.plural
      : (xrd.spec.names?.plural || xrd.metadata.name);
    const resourceKind = (!isV2 || isLegacyCluster)
      ? xrd.spec.claimNames?.kind
      : (xrd.spec.names?.kind || xrd.metadata.name);

    const apis = xrd.spec.versions.map((version: any = {}) => {
      // Use the generated CRD's schema if present, otherwise fallback to XRD schema
      let crdSchemaProps = undefined;
      if (xrd.generatedCRD) {
        const crdVersion = xrd.generatedCRD.spec.versions.find((v: any) => v.name === version.name) ||
                           xrd.generatedCRD.spec.versions.find((v: any) => v.storage) ||
                           xrd.generatedCRD.spec.versions[0];
        crdSchemaProps = crdVersion?.schema?.openAPIV3Schema?.properties;
      }
      const schemaProps = crdSchemaProps || version.schema.openAPIV3Schema.properties;

      const xrdOpenAPIDoc: any = {};
      xrdOpenAPIDoc.openapi = "3.0.0";
      xrdOpenAPIDoc.info = {
        title: `${resourcePlural}.${xrd.spec.group}`,
        version: version.name,
      };
      xrdOpenAPIDoc.servers = xrd.clusterDetails.map((cluster: any) => ({
        url: cluster.url,
        description: cluster.name,
      }));
      xrdOpenAPIDoc.tags = [
        {
          name: "Cluster Scoped Operations",
          description: "Operations on the cluster level"
        },
        {
          name: "Namespace Scoped Operations",
          description: "Operations on the namespace level"
        },
        {
          name: "Specific Object Scoped Operations",
          description: "Operations on a specific resource"
        }
      ];
      // TODO(vrabbi) Add Paths To API for XRD
      xrdOpenAPIDoc.paths = {
        [`/apis/${xrd.spec.group}/${version.name}/${resourcePlural}`]: {
          get: {
            tags: ["Cluster Scoped Operations"],
            summary: `List all ${resourcePlural} in all namespaces`,
            operationId: `list${resourcePlural}AllNamespaces`,
            responses: {
              "200": {
                description: `List of ${resourcePlural} in all namespaces`,
                content: {
                  "application/json": {
                    schema: {
                      type: "array",
                      items: {
                        $ref: `#/components/schemas/Resource`
                      }
                    }
                  }
                }
              }
            }
          }
        },
        [`/apis/${xrd.spec.group}/${version.name}/namespaces/{namespace}/${resourcePlural}`]: {
          get: {
            tags: ["Namespace Scoped Operations"],
            summary: `List all ${resourcePlural} in a namespace`,
            operationId: `list${resourcePlural}`,
            parameters: [
              {
                name: "namespace",
                in: "path",
                required: true,
                schema: {
                  type: "string"
                }
              }
            ],
            responses: {
              "200": {
                description: `List of ${resourcePlural}`,
                content: {
                  "application/json": {
                    schema: {
                      type: "array",
                      items: {
                        $ref: `#/components/schemas/Resource`
                      }
                    }
                  }
                }
              }
            }
          },
          post: {
            tags: ["Namespace Scoped Operations"],
            summary: "Create a resource",
            operationId: "createResource",
            parameters: [
              { name: "namespace", in: "path", required: true, schema: { type: "string" } },
            ],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    $ref: `#/components/schemas/Resource`
                  }
                },
              },
            },
            responses: {
              "201": { description: "Resource created" },
            },
          },
        },
        [`/apis/${xrd.spec.group}/${version.name}/namespaces/{namespace}/${resourcePlural}/{name}`]: {
          get: {
            tags: ["Specific Object Scoped Operations"],
            summary: `Get a ${resourceKind}`,
            operationId: `get${resourceKind}`,
            parameters: [
              { name: "namespace", in: "path", required: true, schema: { type: "string" } },
              { name: "name", in: "path", required: true, schema: { type: "string" } },
            ],
            responses: {
              "200": {
                description: "Resource details",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      $ref: `#/components/schemas/Resource`
                    },
                  },
                },
              },
            },
          },
          put: {
            tags: ["Specific Object Scoped Operations"],
            summary: "Update a resource",
            operationId: "updateResource",
            parameters: [
              { name: "namespace", in: "path", required: true, schema: { type: "string" } },
              { name: "name", in: "path", required: true, schema: { type: "string" } },
            ],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    $ref: `#/components/schemas/Resource`
                  },
                },
              },
            },
            responses: {
              "200": { description: "Resource updated" },
            },
          },
          delete: {
            tags: ["Specific Object Scoped Operations"],
            summary: "Delete a resource",
            operationId: "deleteResource",
            parameters: [
              { name: "namespace", in: "path", required: true, schema: { type: "string" } },
              { name: "name", in: "path", required: true, schema: { type: "string" } },
            ],
            responses: {
              "200": { description: "Resource deleted" },
            },
          },
        },
      };
      xrdOpenAPIDoc.components = {
        schemas: {
          Resource: {
            type: "object",
            properties: schemaProps
          }
        },
        securitySchemes: {
          bearerHttpAuthentication: {
            description: "Bearer token using a JWT",
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT"
          }
        }
      };
      xrdOpenAPIDoc.security = [
        {
          bearerHttpAuthentication: []
        }
      ];

      // Check if we should ingest as CRD type or OpenAPI type
      const ingestAsCRD = this.config.getOptionalBoolean('kubernetesIngestor.ingestAPIsAsCRDs') ?? true;
      
      if (ingestAsCRD && xrd.generatedCRD) {
        // Use CRD type with the actual CRD YAML as definition
        // Ensure apiVersion and kind are set
        const crdWithMetadata = {
          apiVersion: xrd.generatedCRD.apiVersion || 'apiextensions.k8s.io/v1',
          kind: xrd.generatedCRD.kind || 'CustomResourceDefinition',
          ...xrd.generatedCRD
        };
        
        return {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'API',
          metadata: {
            name: `${resourceKind?.toLowerCase()}-${xrd.spec.group}--${version.name}`,
            title: `${resourceKind?.toLowerCase()}-${xrd.spec.group}--${version.name}`,
            tags: ['crossplane'],
            annotations: {
              'backstage.io/managed-by-location': `cluster origin: ${xrd.clusterName}`,
              'backstage.io/managed-by-origin-location': `cluster origin: ${xrd.clusterName}`,
              ...apiAnnotations,
            },
          },
          spec: {
            type: "crd",
            lifecycle: "production",
            owner: this.getDefaultOwner(),
            system: "kubernetes-auto-ingested",
            definition: yaml.dump(crdWithMetadata),
          },
        };
      } 
        // Use OpenAPI type with generated OpenAPI definition
        return {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'API',
          metadata: {
            name: `${resourceKind?.toLowerCase()}-${xrd.spec.group}--${version.name}`,
            title: `${resourceKind?.toLowerCase()}-${xrd.spec.group}--${version.name}`,
            tags: ['crossplane'],
            annotations: {
              'backstage.io/managed-by-location': `cluster origin: ${xrd.clusterName}`,
              'backstage.io/managed-by-origin-location': `cluster origin: ${xrd.clusterName}`,
              ...apiAnnotations,
            },
          },
          spec: {
            type: "openapi",
            lifecycle: "production",
            owner: this.getDefaultOwner(),
            system: "kubernetes-auto-ingested",
            definition: yaml.dump(xrdOpenAPIDoc),
          },
        };
      
    });

    // Filter out invalid APIs
    return apis.filter((api: Entity) => this.validateEntityName(api));
  }

  private extractParameters(version: any, clusters: string[], xrd: any): any[] {
    // Normalize cluster names for template display
    const normalizedClusters = clusters.map(cluster => this.getNormalizedClusterName(cluster));

    const applyUiExtensions = (schema: Record<string, any>): Record<string, any> => {
      const processedSchema = { ...schema };

      if (typeof schema['x-ui-field'] === 'string') {
        processedSchema['ui:field'] = schema['x-ui-field'];
      }
      if (schema['x-ui-options'] && typeof schema['x-ui-options'] === 'object') {
        processedSchema['ui:options'] = schema['x-ui-options'];
      }

      delete processedSchema['x-ui-field'];
      delete processedSchema['x-ui-options'];
      return processedSchema;
    };
    
    // --- BEGIN VERSION/SCOPE LOGIC REFACTOR ---
    // Use presence of xrd.spec.scope to determine v2, otherwise v1
    const isV2 = !!xrd.spec?.scope;
    const scope = xrd.spec?.scope || (isV2 ? 'LegacyCluster' : 'Cluster');
    const isLegacyCluster = isV2 && scope === 'LegacyCluster';
    const isCluster = scope === 'Cluster';
    const isNamespaced = scope === 'Namespaced';
    // --- END VERSION/SCOPE LOGIC REFACTOR ---
    // Main parameter group
    const mainParameterGroup: any = {
      title: 'Resource Metadata',
      required: ['xrName', 'owner'],
      properties: {
        xrName: {
          title: 'Name',
          description: 'The name of the resource',
          pattern: "^[a-z0-9]([-a-z0-9]*[a-z0-9])?$",
          maxLength: 63,
          type: 'string',
        }
      },
      type: 'object',
    };
    if ((isV2 && isNamespaced) || (!isV2) || isLegacyCluster) {
      mainParameterGroup.required.push('xrNamespace');
      mainParameterGroup.properties.xrNamespace = {
        title: 'Namespace',
        description: 'The namespace in which to create the resource',
        pattern: "^[a-z0-9]([-a-z0-9]*[a-z0-9])?$",
        maxLength: 63,
        type: 'string',
      };
    }
    const xrdOwnerSchema = version.schema?.openAPIV3Schema?.properties?.spec?.properties?.owner;
    const ownerUiSchema = xrdOwnerSchema ? applyUiExtensions(xrdOwnerSchema) : {};
    mainParameterGroup.properties.owner = {
      title: 'Owner',
      description: 'The owner of the resource',
      type: 'string',
      'ui:field': ownerUiSchema['ui:field'] ?? 'OwnerPicker',
      'ui:options': ownerUiSchema['ui:options'] ?? {
        'catalogFilter': {
          'kind': 'Group',
        },
      },
    };
    // Additional parameters
    const convertDefaultValuesToPlaceholders = this.config.getOptionalBoolean('kubernetesIngestor.crossplane.xrds.convertDefaultValuesToPlaceholders');
    const processProperties = (properties: Record<string, any>): { properties: Record<string, any>; dependencies: Record<string, any> } => {
      const processedProperties: Record<string, any> = {};
      const generatedDependencies: Record<string, any> = {};

      for (const [key, value] of Object.entries(properties)) {
        const typedValue = applyUiExtensions(value as Record<string, any>);

        if (typedValue['x-ui-hidden'] === true) {
          continue;
        }

        // Handle fields with x-kubernetes-preserve-unknown-fields: true
        if (typedValue['x-kubernetes-preserve-unknown-fields'] === true && !typedValue.type) {
          processedProperties[key] = {
            ...typedValue,
            type: 'string',
            'ui:widget': 'textarea',
            'ui:options': {
              rows: 10,
            },
          };
        } else if (typedValue.type === 'object' && typedValue.properties) {
          const { properties: subProps, dependencies: subDeps } = processProperties(typedValue.properties);
          // Trim required to only reference keys that survived processProperties (x-ui-hidden removes fields).
          const trimmedRequired = (typedValue.required || []).filter((k: string) => k in subProps);
          processedProperties[key] = {
            ...typedValue,
            properties: subProps,
            dependencies: {
              ...typedValue.dependencies,
              ...subDeps,
            },
          };
          if (trimmedRequired.length > 0) {
            processedProperties[key].required = trimmedRequired;
          } else {
            delete processedProperties[key].required;
          }
          // Use the normalized (post-processProperties) schema for the enabled dependency so that
          // fields removed or moved by processProperties do not resurface in the then-branch.
          if (subProps.enabled && subProps.enabled.type === 'boolean') {
            const siblingKeys = Object.keys(processedProperties[key].properties).filter(k => k !== 'enabled');
            processedProperties[key].dependencies = {
              ...processedProperties[key].dependencies,
              enabled: {
                if: {
                  properties: {
                    enabled: { const: true },
                  },
                },
                then: {
                  properties: siblingKeys.reduce((acc, k) => ({ ...acc, [k]: processedProperties[key].properties[k] }), {}),
                },
              },
            };
            siblingKeys.forEach(k => delete processedProperties[key].properties[k]);
          }
        } else if (typedValue.type === 'array' && typedValue.items) {
          // Recursively normalize array item schemas so that x-ui-hidden, x-ui-advanced,
          // convertDefaultValuesToPlaceholders, and the enabled dependency logic all apply to
          // object (and nested-array-of-object) items the same way they do for plain objects.
          const processItemSchema = (itemSchema: Record<string, any>): Record<string, any> => {
            const typedItemSchema = applyUiExtensions(itemSchema);
            if (typedItemSchema.type === 'object' && typedItemSchema.properties) {
              const { properties: subProps, dependencies: subDeps } = processProperties(typedItemSchema.properties);
              const trimmedRequired = (typedItemSchema.required || []).filter((k: string) => k in subProps);
              const processed: Record<string, any> = {
                ...typedItemSchema,
                properties: subProps,
                dependencies: { ...typedItemSchema.dependencies, ...subDeps },
              };
              if (trimmedRequired.length > 0) {
                processed.required = trimmedRequired;
              } else {
                delete processed.required;
              }
              if (convertDefaultValuesToPlaceholders && processed.default !== undefined && processed.type !== 'boolean') {
                processed['ui:placeholder'] = String(processed.default);
                delete processed.default;
              }
              if (subProps.enabled && subProps.enabled.type === 'boolean') {
                const siblingKeys = Object.keys(processed.properties).filter((k: string) => k !== 'enabled');
                processed.dependencies = {
                  ...processed.dependencies,
                  enabled: {
                    if: { properties: { enabled: { const: true } } },
                    then: {
                      properties: siblingKeys.reduce(
                        (acc: Record<string, any>, k: string) => ({ ...acc, [k]: processed.properties[k] }),
                        {},
                      ),
                    },
                  },
                };
                siblingKeys.forEach((k: string) => delete processed.properties[k]);
              }
              return processed;
            }
            if (typedItemSchema.type === 'array' && typedItemSchema.items) {
              return { ...typedItemSchema, items: processItemSchema(typedItemSchema.items) };
            }
            return typedItemSchema;
          };
          processedProperties[key] = { ...typedValue, items: processItemSchema(typedValue.items) };
        } else {
          if (convertDefaultValuesToPlaceholders && typedValue.default !== undefined && typedValue.type !== 'boolean') {
            processedProperties[key] = { ...typedValue, 'ui:placeholder': typedValue.default };
            delete processedProperties[key].default;
          } else {
            processedProperties[key] = typedValue;
          }
        }
      }

      // Group x-ui-advanced fields under a togglable "Show Advanced Settings" section.
      // RJSF auto-populates defaults for all fields with `default`; moving advanced fields
      // into a conditional dependency with defaults stripped prevents them from appearing
      // in every generated manifest when the user never touched those fields.
      const finalProperties: Record<string, any> = {};
      const advancedProperties: Record<string, any> = {};

      for (const [key, value] of Object.entries(processedProperties)) {
        if (value['x-ui-advanced'] === true) {
          const advancedValue = { ...value };
          delete advancedValue['x-ui-advanced'];

          if (advancedValue.type === 'object' && advancedValue.properties) {
            const removeDefaults = (props: Record<string, any>) => {
              Object.values(props).forEach((p: any) => {
                if (p.default !== undefined) {
                  if (p.type !== 'boolean') p['ui:placeholder'] = String(p.default);
                  delete p.default;
                }
                if (p.type === 'object' && p.properties) removeDefaults(p.properties);
              });
            };
            removeDefaults(advancedValue.properties);
          } else if (advancedValue.default !== undefined) {
            if (advancedValue.type !== 'boolean') {
              advancedValue['ui:placeholder'] = String(advancedValue.default);
            }
            delete advancedValue.default;
          }

          advancedProperties[key] = advancedValue;
        } else {
          finalProperties[key] = value;
        }
      }

      if (Object.keys(advancedProperties).length > 0) {
        // Sort advanced fields by x-ui-order so the dependency section respects
        // the same ordering intent as the main form fields.
        const advWithOrder = Object.entries(advancedProperties)
          .filter(([, v]) => typeof v['x-ui-order'] === 'number')
          .sort((a, b) => (a[1]['x-ui-order'] as number) - (b[1]['x-ui-order'] as number));
        const advWithoutOrder = Object.entries(advancedProperties)
          .filter(([, v]) => typeof v['x-ui-order'] !== 'number');
        const sortedAdvancedProperties = Object.fromEntries([...advWithOrder, ...advWithoutOrder]);

        finalProperties.showAdvancedSettings = {
          title: 'Show Advanced Settings',
          type: 'boolean',
          default: false,
        };
        generatedDependencies.showAdvancedSettings = {
          if: {
            properties: {
              showAdvancedSettings: { const: true },
            },
          },
          then: {
            properties: sortedAdvancedProperties,
          },
        };
      }

      return { properties: finalProperties, dependencies: generatedDependencies };
    };

    const { properties: rawSpec, dependencies: specDependencies } = version.schema?.openAPIV3Schema?.properties?.spec
      ? processProperties(version.schema.openAPIV3Schema.properties.spec.properties)
      : { properties: {}, dependencies: {} };

    // Sort spec fields by x-ui-order annotation when present.
    // Fields with x-ui-order are placed first (ascending), fields without it
    // are appended at the end sorted alphabetically.
    const sortSpecByXUiOrder = (spec: Record<string, any>): Record<string, any> => {
      const withOrder = Object.entries(spec).filter(([, v]) => typeof v['x-ui-order'] === 'number');
      const withoutOrder = Object.entries(spec).filter(([, v]) => typeof v['x-ui-order'] !== 'number');
      withOrder.sort((a, b) => (a[1]['x-ui-order'] as number) - (b[1]['x-ui-order'] as number));
      withoutOrder.sort((a, b) => a[0].localeCompare(b[0]));
      return Object.fromEntries([...withOrder, ...withoutOrder]);
    };

    const hasXUiOrder = Object.values(rawSpec).some(v => typeof v['x-ui-order'] === 'number');
    const processedSpec = hasXUiOrder ? sortSpecByXUiOrder(rawSpec) : rawSpec;

    // Recursively inject ui:order into object/array schemas whose immediate
    // child properties carry x-ui-order annotations.
    const applyNestedUiOrder = (schema: Record<string, any>): void => {
      if (schema.type === 'object' && schema.properties) {
        const ordered = Object.entries(schema.properties)
          .filter(([, v]) => typeof (v as any)['x-ui-order'] === 'number')
          .sort((a, b) => (a[1] as any)['x-ui-order'] - (b[1] as any)['x-ui-order']);
        if (ordered.length > 0) {
          schema['ui:order'] = [...ordered.map(([key]) => key), '*'];
        }
        Object.values(schema.properties).forEach(child =>
          applyNestedUiOrder(child as Record<string, any>),
        );
      } else if (schema.type === 'array' && schema.items) {
        applyNestedUiOrder(schema.items as Record<string, any>);
      }
    };
    Object.values(processedSpec).forEach(field =>
      applyNestedUiOrder(field as Record<string, any>),
    );

    const additionalParameters = {
      title: 'Resource Spec',
      properties: processedSpec,
      dependencies: specDependencies,
      type: 'object',
    };
    // Crossplane settings
    let crossplaneParameters: any = null;
    if ((isV2 && (isCluster || isNamespaced)) && !isLegacyCluster) {
      // v2 Cluster/Namespaced: move crossplane settings under spec.crossplane, remove writeConnectionSecretToRef
      crossplaneParameters = {
        title: 'Crossplane Settings',
        properties: {
          crossplane: {
            title: 'Crossplane Configuration',
            type: 'object',
            properties: {
              compositionUpdatePolicy: {
                title: 'Composition Update Policy',
                enum: ['Automatic', 'Manual'],
                type: 'string',
              },
              compositionSelectionStrategy: {
                title: 'Composition Selection Strategy',
                description: 'How the composition should be selected.',
                enum: [
                  'runtime',
                  ...(xrd.compositions && xrd.compositions.length > 0 ? ['direct-reference'] : []),
                  'label-selector',
                ],
                default: 'runtime',
                type: 'string',
              },
            },
            dependencies: {
              compositionSelectionStrategy: {
                oneOf: [
                  {
                    properties: {
                      compositionSelectionStrategy: { enum: ['runtime'] },
                    },
                  },
                  ...(xrd.compositions && xrd.compositions.length > 0
                    ? [
                        {
                          properties: {
                            compositionSelectionStrategy: { enum: ['direct-reference'] },
                            compositionRef: {
                              title: 'Composition Reference',
                              properties: {
                                name: {
                                  type: 'string',
                                  title: 'Select A Composition By Name',
                                  enum: xrd.compositions,
                                  ...(xrd.spec?.defaultCompositionRef?.name && {
                                    default: xrd.spec.defaultCompositionRef.name,
                                  }),
                                },
                              },
                              required: ['name'],
                              type: 'object',
                            },
                          },
                        },
                      ]
                    : []),
                  {
                    properties: {
                      compositionSelectionStrategy: { enum: ['label-selector'] },
                      compositionSelector: {
                        title: 'Composition Selector',
                        properties: {
                          matchLabels: {
                            title: 'Match Labels',
                            additionalProperties: { type: 'string' },
                            type: 'object',
                          },
                        },
                        required: ['matchLabels'],
                        type: 'object',
                      },
                    },
                  },
                ],
              },
            },
          },
        },
        type: 'object',
      };
    } else {
      // v1 or v2 LegacyCluster: keep current structure
      crossplaneParameters = {
        title: 'Crossplane Settings',
        properties: {
          writeConnectionSecretToRef: {
            title: 'Crossplane Configuration Details',
            properties: {
              name: {
                title: 'Connection Secret Name',
                type: 'string',
              },
            },
            type: 'object',
          },
          compositeDeletePolicy: {
            title: 'Composite Delete Policy',
            default: 'Background',
            enum: ['Background', 'Foreground'],
            type: 'string',
          },
          compositionUpdatePolicy: {
            title: 'Composition Update Policy',
            enum: ['Automatic', 'Manual'],
            type: 'string',
          },
          compositionSelectionStrategy: {
            title: 'Composition Selection Strategy',
            description: 'How the composition should be selected.',
            enum: [
              'runtime',
              ...(xrd.compositions && xrd.compositions.length > 0 ? ['direct-reference'] : []),
              'label-selector',
            ],
            default: 'runtime',
            type: 'string',
          },
        },
        dependencies: {
          compositionSelectionStrategy: {
            oneOf: [
              {
                properties: {
                  compositionSelectionStrategy: { enum: ['runtime'] },
                },
              },
              ...(xrd.compositions && xrd.compositions.length > 0
                ? [
                    {
                      properties: {
                        compositionSelectionStrategy: { enum: ['direct-reference'] },
                        compositionRef: {
                          title: 'Composition Reference',
                          properties: {
                            name: {
                              type: 'string',
                              title: 'Select A Composition By Name',
                              enum: xrd.compositions,
                              ...(xrd.spec?.defaultCompositionRef?.name && {
                                default: xrd.spec.defaultCompositionRef.name,
                              }),
                            },
                          },
                          required: ['name'],
                          type: 'object',
                        },
                      },
                    },
                  ]
                : []),
              {
                properties: {
                  compositionSelectionStrategy: { enum: ['label-selector'] },
                  compositionSelector: {
                    title: 'Composition Selector',
                    properties: {
                      matchLabels: {
                        title: 'Match Labels',
                        additionalProperties: { type: 'string' },
                        type: 'object',
                      },
                    },
                    required: ['matchLabels'],
                    type: 'object',
                  },
                },
              },
            ],
          },
        },
        type: 'object',
      };
    }
    // When target-path annotation is set, path is fully controlled by the annotation →
    // hide manifestLayout and clusters from the form entirely.
    const annotPrefix = this.getAnnotationPrefix();
    const rawTargetPath = xrd.metadata?.annotations?.[`${annotPrefix}/target-path`]?.trim() ?? '';
    const hasTargetPath = XRDTemplateEntityProvider.isValidPathTemplate(rawTargetPath);

    // Publish parameters
    let allowedHosts: string[] = [];
    const publishPhaseTarget = this.config.getOptionalString('kubernetesIngestor.crossplane.xrds.publishPhase.target')?.toLowerCase();
    const allowedTargets = this.config.getOptionalStringArray('kubernetesIngestor.crossplane.xrds.publishPhase.allowedTargets');
    if (allowedTargets) {
      allowedHosts = allowedTargets;
    } else {
      switch (publishPhaseTarget) {
        case 'github':
          allowedHosts = ['github.com'];
          break;
        case 'gitlab':
          allowedHosts = ['gitlab.com'];
          break;
        case 'bitbucket':
          allowedHosts = ['only-bitbucket-server-is-allowed'];
          break;
        case 'bitbucketcloud':
          allowedHosts = ['bitbucket.org'];
          break;
        case 'azure':
        case 'azuredevops':
          allowedHosts = ['dev.azure.com'];
          break;
        default:
          allowedHosts = [];
      }
    }
    const requestUserCredentials = this.config.getOptionalBoolean('kubernetesIngestor.crossplane.xrds.publishPhase.requestUserCredentialsForRepoUrl') ?? false;
    const defaultRepoUrl = this.config.getOptionalString('kubernetesIngestor.crossplane.xrds.publishPhase.git.repoUrl');
    const repoUrlUiOptions: any = {
      allowedHosts: allowedHosts,
    };
    if (requestUserCredentials) {
      repoUrlUiOptions.requestUserCredentials = {
        secretsKey: 'USER_OAUTH_TOKEN',
      };
    }
    // clusters selector shown only when target-path annotation is absent
    const clusterScopedBranch = hasTargetPath
      ? { properties: { manifestLayout: { enum: ['cluster-scoped'] } } }
      : {
          properties: {
            manifestLayout: { enum: ['cluster-scoped'] },
            clusters: {
              title: 'Target Clusters',
              description: 'The target clusters to apply the resource to',
              type: 'array',
              minItems: 1,
              items: { enum: normalizedClusters, type: 'string' },
              uniqueItems: true,
              'ui:widget': 'checkboxes',
            },
          },
          required: ['clusters'],
        };

    const manifestLayoutDependencies = {
      manifestLayout: {
        oneOf: [
          clusterScopedBranch,
          {
            properties: {
              manifestLayout: { enum: ['custom'] },
              basePath: {
                type: 'string',
                description: 'Base path in GitOps repository to push the manifest to',
              },
            },
            required: ['basePath'],
          },
          {
            properties: {
              manifestLayout: { enum: ['namespace-scoped'] },
            },
          },
        ],
      },
    };

    const publishParameters = this.config.getOptionalBoolean('kubernetesIngestor.crossplane.xrds.publishPhase.allowRepoSelection')
      ? {
        title: 'Creation Settings',
        properties: {
          pushToGit: {
            title: 'Push Manifest to GitOps Repository',
            type: 'boolean',
            default: true,
          },
          branchPrefix: {
            type: 'string',
            description: 'Prefix for the PR branch name (e.g. "feature/"). Include the trailing slash.',
            default: XRDTemplateEntityProvider.normalizeBranchPrefix(
              this.config.getOptionalString('kubernetesIngestor.crossplane.xrds.publishPhase.git.branchPrefix') ?? '',
            ),
          },
        },
        dependencies: {
          pushToGit: {
            oneOf: [
              {
                properties: {
                  pushToGit: { enum: [false] },
                },
              },
              {
                properties: {
                  pushToGit: { enum: [true] },
                  repoUrl: {
                    content: { type: 'string' },
                    description: 'Name of repository',
                    'ui:field': 'RepoUrlPicker',
                    'ui:options': repoUrlUiOptions,
                  },
                  targetBranch: {
                    type: 'string',
                    description: 'Target Branch for the PR',
                    default: 'main',
                  },
                  ...(!hasTargetPath && {
                    manifestLayout: {
                      type: 'string',
                      description: 'Layout of the manifest',
                      default: 'cluster-scoped',
                      'ui:help':
                        'Choose how the manifest should be generated in the repo.\n* Cluster-scoped - a manifest is created for each selected cluster under the root directory of the clusters name\n* namespace-scoped - a manifest is created for the resource under the root directory with the namespace name\n* custom - a manifest is created under the specified base path',
                      enum: ['cluster-scoped', 'namespace-scoped', 'custom'],
                    },
                  }),
                },
                ...(!hasTargetPath && { dependencies: manifestLayoutDependencies }),
              },
            ],
          },
        },
      }
      : {
        title: 'Creation Settings',
        properties: {
          pushToGit: {
            title: 'Push Manifest to GitOps Repository',
            type: 'boolean',
            default: true,
          },
        },
        dependencies: {
          pushToGit: {
            oneOf: [
              {
                properties: {
                  pushToGit: { enum: [false] },
                },
              },
              {
                properties: {
                  pushToGit: { enum: [true] },
                  ...(requestUserCredentials
                    ? {
                        repoUrl: {
                          content: { type: 'string' },
                          description: 'Name of repository',
                          'ui:field': 'RepoUrlPicker',
                          'ui:options': repoUrlUiOptions,
                          ...(defaultRepoUrl && { default: defaultRepoUrl }),
                        },
                      }
                    : {}),
                  ...(!hasTargetPath && {
                    manifestLayout: {
                      type: 'string',
                      description: 'Layout of the manifest',
                      default: 'cluster-scoped',
                      'ui:help':
                        'Choose how the manifest should be generated in the repo.\n* Cluster-scoped - a manifest is created for each selected cluster under the root directory of the clusters name\n* namespace-scoped - a manifest is created for the resource under the root directory with the namespace name\n* custom - a manifest is created under the specified base path',
                      enum: ['cluster-scoped', 'namespace-scoped', 'custom'],
                    },
                  }),
                },
                ...(!hasTargetPath && { dependencies: manifestLayoutDependencies }),
              },
            ],
          },
        },
      };
    // Compose parameter groups
    const paramGroups = [mainParameterGroup, additionalParameters];
    if (crossplaneParameters) paramGroups.push(crossplaneParameters);
    paramGroups.push(publishParameters);
    return paramGroups;
  }

  private extractSteps(version: any, xrd: any): any[] {
    // --- BEGIN VERSION/SCOPE LOGIC REFACTOR ---
    // Use presence of xrd.spec.scope to determine v2, otherwise v1
    const isV2 = !!xrd.spec?.scope;
    const scope = xrd.spec?.scope || (isV2 ? 'LegacyCluster' : 'LegacyCluster');
    const isLegacyCluster = isV2 && scope === 'LegacyCluster';
    const isCluster = scope === 'Cluster';
    const isNamespaced = scope === 'Namespaced';
    // --- END VERSION/SCOPE LOGIC REFACTOR ---

    // Compute specFieldOrder from x-ui-order annotations in the XRD spec properties.
    // All visible fields (regular and x-ui-advanced) are sorted together by x-ui-order,
    // matching the logical ordering intent in the XRD schema.
    const rawSpecProps: Record<string, any> = version.schema?.openAPIV3Schema?.properties?.spec?.properties || {};
    const visibleSpecFields = Object.entries(rawSpecProps).filter(([, v]) => (v as any)['x-ui-hidden'] !== true);
    const specFieldsWithOrder = visibleSpecFields
      .filter(([, v]) => typeof (v as any)['x-ui-order'] === 'number')
      .sort((a, b) => (a[1] as any)['x-ui-order'] - (b[1] as any)['x-ui-order'])
      .map(([k]) => k);
    const specFieldsWithoutOrder = visibleSpecFields
      .filter(([, v]) => typeof (v as any)['x-ui-order'] !== 'number')
      .map(([k]) => k)
      .sort();
    const specFieldOrder = [...specFieldsWithOrder, ...specFieldsWithoutOrder];
    const specFieldOrderYaml = specFieldOrder.length > 0
      ? `    specFieldOrder: [${  specFieldOrder.map(f => `'${f}'`).join(', ')  }]\n`
      : '';

    // Read target-path and create-kustomization-file annotations from XRD
    const annotPrefix = this.getAnnotationPrefix();
    const rawXrdPathTemplate = xrd.metadata?.annotations?.[`${annotPrefix}/target-path`]?.trim() ?? '';
    const generateKustomization = xrd.metadata?.annotations?.[`${annotPrefix}/create-kustomization-file`] === 'true';

    // Reject templates that are empty or contain traversal sequences before embedding into YAML.
    const safeXrdPathTemplate = XRDTemplateEntityProvider.isValidPathTemplate(rawXrdPathTemplate)
      ? rawXrdPathTemplate
      : undefined;

    const publishPhaseTarget = this.config.getOptionalString('kubernetesIngestor.crossplane.xrds.publishPhase.target')?.toLowerCase();
    const isAzureTarget = publishPhaseTarget === 'azure' || publishPhaseTarget === 'azuredevops';

    // When target-path annotation is set the clusters selector is hidden from the form →
    // use a static value so the action receives a valid non-empty array.
    const clustersLine = safeXrdPathTemplate
      ? "    clusters: ['temp']\n"
      : "    clusters: ${{ parameters.clusters if parameters.manifestLayout === 'cluster-scoped' and parameters.pushToGit else ['temp'] }}\n";
    // azure:repository:push commits a cloned working copy and takes no targetPath, so the
    // resolved path has to be applied when the manifest is written rather than on publish.
    const xrdPathLines =
      (safeXrdPathTemplate ? `    xrdPathTemplate: '${safeXrdPathTemplate.replace(/'/g, "''")}'\n` : '') +
      (safeXrdPathTemplate && isAzureTarget ? '    xrdPathInWorkspace: true\n' : '') +
      (generateKustomization ? '    generateKustomization: true\n' : '');

    let baseStepsYaml = '';
    // Compose the YAML as a string, not a template literal with JS expressions inside
    if (isV2 && (isCluster || isNamespaced) && !isLegacyCluster) {
      // v2 Cluster/Namespaced: no claim, use resource template action, only set namespaceParam if Namespaced
      baseStepsYaml =
        `- id: generateManifest\n` +
        `  name: Generate Kubernetes Resource Manifest\n` +
        `  action: terasky:claim-template\n` +
        `  input:\n` +
        `    parameters: \${{ parameters }}\n` +
        `    nameParam: xrName\n${ 
        isNamespaced ? '    namespaceParam: xrNamespace\n' : '    namespaceParam: ""\n' 
        }    ownerParam: owner\n` +
        `    excludeParams: ['crossplane.compositionSelectionStrategy','owner','pushToGit','basePath','manifestLayout','_editData','targetBranch','repoUrl','clusters','xrName','showAdvancedSettings','branchPrefix'${  isNamespaced ? ', \'xrNamespace\'' : ''  }]\n` +
        `    apiVersion: {API_VERSION}\n` +
        `    kind: {KIND}\n${ 
        clustersLine 
        }    removeEmptyParams: true\n${ 
        specFieldOrderYaml 
        }${xrdPathLines}`;
    } else {
      // v1 or v2 LegacyCluster: keep current logic
      baseStepsYaml =
        `- id: generateManifest\n` +
        `  name: Generate Kubernetes Resource Manifest\n` +
        `  action: terasky:claim-template\n` +
        `  input:\n` +
        `    parameters: \${{ parameters }}\n` +
        `    nameParam: xrName\n` +
        `    namespaceParam: xrNamespace\n` +
        `    ownerParam: owner\n` +
        `    excludeParams: ['owner', 'compositionSelectionStrategy','pushToGit','basePath','manifestLayout','_editData', 'targetBranch', 'repoUrl', 'clusters', 'xrName', 'xrNamespace', 'showAdvancedSettings', 'branchPrefix']\n` +
        `    apiVersion: {API_VERSION}\n` +
        `    kind: {KIND}\n${ 
        clustersLine 
        }    removeEmptyParams: true\n${ 
        specFieldOrderYaml 
        }${xrdPathLines}`;
    }

    let action = '';
    switch (publishPhaseTarget) {
      case 'azure':
      case 'azuredevops':
        action = 'azure:repository:push';
        break;
      case 'gitlab':
        action = 'publish:gitlab:merge-request';
        break;
      case 'bitbucket':
        action = 'publish:bitbucketServer:pull-request';
        break;
      case 'bitbucketcloud':
        action = 'publish:bitbucketCloud:pull-request';
        break;
      case 'github':
      default:
        action = 'publish:github:pull-request';
        break;
    }
    const allowRepoSelection = this.config.getOptionalBoolean('kubernetesIngestor.crossplane.xrds.publishPhase.allowRepoSelection') ?? false;
    const requestUserCredentials = this.config.getOptionalBoolean('kubernetesIngestor.crossplane.xrds.publishPhase.requestUserCredentialsForRepoUrl') ?? false;
    const branchPrefix = XRDTemplateEntityProvider.normalizeBranchPrefix(
      this.config.getOptionalString('kubernetesIngestor.crossplane.xrds.publishPhase.git.branchPrefix') ?? '',
    );
    const userOAuthTokenInput = requestUserCredentials
      ? '    token: ${{ secrets.USER_OAUTH_TOKEN }}\n'
      : '';
    const azureRepoUrl = allowRepoSelection
      ? '${{ parameters.repoUrl }}'
      : this.config.getOptionalString('kubernetesIngestor.crossplane.xrds.publishPhase.git.repoUrl');
    const azureBranchName = allowRepoSelection
      ? '${{ parameters.branchPrefix }}create-${{ parameters.xrName }}-resource'
      : `${branchPrefix}create-\${{ parameters.xrName }}-resource`;
    const azureTargetBranch = allowRepoSelection
      ? '${{ parameters.targetBranch }}'
      : this.config.getOptionalString('kubernetesIngestor.crossplane.xrds.publishPhase.git.targetBranch');
    // azure:repository:push stages and commits an existing working copy, so the repository
    // has to be cloned into the workspace before the manifest is generated into it.
    const azureCloneStepsYaml =
      `- id: azure-repository-details\n` +
      `  name: Parse Azure DevOps repository\n` +
      `  action: terasky:azure-devops:repository-details\n` +
      `  if: \${{ parameters.pushToGit }}\n` +
      `  input:\n` +
      `    repoUrl: ${azureRepoUrl}\n` +
      `- id: clone-repository\n` +
      `  name: Clone target repository\n` +
      `  action: azure:repository:clone\n` +
      `  if: \${{ parameters.pushToGit }}\n` +
      `  input:\n` +
      `    remoteUrl: \${{ steps['azure-repository-details'].output.remoteUrl }}\n` +
      `    branch: ${azureTargetBranch}\n${userOAuthTokenInput}`;
    const azurePublishStepsYaml =
      `- id: push-branch\n` +
      `  name: Push manifest branch\n` +
      `  action: azure:repository:push\n` +
      `  if: \${{ parameters.pushToGit }}\n` +
      `  input:\n` +
      `    remoteUrl: \${{ steps['azure-repository-details'].output.remoteUrl }}\n` +
      `    branch: ${azureBranchName}\n` +
      `    gitCommitMessage: Create {KIND} Resource \${{ parameters.xrName }}\n${userOAuthTokenInput}` +
      `- id: create-pull-request\n` +
      `  name: Create pull request\n` +
      `  action: azure:pr:create\n` +
      `  if: \${{ parameters.pushToGit }}\n` +
      `  input:\n` +
      `    organization: \${{ steps['azure-repository-details'].output.organization }}\n` +
      `    project: \${{ steps['azure-repository-details'].output.project }}\n` +
      `    repoName: \${{ steps['azure-repository-details'].output.repository }}\n` +
      `    sourceBranch: ${azureBranchName}\n` +
      `    targetBranch: ${azureTargetBranch}\n` +
      `    title: Create {KIND} Resource \${{ parameters.xrName }}\n` +
      `    description: Create {KIND} Resource \${{ parameters.xrName }}\n${userOAuthTokenInput}`;
    const repoSelectionStepsYaml =
      `- id: create-pull-request\n` +
      `  name: create-pull-request\n` +
      `  action: ${action}\n` +
      `  if: \${{ parameters.pushToGit }}\n` +
      `  input:\n` +
      `    repoUrl: \${{ parameters.repoUrl }}\n` +
      `    branchName: \${{ parameters.branchPrefix }}create-\${{ parameters.xrName }}-resource\n` +
      `    title: Create {KIND} Resource \${{ parameters.xrName }}\n` +
      `    description: Create {KIND} Resource \${{ parameters.xrName }}\n` +
      `    targetBranchName: \${{ parameters.targetBranch }}\n${ 
      userOAuthTokenInput}`;

    let defaultStepsYaml = baseStepsYaml;

    if (publishPhaseTarget !== 'yaml') {
      if (isAzureTarget) {
        defaultStepsYaml = azureCloneStepsYaml + baseStepsYaml + azurePublishStepsYaml;
      } else if (allowRepoSelection) {
        defaultStepsYaml += repoSelectionStepsYaml;
      }
      else {
        const repoHardcodedStepsYaml =
          `- id: create-pull-request\n` +
          `  name: create-pull-request\n` +
          `  action: ${action}\n` +
          `  if: \${{ parameters.pushToGit }}\n` +
          `  input:\n` +
          `    repoUrl: ${this.config.getOptionalString('kubernetesIngestor.crossplane.xrds.publishPhase.git.repoUrl')}\n` +
          `    branchName: ${branchPrefix}create-\${{ parameters.xrName }}-resource\n` +
          `    title: Create {KIND} Resource \${{ parameters.xrName }}\n` +
          `    description: Create {KIND} Resource \${{ parameters.xrName }}\n` +
          `    targetBranchName: ${this.config.getOptionalString('kubernetesIngestor.crossplane.xrds.publishPhase.git.targetBranch')}\n${ 
          userOAuthTokenInput}`;
        defaultStepsYaml += repoHardcodedStepsYaml;
      }
    }

    // Replace placeholders in the default steps YAML with XRD details
    const apiVersion = `${xrd.spec.group}/${version.name}`;
    const kind = (!isV2 || isLegacyCluster)
      ? xrd.spec.claimNames?.kind
      : xrd.spec.names?.kind;

    const populatedStepsYaml = defaultStepsYaml
      .replaceAll('{API_VERSION}', apiVersion)
      .replaceAll('{KIND}', kind);

    // Parse the populated default steps YAML string
    const defaultSteps = yaml.load(populatedStepsYaml) as any[];

    // Inject targetPath into publish step when target-path annotation is set on XRD.
    // {param} variables are converted to Jinja2 expressions resolved by the scaffolder engine.
    // Azure DevOps is excluded: its push action has no targetPath, so the path is applied
    // when the manifest is written (xrdPathInWorkspace above).
    if (safeXrdPathTemplate && !isAzureTarget) {
      const resolvedTargetPath = XRDTemplateEntityProvider.resolvePathTemplateToJinja2(safeXrdPathTemplate);
      for (const step of defaultSteps) {
        if (
          step?.input &&
          ('targetBranchName' in step.input || 'branchName' in step.input)
        ) {
          step.input.targetPath = resolvedTargetPath;
          break;
        }
      }
    }

    // Retrieve additional steps from the version if defined
    const additionalStepsYamlString = version.schema?.openAPIV3Schema?.properties?.steps?.default;
    const additionalSteps = additionalStepsYamlString
      ? yaml.load(additionalStepsYamlString) as any[]
      : [];

    // Combine default steps with any additional steps
    return [...defaultSteps, ...additionalSteps];
  }

  private static normalizeBranchPrefix(raw: string): string {
    return raw && !raw.endsWith('/') ? `${raw}/` : raw;
  }

  // Returns true when the template is non-empty and contains no traversal segments ('.' or '..').
  private static isValidPathTemplate(template: string): boolean {
    const trimmed = template.trim();
    if (!trimmed) return false;
    return !trimmed.split('/').some(s => s === '.' || s === '..');
  }

  // Converts {param} placeholders to Jinja2 scaffolder expressions.
  // e.g. 'clusters/{dc}/{xrName}' → 'clusters/${{ parameters.dc | lower }}/${{ parameters.xrName | lower }}'
  private static resolvePathTemplateToJinja2(template: string): string {
    return template.replace(/\{(\w+)\}/g, (_: string, p: string) => `\${{ parameters.${p} | lower }}`);
  }

  private getPullRequestUrl(): string {
    const publishPhaseTarget = this.config.getOptionalString('kubernetesIngestor.crossplane.xrds.publishPhase.target')?.toLowerCase();
    
    switch (publishPhaseTarget) {
      case 'gitlab':
        return '${{ steps["create-pull-request"].output.mergeRequestUrl }}';
      case 'bitbucket':
      case 'bitbucketcloud':
        return '${{ steps["create-pull-request"].output.pullRequestUrl }}';
      case 'azure':
      case 'azuredevops':
        return '${{ steps["azure-repository-details"].output.remoteUrl }}/pullrequest/${{ steps["create-pull-request"].output.pullRequestId }}';
      case 'github':
      default:
        return '${{ steps["create-pull-request"].output.remoteUrl }}';
    }
  }

  private translateCRDToTemplate(crd: any): Entity[] {
    if (!crd?.metadata || !crd?.spec?.versions) {
      throw new Error('Invalid CRD object');
    }

    const clusters = crd.clusters || ["default"];

    // Find the stored version
    const storedVersion = crd.spec.versions.find((version: any) => version.storage === true);
    if (!storedVersion) {
      this.logger.warn(`No stored version found for CRD ${crd.metadata.name}, skipping template generation`);
      return [];
    }

    const parameters = this.extractCRDParameters(storedVersion, clusters, crd);
    const steps = this.extractCRDSteps(storedVersion, crd);
    const clusterTags = clusters.map((cluster: any) => `cluster:${this.getNormalizedClusterName(cluster)}`);
    const tags = ['kubernetes-crd', ...clusterTags];
    const prefix = this.getAnnotationPrefix();
    const description =
      crd.metadata?.annotations?.[`${prefix}/template-description`] ||
      storedVersion.schema?.openAPIV3Schema?.description ||
      `A template to create a ${crd.spec.names.kind} instance`;

    const templates = [{
      apiVersion: 'scaffolder.backstage.io/v1beta3',
      kind: 'Template',
      metadata: {
        name: `${crd.spec.names.singular}-${storedVersion.name}`,
        title: `${crd.spec.names.kind}`,
        description,
        tags: tags,
        labels: {
          forEntity: "system",
          source: "kubernetes",
        },
        annotations: {
          'backstage.io/managed-by-location': `cluster origin: ${crd.clusterName}`,
          'backstage.io/managed-by-origin-location': `cluster origin: ${crd.clusterName}`,
        },
      },
      spec: {
        type: crd.spec.names.singular,
        parameters,
        steps,
        output: {
          links: [
            {
              title: 'Download YAML Manifest',
              url: 'data:application/yaml;base64,${{ steps.generateManifest.output.manifestEncoded }}'
            },
            {
              title: 'Open Pull Request',
              if: '${{ parameters.pushToGit }}',
              url: this.getCRDPullRequestUrl()
            }
          ]
        },
      },
    }];

    // Filter out invalid templates
    return templates.filter(template => this.validateEntityName(template));
  }

  private translateCRDVersionsToAPI(crd: any): Entity[] {
    if (!crd?.metadata || !crd?.spec?.versions) {
      throw new Error('Invalid CRD object');
    }

    // Extract custom annotations for API entities from CRD annotations
    const crdAnnotations = crd.metadata.annotations || {};
    const apiAnnotations = this.extractApiAnnotations(crdAnnotations);

    const apis = crd.spec.versions.map((version: any = {}) => {
      const crdOpenAPIDoc: any = {};
      crdOpenAPIDoc.openapi = "3.0.0";
      crdOpenAPIDoc.info = {
        title: `${crd.spec.names.plural}.${crd.spec.group}`,
        version: version.name,
      };
      crdOpenAPIDoc.servers = crd.clusterDetails.map((cluster: any) => ({
        url: cluster.url,
        description: cluster.name,
      }));
      crdOpenAPIDoc.tags = [
        {
          name: "Cluster Scoped Operations",
          description: "Operations on the cluster level"
        },
        {
          name: "Namespace Scoped Operations",
          description: "Operations on the namespace level"
        },
        {
          name: "Specific Object Scoped Operations",
          description: "Operations on a specific resource"
        }
      ]
      // TODO(vrabbi) Add Paths To API for XRD
      if (crd.spec.scope === "Cluster") {
        crdOpenAPIDoc.paths = {
          [`/apis/${crd.spec.group}/${version.name}/${crd.spec.names.plural}`]: {
            get: {
              tags: ["Cluster Scoped Operations"],
              summary: `List all ${crd.spec.names.plural} in all namespaces`,
              operationId: `list${crd.spec.names.plural}AllNamespaces`,
              responses: {
                "200": {
                  description: `List of ${crd.spec.names.plural} in all namespaces`,
                  content: {
                    "application/json": {
                      schema: {
                        type: "array",
                        items: {
                          $ref: `#/components/schemas/Resource`
                        }
                      }
                    }
                  }
                }
              }
            },
            post: {
              tags: ["Cluster Scoped Operations"],
              summary: "Create a resource",
              operationId: "createResource",
              parameters: [],
              requestBody: {
                required: true,
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      $ref: `#/components/schemas/Resource`
                    }
                  },
                },
              },
              responses: {
                "201": { description: "Resource created" },
              },
            },
          },
          [`/apis/${crd.spec.group}/${version.name}/${crd.spec.names.plural}/{name}`]: {
            get: {
              tags: ["Specific Object Scoped Operations"],
              summary: `Get a ${crd.spec.names.kind}`,
              operationId: `get${crd.spec.names.kind}`,
              parameters: [
                { name: "name", in: "path", required: true, schema: { type: "string" } },
              ],
              responses: {
                "200": {
                  description: "Resource details",
                  content: {
                    "application/json": {
                      schema: {
                        type: "object",
                        $ref: `#/components/schemas/Resource`
                      },
                    },
                  },
                },
              },
            },
            put: {
              tags: ["Specific Object Scoped Operations"],
              summary: "Update a resource",
              operationId: "updateResource",
              parameters: [
                { name: "name", in: "path", required: true, schema: { type: "string" } },
              ],
              requestBody: {
                required: true,
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      $ref: `#/components/schemas/Resource`
                    },
                  },
                },
              },
              responses: {
                "200": { description: "Resource updated" },
              },
            },
            delete: {
              tags: ["Specific Object Scoped Operations"],
              summary: "Delete a resource",
              operationId: "deleteResource",
              parameters: [
                { name: "name", in: "path", required: true, schema: { type: "string" } },
              ],
              responses: {
                "200": { description: "Resource deleted" },
              },
            },
          },
        };
      }
      else {
        crdOpenAPIDoc.paths = {
          [`/apis/${crd.spec.group}/${version.name}/${crd.spec.names.plural}`]: {
            get: {
              tags: ["Cluster Scoped Operations"],
              summary: `List all ${crd.spec.names.plural} in all namespaces`,
              operationId: `list${crd.spec.names.plural}AllNamespaces`,
              responses: {
                "200": {
                  description: `List of ${crd.spec.names.plural} in all namespaces`,
                  content: {
                    "application/json": {
                      schema: {
                        type: "array",
                        items: {
                          $ref: `#/components/schemas/Resource`
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          [`/apis/${crd.spec.group}/${version.name}/namespaces/{namespace}/${crd.spec.names.plural}`]: {
            get: {
              tags: ["Namespace Scoped Operations"],
              summary: `List all ${crd.spec.names.plural} in a namespace`,
              operationId: `list${crd.spec.names.plural}`,
              parameters: [
                {
                  name: "namespace",
                  in: "path",
                  required: true,
                  schema: {
                    type: "string"
                  }
                }
              ],
              responses: {
                "200": {
                  description: `List of ${crd.spec.names.plural}`,
                  content: {
                    "application/json": {
                      schema: {
                        type: "array",
                        items: {
                          $ref: `#/components/schemas/Resource`
                        }
                      }
                    }
                  }
                }
              }
            },
            post: {
              tags: ["Namespace Scoped Operations"],
              summary: "Create a resource",
              operationId: "createResource",
              parameters: [
                { name: "namespace", in: "path", required: true, schema: { type: "string" } },
              ],
              requestBody: {
                required: true,
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      $ref: `#/components/schemas/Resource`
                    }
                  },
                },
              },
              responses: {
                "201": { description: "Resource created" },
              },
            },
          },
          [`/apis/${crd.spec.group}/${version.name}/namespaces/{namespace}/${crd.spec.names.plural}/{name}`]: {
            get: {
              tags: ["Specific Object Scoped Operations"],
              summary: `Get a ${crd.spec.names.kind}`,
              operationId: `get${crd.spec.names.kind}`,
              parameters: [
                { name: "namespace", in: "path", required: true, schema: { type: "string" } },
                { name: "name", in: "path", required: true, schema: { type: "string" } },
              ],
              responses: {
                "200": {
                  description: "Resource details",
                  content: {
                    "application/json": {
                      schema: {
                        type: "object",
                        $ref: `#/components/schemas/Resource`
                      },
                    },
                  },
                },
              },
            },
            put: {
              tags: ["Specific Object Scoped Operations"],
              summary: "Update a resource",
              operationId: "updateResource",
              parameters: [
                { name: "namespace", in: "path", required: true, schema: { type: "string" } },
                { name: "name", in: "path", required: true, schema: { type: "string" } },
              ],
              requestBody: {
                required: true,
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      $ref: `#/components/schemas/Resource`
                    },
                  },
                },
              },
              responses: {
                "200": { description: "Resource updated" },
              },
            },
            delete: {
              tags: ["Specific Object Scoped Operations"],
              summary: "Delete a resource",
              operationId: "deleteResource",
              parameters: [
                { name: "namespace", in: "path", required: true, schema: { type: "string" } },
                { name: "name", in: "path", required: true, schema: { type: "string" } },
              ],
              responses: {
                "200": { description: "Resource deleted" },
              },
            },
          },
        };
      }
      crdOpenAPIDoc.components = {
        schemas: {
          Resource: {
            type: "object",
            properties: version.schema.openAPIV3Schema.properties
          }
        },
        securitySchemes: {
          bearerHttpAuthentication: {
            description: "Bearer token using a JWT",
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT"
          }
        }
      };
      crdOpenAPIDoc.security = [
        {
          bearerHttpAuthentication: []
        }
      ]

      // Check if we should ingest as CRD type or OpenAPI type
      const ingestAsCRD = this.config.getOptionalBoolean('kubernetesIngestor.ingestAPIsAsCRDs') ?? true;
      
      if (ingestAsCRD) {
        // Use CRD type with the actual CRD YAML as definition
        // Ensure apiVersion and kind are set
        const crdWithMetadata = {
          apiVersion: crd.apiVersion || 'apiextensions.k8s.io/v1',
          kind: crd.kind || 'CustomResourceDefinition',
          ...crd
        };
        
        return {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'API',
          metadata: {
            name: `${crd.spec.names.kind.toLowerCase()}-${crd.spec.group}--${version.name}`,
            title: `${crd.spec.names.kind.toLowerCase()}-${crd.spec.group}--${version.name}`,
            tags: ['crd'],
            annotations: {
              'backstage.io/managed-by-location': `cluster origin: ${crd.clusterName}`,
              'backstage.io/managed-by-origin-location': `cluster origin: ${crd.clusterName}`,
              ...apiAnnotations,
            },
          },
          spec: {
            type: "crd",
            lifecycle: "production",
            owner: this.getDefaultOwner(),
            system: "kubernetes-auto-ingested",
            definition: yaml.dump(crdWithMetadata),
          },
        };
      } 
        // Use OpenAPI type with generated OpenAPI definition
        return {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'API',
          metadata: {
            name: `${crd.spec.names.kind.toLowerCase()}-${crd.spec.group}--${version.name}`,
            title: `${crd.spec.names.kind.toLowerCase()}-${crd.spec.group}--${version.name}`,
            tags: ['crd'],
            annotations: {
              'backstage.io/managed-by-location': `cluster origin: ${crd.clusterName}`,
              'backstage.io/managed-by-origin-location': `cluster origin: ${crd.clusterName}`,
              ...apiAnnotations,
            },
          },
          spec: {
            type: "openapi",
            lifecycle: "production",
            owner: this.getDefaultOwner(),
            system: "kubernetes-auto-ingested",
            definition: yaml.dump(crdOpenAPIDoc),
          },
        };
      
    }
    );

    // Filter out invalid APIs
    return apis.filter((api: Entity) => this.validateEntityName(api));
  }

  private extractCRDParameters(version: any, clusters: string[], crd: any): any[] {
    // Normalize cluster names for template display
    const normalizedClusters = clusters.map(cluster => this.getNormalizedClusterName(cluster));
    
    const mainParameterGroup = {
      title: 'Resource Metadata',
      required: ['name'],
      properties: {
        name: {
          title: 'Name',
          description: 'The name of the resource',
          pattern: "^[a-z0-9]([-a-z0-9]*[a-z0-9])?$",
          maxLength: 63,
          type: 'string',
        },
        ...(crd.spec.scope === 'Namespaced' ? {
          namespace: {
            title: 'Namespace',
            description: 'The namespace in which to create the resource',
            pattern: "^[a-z0-9]([-a-z0-9]*[a-z0-9])?$",
            maxLength: 63,
            type: 'string',
          }
        } : {}),
        owner: {
          title: 'Owner',
          description: 'The owner of the resource',
          type: 'string',
          'ui:field': 'OwnerPicker',
          'ui:options': {
            'catalogFilter': {
              'kind': 'Group',
            },
          },
        }
      },
      type: 'object',
    };

    const processProperties = (properties: Record<string, any>): Record<string, any> => {
      const processedProperties: Record<string, any> = {};

      for (const [key, value] of Object.entries(properties)) {
        const typedValue = value as Record<string, any>;

        // Handle fields with x-kubernetes-preserve-unknown-fields: true
        if (typedValue['x-kubernetes-preserve-unknown-fields'] === true && !typedValue.type) {
          const { required: _, ...restValue } = typedValue;
          processedProperties[key] = {
            ...restValue,
            type: 'string',
            'ui:widget': 'textarea',
            'ui:options': {
              rows: 10,
            },
          };
        } else if (typedValue.type === 'object' && typedValue.properties) {
          const subProperties = processProperties(typedValue.properties);
          // Remove required fields for nested objects
          const { required: _, ...restValue } = typedValue;
          processedProperties[key] = { ...restValue, properties: subProperties };
        } else {
          // Remove required field if present
          const { required: _, ...restValue } = typedValue;
          processedProperties[key] = restValue;
        }
      }

      return processedProperties;
    };

    const processedSpec = version.schema?.openAPIV3Schema?.properties?.spec
      ? processProperties(version.schema.openAPIV3Schema.properties.spec.properties)
      : {};

    const specParameters = {
      title: 'Resource Spec',
      properties: processedSpec,
      type: 'object',
    };

    const publishPhaseTarget = this.config.getOptionalString('kubernetesIngestor.genericCRDTemplates.publishPhase.target')?.toLowerCase();
    const allowedTargets = this.config.getOptionalStringArray('kubernetesIngestor.genericCRDTemplates.publishPhase.allowedTargets');

    let allowedHosts: string[] = [];
    if (allowedTargets) {
      allowedHosts = allowedTargets;
    } else {
      switch (publishPhaseTarget) {
        case 'github':
          allowedHosts = ['github.com'];
          break;
        case 'gitlab':
          allowedHosts = ['gitlab.com'];
          break;
        case 'bitbucket':
          allowedHosts = ['only-bitbucket-server-is-allowed'];
          break;
        case 'bitbucketcloud':
          allowedHosts = ['bitbucket.org'];
          break;
        default:
          allowedHosts = [];
      }
    }

    const requestUserCredentials = this.config.getOptionalBoolean('kubernetesIngestor.genericCRDTemplates.publishPhase.requestUserCredentialsForRepoUrl') ?? false;
    const defaultRepoUrl = this.config.getOptionalString('kubernetesIngestor.genericCRDTemplates.publishPhase.git.repoUrl');
    const repoUrlUiOptions: any = {
      allowedHosts: allowedHosts,
    };
    if (requestUserCredentials) {
      repoUrlUiOptions.requestUserCredentials = {
        secretsKey: 'USER_OAUTH_TOKEN',
      };
    }

    const publishParameters = this.config.getOptionalBoolean('kubernetesIngestor.genericCRDTemplates.publishPhase.allowRepoSelection')
      ? {
        title: "Creation Settings",
        properties: {
          pushToGit: {
            title: "Push Manifest to GitOps Repository",
            type: "boolean",
            default: true
          }
        },
        dependencies: {
          pushToGit: {
            oneOf: [
              {
                properties: {
                  pushToGit: { enum: [false] }
                }
              },
              {
                properties: {
                  pushToGit: { enum: [true] },
                  repoUrl: {
                    content: { type: "string" },
                    description: "Name of repository",
                    "ui:field": "RepoUrlPicker",
                    "ui:options": repoUrlUiOptions
                  },
                  targetBranch: {
                    type: "string",
                    description: "Target Branch for the PR",
                    default: "main"
                  },
                  branchPrefix: {
                    type: "string",
                    description: 'Prefix for the PR branch name (e.g. "feature/"). Include the trailing slash.',
                    default: XRDTemplateEntityProvider.normalizeBranchPrefix(
                      this.config.getOptionalString('kubernetesIngestor.genericCRDTemplates.publishPhase.git.branchPrefix') ?? '',
                    ),
                  },
                  manifestLayout: {
                    type: "string",
                    description: "Layout of the manifest",
                    default: "cluster-scoped",
                    "ui:help": "Choose how the manifest should be generated in the repo.\n* Cluster-scoped - a manifest is created for each selected cluster under the root directory of the clusters name\n* namespace-scoped - a manifest is created for the resource under the root directory with the namespace name\n* custom - a manifest is created under the specified base path",
                    enum: ["cluster-scoped", "namespace-scoped", "custom"]
                  }
                },
                dependencies: {
                  manifestLayout: {
                    oneOf: [
                      {
                        properties: {
                          manifestLayout: { enum: ["cluster-scoped"] },
                          clusters: {
                            title: "Target Clusters",
                            description: "The target clusters to apply the resource to",
                            type: "array",
                            minItems: 1,
                            items: {
                              enum: normalizedClusters,
                              type: 'string',
                            },
                            uniqueItems: true,
                            'ui:widget': 'checkboxes',
                          },
                        },
                        required: ["clusters"]
                      },
                      {
                        properties: {
                          manifestLayout: { enum: ["custom"] },
                          basePath: {
                            type: "string",
                            description: "Base path in GitOps repository to push the manifest to"
                          }
                        },
                        required: ["basePath"]
                      },
                      {
                        properties: {
                          manifestLayout: { enum: ["namespace-scoped"] }
                        }
                      }
                    ]
                  }
                }
              }
            ]
          }
        }
      }
      : {
        title: "Creation Settings",
        properties: {
          pushToGit: {
            title: "Push Manifest to GitOps Repository",
            type: "boolean",
            default: true
          }
        },
        dependencies: {
          pushToGit: {
            oneOf: [
              {
                properties: {
                  pushToGit: { enum: [false] }
                }
              },
              {
                properties: {
                  pushToGit: { enum: [true] },
                  ...(requestUserCredentials
                    ? {
                        repoUrl: {
                          content: { type: "string" },
                          description: "Name of repository",
                          "ui:field": "RepoUrlPicker",
                          "ui:options": repoUrlUiOptions,
                          ...(defaultRepoUrl && { default: defaultRepoUrl })
                        }
                      }
                    : {}),
                  manifestLayout: {
                    type: "string",
                    description: "Layout of the manifest",
                    default: "cluster-scoped",
                    "ui:help": "Choose how the manifest should be generated in the repo.\n* Cluster-scoped - a manifest is created for each selected cluster under the root directory of the clusters name\n* namespace-scoped - a manifest is created for the resource under the root directory with the namespace name\n* custom - a manifest is created under the specified base path",
                    enum: ["cluster-scoped", "namespace-scoped", "custom"]
                  }
                },
                dependencies: {
                  manifestLayout: {
                    oneOf: [
                      {
                        properties: {
                          manifestLayout: { enum: ["cluster-scoped"] },
                          clusters: {
                            title: "Target Clusters",
                            description: "The target clusters to apply the resource to",
                            type: "array",
                            minItems: 1,
                            items: {
                              enum: normalizedClusters,
                              type: 'string',
                            },
                            uniqueItems: true,
                            'ui:widget': 'checkboxes',
                          },
                        },
                        required: ["clusters"]
                      },
                      {
                        properties: {
                          manifestLayout: { enum: ["custom"] },
                          basePath: {
                            type: "string",
                            description: "Base path in GitOps repository to push the manifest to"
                          }
                        },
                        required: ["basePath"]
                      },
                      {
                        properties: {
                          manifestLayout: { enum: ["namespace-scoped"] }
                        }
                      }
                    ]
                  }
                }
              }
            ]
          }
        }
      };

    return [mainParameterGroup, specParameters, publishParameters];
  }

  private extractCRDSteps(version: any, crd: any): any[] {
    const baseStepsYaml =
      `- id: generateManifest\n` +
      `  name: Generate Kubernetes Resource Manifest\n` +
      `  action: terasky:crd-template\n` +
      `  input:\n` +
      `    parameters: \${{ parameters }}\n` +
      `    nameParam: name\n${ 
      crd.spec.scope === 'Namespaced' ? '    namespaceParam: namespace\n' : '    namespaceParam: ""\n' 
      }    excludeParams: ['compositionSelectionStrategy','pushToGit','basePath','manifestLayout','_editData', 'targetBranch', 'repoUrl', 'clusters', 'name', 'namespace', 'owner', 'branchPrefix']\n` +
      `    apiVersion: ${crd.spec.group}/${version.name}\n` +
      `    kind: ${crd.spec.names.kind}\n` +
      `    clusters: \${{ parameters.clusters if parameters.manifestLayout === 'cluster-scoped' and parameters.pushToGit else ['temp'] }}\n` +
      `    removeEmptyParams: true\n`;

    const publishPhaseTarget = this.config.getOptionalString('kubernetesIngestor.genericCRDTemplates.publishPhase.target')?.toLowerCase();
    let action = '';
    switch (publishPhaseTarget) {
      case 'gitlab':
        action = 'publish:gitlab:merge-request';
        break;
      case 'bitbucket':
        action = 'publish:bitbucketServer:pull-request';
        break;
      case 'bitbucketcloud':
        action = 'publish:bitbucketCloud:pull-request';
        break;
      case 'github':
      default:
        action = 'publish:github:pull-request';
        break;
    }
    const allowRepoSelection = this.config.getOptionalBoolean('kubernetesIngestor.genericCRDTemplates.publishPhase.allowRepoSelection') ?? false;
    const requestUserCredentials = this.config.getOptionalBoolean('kubernetesIngestor.genericCRDTemplates.publishPhase.requestUserCredentialsForRepoUrl') ?? false;
    const branchPrefix = XRDTemplateEntityProvider.normalizeBranchPrefix(
      this.config.getOptionalString('kubernetesIngestor.genericCRDTemplates.publishPhase.git.branchPrefix') ?? '',
    );
    const userOAuthTokenInput = requestUserCredentials
      ? '    token: ${{ secrets.USER_OAUTH_TOKEN }}\n'
      : '';

    let defaultStepsYaml = baseStepsYaml;

    if (publishPhaseTarget !== 'yaml') {
      if (allowRepoSelection) {
        defaultStepsYaml +=
          `- id: create-pull-request\n` +
          `  name: create-pull-request\n` +
          `  action: ${action}\n` +
          `  if: \${{ parameters.pushToGit }}\n` +
          `  input:\n` +
          `    repoUrl: \${{ parameters.repoUrl }}\n` +
          `    branchName: \${{ parameters.branchPrefix }}create-\${{ parameters.name }}-resource\n` +
          `    title: Create ${crd.spec.names.kind} Resource \${{ parameters.name }}\n` +
          `    description: Create ${crd.spec.names.kind} Resource \${{ parameters.name }}\n` +
          `    targetBranchName: \${{ parameters.targetBranch }}\n${ 
          userOAuthTokenInput}`;
      } else {
        defaultStepsYaml +=
          `- id: create-pull-request\n` +
          `  name: create-pull-request\n` +
          `  action: ${action}\n` +
          `  if: \${{ parameters.pushToGit }}\n` +
          `  input:\n` +
          `    repoUrl: ${this.config.getOptionalString('kubernetesIngestor.genericCRDTemplates.publishPhase.git.repoUrl')}\n` +
          `    branchName: ${branchPrefix}create-\${{ parameters.name }}-resource\n` +
          `    title: Create ${crd.spec.names.kind} Resource \${{ parameters.name }}\n` +
          `    description: Create ${crd.spec.names.kind} Resource \${{ parameters.name }}\n` +
          `    targetBranchName: ${this.config.getOptionalString('kubernetesIngestor.genericCRDTemplates.publishPhase.git.targetBranch')}\n${ 
          userOAuthTokenInput}`;
      }
    }
    return yaml.load(defaultStepsYaml) as any[];
  }

  private getCRDPullRequestUrl(): string {
    const publishPhaseTarget = this.config.getOptionalString('kubernetesIngestor.genericCRDTemplates.publishPhase.target')?.toLowerCase();
    
    switch (publishPhaseTarget) {
      case 'gitlab':
        return '${{ steps["create-pull-request"].output.mergeRequestUrl }}';
      case 'bitbucket':
      case 'bitbucketcloud':
        return '${{ steps["create-pull-request"].output.pullRequestUrl }}';
      case 'github':
      default:
        return '${{ steps["create-pull-request"].output.remoteUrl }}';
    }
  }
}

export class KubernetesEntityProvider implements EntityProvider {
  private connection?: EntityProviderConnection;
  private readonly apiDefinitionFetcher: ApiDefinitionFetcher;
  private namespaceAnnotationsCache: Map<string, Promise<Record<string, string> | null>> = new Map();
  private cachedCompositeKindLookup: { [key: string]: any } = {};
  private cachedRgdLookup: { [key: string]: any } = {};
  private cachedCrdMapping: Record<string, string> = {};
  private cachedClaimKindLookup: Set<string> = new Set();
  // Whether the cached composite / RGD lookups came from reads that reached
  // every cluster. Event-bus updates skip XRs and KRO instances whose kind is
  // missing from an incomplete lookup, as the scheduled run does.
  private cachedLookupsComplete = { composite: true, rgd: true };
  private mutationMutex: Promise<void> = Promise.resolve();
  private fullSyncCompleted = false;
  /**
   * Set when the ref cache was cold (no record of a previous run) but a full
   * mutation could not be applied yet, e.g. because a cluster fetch failed.
   * The next run already sees a warm cache, so the retry is tracked here and,
   * when a cache is available, persisted under pendingFullSyncKey so it also
   * survives a restart with a persistent cache.
   */
  private pendingFullSync = false;
  /**
   * Event-bus updates applied while a run was fetching. The run's snapshot
   * (per-cluster deltas and any full mutation) is older than these, so they
   * are re-applied after the snapshot is written. Null outside a run.
   */
  private eventsDuringRun: DeltaEvent[] | null = null;
  private readonly forbiddenTracker: ForbiddenClusterTracker;
  private readonly rgdInstanceForbiddenTracker: ForbiddenClusterTracker;
  private readonly crdMappingForbiddenTracker: ForbiddenClusterTracker;
  private readonly rgdLookupForbiddenTracker: ForbiddenClusterTracker;
  // RGDs from the last successful read, by `${cluster}|${uid}`: lets a run
  // whose RGD read answers 403 still tell RGD instances from labeled children.
  private readonly knownRgds = new Map<string, any>();
  // Kind lookups from the last run whose XRD / RGD read reached every cluster.
  private lastCompleteCompositeKindLookup: { [key: string]: any } = {};
  private lastCompleteRgdLookup: { [key: string]: any } = {};
  private readonly orphanGraceRuns: number;

  constructor(
    private readonly taskRunner: SchedulerServiceTaskRunner,
    private readonly logger: LoggerService,
    private readonly config: Config,
    private readonly resourceFetcher: DefaultKubernetesResourceFetcher,
    urlReader?: UrlReaderService,
    private readonly cache?: CacheService,
    private readonly resourceFilters: KubernetesResourceFilter[] = [],
  ) {
    this.orphanGraceRuns = config.getOptionalNumber(
      'kubernetesIngestor.orphanProtection.gracePeriodRuns',
    ) ?? 3;
    this.forbiddenTracker = new ForbiddenClusterTracker(forbiddenGraceRuns(config));
    this.rgdInstanceForbiddenTracker = new ForbiddenClusterTracker(forbiddenGraceRuns(config));
    this.crdMappingForbiddenTracker = new ForbiddenClusterTracker(forbiddenGraceRuns(config));
    this.rgdLookupForbiddenTracker = new ForbiddenClusterTracker(forbiddenGraceRuns(config));
    this.logger = {
      silent: true,
      format: undefined,
      levels: { error: 0, warn: 1, info: 2, debug: 3 },
      level: 'warn',
      error: logger.error.bind(logger),
      warn: logger.warn.bind(logger),
      info: logger.info.bind(logger),
      debug: logger.debug.bind(logger),
      transports: [],
      exceptions: { handle() {} },
      rejections: { handle() {} },
      profilers: {},
      exitOnError: false,
      log: (level: string, msg: string) => {
        switch (level) {
          case 'error': logger.error(msg); break;
          case 'warn': logger.warn(msg); break;
          case 'info': logger.info(msg); break;
          case 'debug': logger.debug(msg); break;
          default: logger.info(msg);
        }
      },
    } as unknown as Logger;
    this.apiDefinitionFetcher = new ApiDefinitionFetcher(resourceFetcher, config, logger, urlReader);
  }

  // ── Cache key helpers ──────────────────────────────────────────────────────
  private clusterRefsKey(cluster: string): string {
    return `k8s-ingestor:refs:${cluster}`;
  }
  private clusterMissesKey(cluster: string): string {
    return `k8s-ingestor:misses:${cluster}`;
  }
  private readonly knownClustersKey = 'k8s-ingestor:known-clusters';
  private readonly pendingFullSyncKey = 'k8s-ingestor:full-sync-pending';
  // Written once the ref state is trustworthy: after a full sync, or once a
  // deferred full sync is recorded. Kept apart from known-clusters so the
  // discovery history (orphan grace periods) can be saved even while the
  // cache must stay cold.
  private readonly refStateKey = 'k8s-ingestor:ref-state';

  // Without a CacheService the state lives in memory, so it survives between
  // runs (orphan grace periods, deltas) but not across restarts.
  private readonly stateInMemory = new Map<string, unknown>();
  private async stateGet<T>(key: string): Promise<T | undefined> {
    if (this.cache) return (await this.cache.get(key)) as T | undefined;
    return this.stateInMemory.get(key) as T | undefined;
  }
  private async stateSet(key: string, value: unknown): Promise<void> {
    if (this.cache) await this.cache.set(key, value as any);
    else this.stateInMemory.set(key, value);
  }
  private async stateDelete(key: string): Promise<void> {
    if (this.cache) await this.cache.delete(key);
    else this.stateInMemory.delete(key);
  }

  private async readClusterRefs(cluster: string): Promise<Set<string>> {
    const stored = await this.stateGet<string[]>(this.clusterRefsKey(cluster));
    return new Set(stored ?? []);
  }
  private async writeClusterRefs(cluster: string, refs: Set<string>): Promise<void> {
    await this.stateSet(this.clusterRefsKey(cluster), [...refs]);
  }
  private async readMisses(cluster: string): Promise<number> {
    return (await this.stateGet<number>(this.clusterMissesKey(cluster))) ?? 0;
  }
  private async writeMisses(cluster: string, n: number): Promise<void> {
    await this.stateSet(this.clusterMissesKey(cluster), n);
  }
  private async clearCluster(cluster: string): Promise<void> {
    await this.stateDelete(this.clusterRefsKey(cluster));
    await this.stateDelete(this.clusterMissesKey(cluster));
  }
  private async readKnownClusters(): Promise<Set<string>> {
    const stored = await this.stateGet<string[]>(this.knownClustersKey);
    return new Set(stored ?? []);
  }
  /**
   * The ref cache is cold when it holds no record of a previous run at all
   * (missing key, not an empty set): the provider has lost its state, for
   * example after a restart with the in-memory cache, so deletions that
   * happened meanwhile cannot be computed as a delta.
   */
  private async isRefCacheCold(): Promise<boolean> {
    return (await this.stateGet<boolean>(this.refStateKey)) === undefined;
  }
  private async markRefStateWarm(): Promise<void> {
    await this.stateSet(this.refStateKey, true);
  }
  private async isFullSyncPersistedAsPending(): Promise<boolean> {
    return (await this.stateGet<boolean>(this.pendingFullSyncKey)) === true;
  }
  /**
   * Never throws: the in-memory flag is authoritative for this process, and a
   * failed write only loses the marker for other replicas or a restart. The
   * run must carry on (event replay, orphan checks) whatever the cache does.
   * Returns whether the marker was persisted.
   */
  private async setFullSyncPending(pending: boolean): Promise<boolean> {
    this.pendingFullSync = pending;
    try {
      if (pending) await this.stateSet(this.pendingFullSyncKey, true);
      else await this.stateDelete(this.pendingFullSyncKey);
      return true;
    } catch (error) {
      this.logger.warn(`Failed to persist the pending full sync marker: ${error}`);
      return false;
    }
  }
  private async writeKnownClusters(clusters: Set<string>): Promise<void> {
    await this.stateSet(this.knownClustersKey, [...clusters]);
  }

  /**
   * The resource fetcher for one run, with cluster discovery done once: every
   * read in the run (XRDs, RGDs, CRD mapping, the cluster list) then covers the
   * same clusters, so a cluster added mid-run cannot be active but missing
   * from discovery, which would make its entities look deleted.
   */
  private runScopedFetcher(): DefaultKubernetesResourceFetcher {
    const target = this.resourceFetcher;
    let clusters: Promise<string[]> | undefined;
    return new Proxy(target, {
      get(t, prop) {
        if (prop === 'getClusters') {
          return () => {
            clusters ??= t.getClusters();
            return clusters;
          };
        }
        const value = Reflect.get(t, prop, t);
        return typeof value === 'function' ? value.bind(t) : value;
      },
    });
  }

  private validateEntityName(entity: Entity): boolean {
    if (entity.metadata.name.length > 63) {
      this.logger.warn(
        `The entity ${entity.metadata.name} of type ${entity.kind} cant be ingested as its auto generated name would be over 63 characters long. please consider chaning the naming conventions via the config of the plugin or shorten the names in the relevant sources of info to allow this resource to be ingested.`
      );
      return false;
    }
    return true;
  }

  /**
   * Maps a backend cluster name to a frontend cluster name based on configuration.
   * Supports both prefix-based replacement and explicit mappings.
   * Used for the backstage.io/kubernetes-cluster annotation.
   * 
   * @param clusterName - The original cluster name from the backend
   * @returns The mapped cluster name for frontend use, or the original if no mapping applies
   */
  private mapClusterName(clusterName: string): string {
    const mappingConfig = this.config.getOptionalConfig('kubernetesIngestor.clusterNameMapping');
    
    if (!mappingConfig) {
      return clusterName;
    }

    const mode = mappingConfig.getOptionalString('mode');

    if (mode === 'prefix-replacement') {
      const sourcePrefix = mappingConfig.getOptionalString('sourcePrefix');
      const targetPrefix = mappingConfig.getOptionalString('targetPrefix');

      if (sourcePrefix && targetPrefix && clusterName.startsWith(sourcePrefix)) {
        return clusterName.replace(sourcePrefix, targetPrefix);
      }
    } else if (mode === 'explicit') {
      const mappings = mappingConfig.getOptionalConfig('mappings');
      if (mappings) {
        const mappedName = mappings.getOptionalString(clusterName);
        if (mappedName) {
          return mappedName;
        }
      }
    }

    return clusterName;
  }

  /**
   * Normalizes a cluster name by stripping configured prefixes for use in entity naming/organization.
   * This ensures consistent naming regardless of whether SA or OIDC auth prefixes are used.
   * 
   * @param clusterName - The original cluster name (e.g., 'sa-cls-01' or 'oidc-cls-01')
   * @returns The normalized cluster name (e.g., 'cls-01')
   */
  private getNormalizedClusterName(clusterName: string): string {
    const mappingConfig = this.config.getOptionalConfig('kubernetesIngestor.clusterNameMapping');
    
    if (!mappingConfig) {
      return clusterName;
    }

    const mode = mappingConfig.getOptionalString('mode');

    if (mode === 'prefix-replacement') {
      const sourcePrefix = mappingConfig.getOptionalString('sourcePrefix');
      const targetPrefix = mappingConfig.getOptionalString('targetPrefix');

      // Strip source prefix if present
      if (sourcePrefix && clusterName.startsWith(sourcePrefix)) {
        return clusterName.substring(sourcePrefix.length);
      }
      
      // Strip target prefix if present
      if (targetPrefix && clusterName.startsWith(targetPrefix)) {
        return clusterName.substring(targetPrefix.length);
      }
    } else if (mode === 'explicit') {
      // For explicit mode, try to find a pattern by checking if multiple mappings
      // share the same base name after removing common prefixes
      const mappings = mappingConfig.getOptionalConfig('mappings');
      if (mappings) {
        // Check if this cluster is a key (source) in the mappings
        const mappedValue = mappings.getOptionalString(clusterName);
        if (mappedValue) {
          // This is a source cluster, try to detect common prefix with its target
          const commonPrefixLength = this.findCommonPrefixDifference(clusterName, mappedValue);
          if (commonPrefixLength > 0) {
            return clusterName.substring(commonPrefixLength);
          }
        }
        
        // Check if this cluster is a value (target) in the mappings
        const allKeys = mappings.keys();
        for (const key of allKeys) {
          const value = mappings.getOptionalString(key);
          if (value === clusterName) {
            // This is a target cluster, try to detect common prefix with its source
            const commonPrefixLength = this.findCommonPrefixDifference(key, clusterName);
            if (commonPrefixLength > 0) {
              return clusterName.substring(commonPrefixLength);
            }
          }
        }
      }
    }

    return clusterName;
  }

  /**
   * Helper to find where two strings diverge to detect prefix differences.
   */
  private findCommonPrefixDifference(str1: string, str2: string): number {
    // Find where the strings start to be the same (after different prefixes)
    // e.g., "sa-cls-01" and "oidc-cls-01" should return the position of "cls-01"
    for (let i = 0; i < Math.min(str1.length, str2.length); i++) {
      const remaining1 = str1.substring(i);
      const remaining2 = str2.substring(i);
      if (remaining1 === remaining2) {
        return i;
      }
    }
    return 0;
  }

  getProviderName(): string {
    return 'KubernetesEntityProvider';
  }

  private toRef(entity: Entity): string {
    const ns = entity.metadata.namespace ?? 'default';
    return `${entity.kind.toLowerCase()}:${ns}/${entity.metadata.name}`;
  }

  private dedupeByRef(entities: Entity[]): Entity[] {
    const byRef = new Map<string, Entity>();
    for (const entity of entities) byRef.set(this.toRef(entity), entity);
    return [...byRef.values()];
  }

  private buildStub(ref: string): Entity {
    const parsed = parseEntityRef(ref, { defaultKind: 'Component', defaultNamespace: 'default' });
    return {
      apiVersion: 'backstage.io/v1alpha1',
      kind: parsed.kind,
      metadata: { name: parsed.name, namespace: parsed.namespace ?? 'default' },
    } as Entity;
  }

  private acquireMutationLock(): { promise: Promise<void>; release: () => void } {
    let release: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const promise = this.mutationMutex.then(() => {});
    this.mutationMutex = this.mutationMutex.then(() => gate);
    return { promise, release: release! };
  }

  async connect(connection: EntityProviderConnection): Promise<void> {
    this.connection = connection;
    await this.taskRunner.run({
      id: this.getProviderName(),
      fn: async () => {
        await this.run();
      },
    });
  }

  async run(): Promise<void> {
    if (!this.connection) {
      throw new Error('Connection not initialized');
    }
    try {
      // Clear namespace annotations cache for each run cycle
      this.namespaceAnnotationsCache.clear();

      const isCrossplaneEnabled = this.config.getOptionalBoolean('kubernetesIngestor.crossplane.enabled') ?? true;
      const isKROEnabled = this.config.getOptionalBoolean('kubernetesIngestor.kro.enabled') ?? false;
      const componentsEnabled = this.config.getOptionalBoolean('kubernetesIngestor.components.enabled') ?? true;

      if (!componentsEnabled) {
        // Remove all tracked entities across all known clusters and clear cache
        const knownClusters = await this.readKnownClusters();
        for (const cluster of knownClusters) {
          const prevRefs = await this.readClusterRefs(cluster);
          if (prevRefs.size > 0) {
            const removed = [...prevRefs].map(r => this.buildStub(r));
            const lock = this.acquireMutationLock();
            await lock.promise;
            try {
              await this.applyDeltaMutation([], removed);
              await this.clearCluster(cluster);
            } finally {
              lock.release();
            }
          }
        }
        await this.writeKnownClusters(new Set());
        await this.markRefStateWarm(); // nothing is tracked, so nothing can be stale
        this.fullSyncCompleted = true;
        return;
      }

      const fetcher = this.runScopedFetcher();
      const kubernetesDataProvider = new KubernetesDataProvider(
        fetcher,
        this.config,
        this.logger,
        this.resourceFilters,
      );

      let compositeKindLookup: { [key: string]: any } = {};
      let rgdLookup: { [key: string]: any } = {};
      // "Complete" lookups reached every cluster: only they may classify a
      // resource whose kind is missing as a plain workload. "Settled" lookups
      // may still miss a cluster whose 403 outlasted the grace period: XRs and
      // KRO instances they cannot classify are still skipped, but no longer
      // hold back removals or the full sync, so a permanent 403 cannot block
      // cleanup forever.
      let compositeLookupComplete = true;
      let rgdLookupComplete = true;
      let rgdLookupSettled = true;
      let claimKindLookup: Set<string> = new Set();
      // One XRD read per run feeds the composite/claim lookups and the workload
      // types, so they cannot disagree (e.g. an XR listed as a workload but
      // missing from the lookup would be translated as a plain Component).
      let xrdResult: ClusterFetchResult | undefined;

      if (isCrossplaneEnabled) {
        const xrdDataProvider = new XRDDataProvider(
          fetcher,
          this.config,
          this.logger,
        );
        xrdResult = await xrdDataProvider.fetchXRDObjectsWithStatus();
        compositeKindLookup = await xrdDataProvider.buildCompositeKindLookup(xrdResult.objects);
        // A partial XRD read misses the kinds that exist only on an unread
        // cluster. Keep the kinds from the last complete read, so resources
        // already classified as XRs are not re-emitted as plain workloads.
        compositeLookupComplete = xrdResult.complete && xrdResult.forbiddenClusters.length === 0;
        if (compositeLookupComplete) {
          this.lastCompleteCompositeKindLookup = compositeKindLookup;
        } else {
          compositeKindLookup = { ...this.lastCompleteCompositeKindLookup, ...compositeKindLookup };
        }
        claimKindLookup = await xrdDataProvider.buildClaimKindLookup(xrdResult.objects);
      }

      if (isKROEnabled) {
        const rgdDataProvider = new RGDDataProvider(
          fetcher,
          this.config,
          this.logger,
        );
        const rgdLookupResult = await rgdDataProvider.buildRGDLookupWithStatus();
        const rgdLookupDenied = this.rgdLookupForbiddenTracker.record(rgdLookupResult.forbiddenClusters);
        for (const cluster of rgdLookupDenied.accepted) {
          this.logger.warn(
            `Cluster ${cluster} has answered 403 for the RGD lookup read for several runs; treating it as having none.`,
          );
        }
        rgdLookupSettled = rgdLookupResult.complete && rgdLookupDenied.withinGrace.length === 0;
        // Same as the composite lookup: keep the kinds of the last complete read.
        // A 403 hides that cluster's RGD kinds too, as for the XRD lookup.
        rgdLookupComplete =
          rgdLookupResult.complete && rgdLookupResult.forbiddenClusters.length === 0;
        if (rgdLookupComplete) {
          this.lastCompleteRgdLookup = rgdLookupResult.lookup;
          rgdLookup = rgdLookupResult.lookup;
        } else {
          rgdLookup = { ...this.lastCompleteRgdLookup, ...rgdLookupResult.lookup };
        }
      }

      // Build base workload types and CRD mapping once, shared across all clusters
      // When XRD discovery missed a cluster, composite kinds may be absent from
      // this list: their entities would look deleted, so this run removes
      // nothing and does not full-sync.
      const workloadTypes = await kubernetesDataProvider.buildBaseWorkloadTypesWithStatus(xrdResult);
      const baseWorkloadTypes = workloadTypes.types;
      // The mapping feeds Crossplane claim translation and the plural fallback in
      // buildKubernetesApiPath, which the delta-update subscriber uses for every kind once
      // kubernetesIngestor.events.topic is configured. It is only dead weight when neither is
      // on: skip it then, because the read is cluster-scoped and fails with a 403 wherever the
      // credentials cannot read apiextensions.k8s.io (for example EKS access entries with
      // AmazonEKSViewPolicy).
      const deltaEventsEnabled = !!this.config.getOptionalString('kubernetesIngestor.events.topic');
      const crdMappingResult =
        isCrossplaneEnabled || deltaEventsEnabled
          ? await kubernetesDataProvider.fetchCRDMappingWithStatus()
          : { mapping: {}, complete: true, forbiddenClusters: [] as string[] };
      const crdMapping = crdMappingResult.mapping;
      // Claims whose CRD mapping is missing translate to nothing, so a mapping
      // that missed a cluster makes their entities look deleted. That only
      // matters when claims are translated (Crossplane enabled).
      const mappingForbidden = isCrossplaneEnabled ? crdMappingResult.forbiddenClusters : [];
      const mappingComplete = !isCrossplaneEnabled || crdMappingResult.complete;

      // A 403 counts as unread until it has lasted for the grace period. Each
      // read has its own streak, so one read's 403s cannot use up another's.
      const forbidden = this.forbiddenTracker.record(workloadTypes.forbiddenClusters);
      const mappingDenied = this.crdMappingForbiddenTracker.record(mappingForbidden);
      for (const cluster of forbidden.accepted) {
        this.logger.warn(
          `Cluster ${cluster} has answered 403 for XRD reads for several runs; treating it as having none.`,
        );
      }
      for (const cluster of mappingDenied.accepted) {
        this.logger.warn(
          `Cluster ${cluster} has answered 403 for the CRD mapping read for several runs; treating it as having none.`,
        );
      }
      // The workload types are built from the same XRD read as the composite
      // lookup, so they share its 403 streak.
      const compositeLookupSettled =
        !isCrossplaneEnabled || (!!xrdResult?.complete && forbidden.withinGrace.length === 0);
      const workloadTypesComplete =
        workloadTypes.complete &&
        mappingComplete &&
        forbidden.withinGrace.length === 0 &&
        mappingDenied.withinGrace.length === 0;

      // Cache lookups for delta (event-bus) updates
      this.cachedCompositeKindLookup = compositeKindLookup;
      this.cachedRgdLookup = rgdLookup;
      this.cachedCrdMapping = crdMapping;
      this.cachedClaimKindLookup = claimKindLookup;
      this.cachedLookupsComplete = { composite: compositeLookupComplete, rgd: rgdLookupComplete };

      // Discover active clusters
      const allowedClusters = this.config.getOptionalStringArray('kubernetesIngestor.allowedClusterNames');
      let activeClusters: string[];
      let clusterDiscoveryFailed = false;
      if (allowedClusters) {
        activeClusters = allowedClusters;
      } else {
        try {
          activeClusters = await fetcher.getClusters();
        } catch (error) {
          this.logger.error('Failed to discover clusters', error instanceof Error ? error : { error: String(error) });
          activeClusters = [];
          clusterDiscoveryFailed = true;
        }
      }

      const activeClusterSet = new Set(activeClusters);
      // A cluster not discovered this run is not read, which breaks its RGD 403
      // streak (its per-cluster callback below never runs).
      this.rgdInstanceForbiddenTracker.retainOnly(activeClusterSet);

      // Decide before any cluster writes its refs: a cold ref cache means the
      // provider lost its state (e.g. a restart with the in-memory cache).
      const coldAtStart = await this.isRefCacheCold();
      const needsFullSync =
        this.pendingFullSync ||
        coldAtStart ||
        (await this.isFullSyncPersistedAsPending());
      // Whether a deferred full sync is recorded in the cache. If not, a cold
      // cache must stay cold: marking it warm would leave a restart with no
      // pending marker, and the full sync that removes pre-restart entities
      // would never happen.
      let deferralDurable = true;
      const knownClusters = await this.readKnownClusters();
      this.eventsDuringRun = [];

      // Fetch, translate and apply a delta per cluster in parallel, so each
      // cluster's entities reach the catalog as soon as that cluster is done
      // instead of waiting for the slowest one.
      const clusterResults = await Promise.all(activeClusters.map(async clusterName => {
        let entities: Entity[];
        const counts = { k8s: 0, claims: 0, composites: 0, kro: 0 };
        // Whether this cluster's own reads were complete (see the KRO 403 below).
        let clusterComplete = workloadTypesComplete;
        const fetchStatus = { rgdForbidden: false };
        // A 403 listing RGDs hides that cluster's KRO instance kinds; give it
        // the same grace period as the other 403s before accepting it. Recorded
        // whether or not the rest of the fetch succeeds: a run that read RGDs
        // fine, or never got to them, breaks the streak of 403s.
        const recordRgdOutcome = () => {
          const rgdState = this.rgdInstanceForbiddenTracker.recordCluster(
            clusterName, fetchStatus.rgdForbidden,
          );
          if (rgdState === 'withinGrace') clusterComplete = false;
          if (rgdState === 'accepted') {
            this.logger.warn(
              `Cluster ${clusterName} has answered 403 for KRO RGD reads for several runs; treating it as having none.`,
            );
          }
        };
        try {
          let resources: any[];
          try {
            resources = await kubernetesDataProvider.fetchForCluster(
              clusterName, baseWorkloadTypes, fetchStatus, this.knownRgds,
            );
          } finally {
            recordRgdOutcome();
          }
          const translatedEntities: Entity[] = [];
          let uncertain = 0;
          let uncertainUnsettled = 0;
          for (const k8s of resources) {
            if (!k8s) continue;
            const { entities: translated, resourceType } = await this.classifyAndTranslateResource(
              k8s, isCrossplaneEnabled, isKROEnabled, compositeKindLookup, rgdLookup, crdMapping,
              { composite: compositeLookupComplete, rgd: rgdLookupComplete },
            );
            if (resourceType === 'uncertain') {
              uncertain++;
              const isKro = isKROEnabled && !!k8s.metadata?.labels?.['kro.run/resource-graph-definition-id'];
              if (isKro ? !rgdLookupSettled : !compositeLookupSettled) uncertainUnsettled++;
            }
            if (resourceType === 'claim' && translated.length > 0) counts.claims++;
            else if (resourceType === 'composite' && translated.length > 0) counts.composites++;
            else if (resourceType === 'kro') counts.kro++;
            else if (resourceType === 'k8s') counts.k8s++;
            translatedEntities.push(...translated);
          }
          entities = this.dedupeByRef(translatedEntities);
          if (uncertainUnsettled > 0) {
            // Their entities are not in this delta: keep them (no removals)
            // until a complete kind lookup can translate them again.
            clusterComplete = false;
          }
          if (uncertain > 0) {
            const outcome = uncertainUnsettled > 0
              ? 'their entities are kept until a complete lookup'
              : 'the lookup read has answered 403 for longer than the grace period, so their entities are removed';
            this.logger.warn(
              `Cluster ${clusterName}: ${uncertain} XR/KRO resource(s) skipped because their kind is missing from an incomplete lookup; ${outcome}`,
            );
          }
        } catch (error) {
          this.logger.error(`Failed to sync cluster ${clusterName}: ${error}`);
          return { clusterName, ok: false as const };
        }

        const currentRefs = new Set(entities.map(e => this.toRef(e)));
        let prevRefs: Set<string>;
        try {
          prevRefs = await this.readClusterRefs(clusterName);
        } catch (error) {
          this.logger.error(`Failed to read cached refs for cluster ${clusterName}: ${error}`);
          return { clusterName, ok: false as const };
        }

        // Re-emit every current entity, not only the new refs: the catalog's
        // delta upsert skips entities whose content is unchanged, and this is
        // the only way changes to already-ingested resources reach the catalog.
        const newCount = [...currentRefs].filter(ref => !prevRefs.has(ref)).length;
        const removed = clusterComplete
          ? [...prevRefs]
              .filter(ref => !currentRefs.has(ref))
              .map(ref => this.buildStub(ref))
          : [];
        // Keep refs a partial view missed, so a later complete run removes them.
        const nextRefs = clusterComplete
          ? currentRefs
          : new Set([...prevRefs, ...currentRefs]);

        const lock = this.acquireMutationLock();
        await lock.promise;
        try {
          await this.applyDeltaMutation(entities, removed);
          await this.writeClusterRefs(clusterName, nextRefs);
          await this.writeMisses(clusterName, 0);
        } catch (error) {
          this.logger.error(`Failed to sync cluster ${clusterName}: ${error}`);
          return { clusterName, ok: false as const };
        } finally {
          lock.release();
        }

        this.logger.info(
          `Delta sync for cluster ${clusterName}: upserted=${entities.length} (new=${newCount}) / removed=${removed.length} ` +
          `(k8s=${counts.k8s} claims=${counts.claims} composites=${counts.composites} kro=${counts.kro})`,
        );
        return { clusterName, ok: true as const, entities, complete: clusterComplete };
      }));

      if (needsFullSync) {
        const okResults = clusterResults.filter(
          (r): r is Extract<typeof r, { ok: true }> => r.ok,
        );
        // A known cluster missing from discovery is still inside its orphan
        // grace period (the loop below removes it once that expires). A full
        // mutation now would drop its entities early, so wait for it to come
        // back or age out.
        const absentKnownClusters = [...knownClusters].filter(c => !activeClusterSet.has(c));
        const canFullSync =
          !clusterDiscoveryFailed &&
          workloadTypesComplete &&
          activeClusters.length > 0 &&
          okResults.length === activeClusters.length &&
          okResults.every(r => r.complete) &&
          absentKnownClusters.length === 0;

        if (canFullSync) {
          // The deltas above could not remove entities whose refs were lost
          // with the cache. One full mutation with everything just ingested
          // makes the catalog drop every entity this provider no longer
          // supplies. Only done when every cluster synced, so a transient
          // failure cannot wipe live entities.
          const allEntities = this.dedupeByRef(okResults.flatMap(r => r.entities));
          const lock = this.acquireMutationLock();
          await lock.promise;
          try {
            await this.connection.applyMutation({
              type: 'full',
              entities: allEntities.map(entity => ({
                entity,
                locationKey: `provider:${this.getProviderName()}`,
              })),
            });
            await this.setFullSyncPending(false);
          } catch (error) {
            deferralDurable = await this.setFullSyncPending(true);
            this.logger.error(`Full sync failed, retrying on the next run: ${error}`);
          } finally {
            lock.release();
          }
          if (!this.pendingFullSync) {
            this.logger.info(
              `Full sync (no previous ref state) across ${okResults.length} cluster(s): ${allEntities.length} entities; stale entities removed`,
            );
          }
        } else {
          deferralDurable = await this.setFullSyncPending(true);
          let reason: string;
          if (!workloadTypesComplete) {
            reason = 'XRD or CRD discovery did not reach every cluster';
          } else if (absentKnownClusters.length > 0) {
            reason = `cluster(s) ${absentKnownClusters.join(', ')} are absent within their grace period`;
          } else if (okResults.some(r => !r.complete)) {
            reason = "a cluster's KRO RGD read answered 403 within its grace period, or XR/KRO kinds were missing from an incomplete lookup";
          } else {
            reason = 'the ref cache had no previous state and not every cluster synced';
          }
          this.logger.warn(
            `Full sync deferred: ${reason}; stale entities will be removed by a later full sync`,
          );
        }
      }

      // Event updates applied while this run was fetching are newer than its
      // snapshot; re-apply them so the snapshot writes above do not undo them.
      // Re-applying re-reads the resource (or removes it again), so replaying
      // an event that landed after a write is harmless.
      // The buffer is taken under the lock: an event still waiting for the lock
      // (e.g. queued behind the full mutation) runs first and is recorded, so
      // the replay keeps every event in order and cannot undo a newer one.
      {
        const lock = this.acquireMutationLock();
        await lock.promise;
        const events = this.eventsDuringRun ?? [];
        this.eventsDuringRun = null;
        try {
          for (const event of events) {
            try {
              await this.deltaUpdateInner(event);
            } catch (error) {
              // The next scheduled sync of this cluster reconciles it: its delta
              // re-emits current entities and removes refs that are gone.
              this.logger.warn(`Failed to re-apply event update after sync: ${error}`);
            }
          }
        } finally {
          lock.release();
        }
      }

      // Grace-period orphan check: handle clusters that disappeared from getClusters()
      const updatedKnownClusters = new Set([...knownClusters, ...activeClusters]);

      // A failed discovery says nothing about which clusters are gone: only
      // count absences when discovery succeeded and omitted a known cluster.
      for (const cluster of clusterDiscoveryFailed ? [] : knownClusters) {
        if (activeClusterSet.has(cluster)) continue; // already synced above

        const misses = (await this.readMisses(cluster)) + 1;
        if (misses >= this.orphanGraceRuns) {
          const prevRefs = await this.readClusterRefs(cluster);
          if (prevRefs.size > 0) {
            const removed = [...prevRefs].map(r => this.buildStub(r));
            const lock = this.acquireMutationLock();
            await lock.promise;
            try {
              await this.applyDeltaMutation([], removed);
            } finally {
              lock.release();
            }
          }
          await this.clearCluster(cluster);
          updatedKnownClusters.delete(cluster);
          this.logger.info(
            `Cluster ${cluster} removed from catalog after ${misses} consecutive absences (grace=${this.orphanGraceRuns})`,
          );
        } else {
          await this.writeMisses(cluster, misses);
          this.logger.debug(
            `Cluster ${cluster} absent (miss ${misses}/${this.orphanGraceRuns}), grace period active`,
          );
        }
      }

      // Discovery history is always saved, so a cluster absent next run gets
      // its orphan grace period.
      await this.writeKnownClusters(updatedKnownClusters);
      if (coldAtStart && this.pendingFullSync && !deferralDurable) {
        this.logger.warn(
          'The deferred full sync could not be persisted; the ref cache stays cold so the full sync is retried',
        );
      } else {
        await this.markRefStateWarm();
      }

      this.fullSyncCompleted = true;
    } catch (error) {
      this.fullSyncCompleted = false;
      this.logger.error(`Failed to run KubernetesEntityProvider: ${error}`);
    } finally {
      this.eventsDuringRun = null;
    }
  }

  private async classifyAndTranslateResource(
    resource: any,
    isCrossplaneEnabled: boolean,
    isKROEnabled: boolean,
    compositeKindLookup: { [key: string]: any },
    rgdLookup: { [key: string]: any },
    crdMapping: Record<string, string>,
    lookupsComplete: { composite: boolean; rgd: boolean } = { composite: true, rgd: true },
  ): Promise<{ entities: Entity[]; resourceType: 'claim' | 'composite' | 'kro' | 'k8s' | 'uncertain' }> {
    // KRO instance — check before the Crossplane short-circuit so that
    // KRO-managed resources are classified correctly even when Crossplane is disabled.
    if (isKROEnabled && resource?.metadata?.labels?.['kro.run/resource-graph-definition-id']) {
      this.logger.debug(`Processing KRO instance: ${resource.kind} ${resource.metadata?.name}`);
      if (typeof resource.apiVersion === 'string' && resource.apiVersion.includes('/')) {
        const [group, version] = resource.apiVersion.split('/');
        const lookupKey = `${resource.kind}|${group}|${version}`.toLowerCase();
        if (rgdLookup[lookupKey]) {
          const entities = await this.translateKROInstanceToEntity(resource, resource.clusterName, rgdLookup);
          return { entities, resourceType: 'kro' };
        }
        // A confirmed instance (the cluster's own RGD read matched it) whose
        // kind an incomplete lookup missed: a plain translation would
        // overwrite its KRO entity, so translate nothing this run.
        if (resource.kroData && !lookupsComplete.rgd) {
          return { entities: [], resourceType: 'uncertain' };
        }
      }
    }

    if (!isCrossplaneEnabled) {
      this.logger.debug(`Processing as regular K8s resource: ${resource.kind} ${resource.metadata?.name}`);
      const entities = await this.translateKubernetesObjectsToEntities(resource);
      return { entities, resourceType: 'k8s' };
    }

    // Crossplane claim
    if (resource?.spec?.resourceRef) {
      this.logger.debug(`Processing Crossplane claim: ${resource.kind} ${resource.metadata?.name}`);
      const entities = await this.translateCrossplaneClaimToEntity(resource, resource.clusterName, crdMapping);
      return { entities, resourceType: 'claim' };
    }

    // Crossplane XR
    if (resource?.spec?.crossplane) {
      this.logger.debug(`Processing Crossplane XR: ${resource.kind} ${resource.metadata?.name}`);
      if (typeof resource.apiVersion !== 'string' || !resource.apiVersion.includes('/')) {
        this.logger.warn(`Skipping Crossplane XR with malformed apiVersion: kind=${resource.kind}, name=${resource.metadata?.name}, apiVersion=${resource.apiVersion}`);
      } else {
        const [group, version] = resource.apiVersion.split('/');
        const lookupKey = `${resource.kind}|${group}|${version}`.toLowerCase();
        if (compositeKindLookup[lookupKey]) {
          const entities = await this.translateCrossplaneCompositeToEntity(resource, resource.clusterName, compositeKindLookup);
          return { entities, resourceType: 'composite' };
        }
        // An XR whose kind an incomplete XRD read missed: a plain translation
        // would overwrite its XR entity, so translate nothing this run.
        if (!lookupsComplete.composite) {
          return { entities: [], resourceType: 'uncertain' };
        }
      }
    }

    // Fallback: regular K8s resource
    this.logger.debug(`Processing as regular K8s resource: ${resource.kind} ${resource.metadata?.name}`);
    const entities = await this.translateKubernetesObjectsToEntities(resource);
    return { entities, resourceType: 'k8s' };
  }

  /**
   * Performs an incremental delta update for a single Kubernetes resource.
   * This avoids the cost of a full re-sync by only adding or removing
   * the entities associated with the specified resource.
   *
   * For upserts, the resource is fetched from the cluster using the provided reference.
   * For deletes, a synthetic resource is constructed from the reference to determine
   * which entities to remove.
   */
  async deltaUpdate(event: DeltaEvent): Promise<void> {
    if (!this.connection) {
      throw new Error('Connection not initialized. The provider must be connected before delta updates.');
    }

    if (!this.fullSyncCompleted) {
      throw new Error('Delta update rejected: initial full sync has not completed yet. Caches are not populated.');
    }

    const lock = this.acquireMutationLock();
    await lock.promise;
    try {
      await this.deltaUpdateInner(event);
      this.eventsDuringRun?.push(event);
    } finally {
      lock.release();
    }
  }

  private applyDeltaMutation(added: Entity[], removed: Entity[]): Promise<void> {
    const wrap = (entities: Entity[]) => entities.map(entity => ({
      entity,
      locationKey: `provider:${this.getProviderName()}`,
    }));
    return this.connection!.applyMutation({
      type: 'delta',
      added: wrap(added),
      removed: wrap(removed),
    });
  }

  private async deltaUpdateInner(event: DeltaEvent): Promise<void> {
    const { action, apiVersion, kind, name, namespace, clusterName, entityNames } = event;

    // For deletes with explicit entityNames, use them directly to avoid
    // mismatches when annotation-based naming was used on the original resource.
    if (action === 'delete' && entityNames && entityNames.length > 0) {
      const removed = entityNames.map(ref => {
        const parsed = parseEntityRef(ref, { defaultKind: 'Component', defaultNamespace: 'default' });
        return {
          apiVersion: 'backstage.io/v1alpha1',
          kind: parsed.kind,
          metadata: {
            name: parsed.name,
            namespace: parsed.namespace,
          },
        } as Entity;
      });

      await this.applyDeltaMutation([], removed);

      this.logger.info(
        `Delta delete applied for ${kind}/${name} from cluster ${clusterName} using explicit entityNames (${removed.length} entities)`,
      );
      return;
    }

    const componentsEnabled = this.config.getOptionalBoolean('kubernetesIngestor.components.enabled') ?? true;
    if (!componentsEnabled && action === 'upsert') {
      this.logger.debug(`Skipping delta upsert for ${kind}/${name}: component ingestion is disabled`);
      return;
    }

    const isCrossplaneEnabled = this.config.getOptionalBoolean('kubernetesIngestor.crossplane.enabled') ?? true;
    const isKROEnabled = this.config.getOptionalBoolean('kubernetesIngestor.kro.enabled') ?? false;

    let resource: any;

    if (action === 'upsert') {
      // Fetch the full resource from the cluster
      const path = this.buildKubernetesApiPath(apiVersion, kind, name, namespace);
      try {
        resource = await this.resourceFetcher.proxyKubernetesRequest(clusterName, { path });
      } catch (error) {
        this.logger.error(`Delta upsert failed: could not fetch ${kind}/${name} from cluster ${clusterName}: ${error}`);
        return;
      }
      resource.clusterName = clusterName;

      const passesBuiltInEligibility =
        createBuiltInResourceEligibilityChecker(this.config);
      if (!passesBuiltInEligibility(resource)) {
        this.logger.debug(
          `Skipping delta upsert for ${kind}/${name}: resource is not eligible for ingestion`,
        );
        return;
      }

      const disabledResourceType = getDisabledResourceType(
        resource,
        isCrossplaneEnabled,
        isKROEnabled,
      );
      if (disabledResourceType) {
        this.logger.debug(
          `Skipping delta upsert for ${kind}/${name}: ${disabledResourceType} ingestion is disabled`,
        );
        return;
      }

      if (
        !passesResourceFilters(
          resource,
          { clusterName },
          this.resourceFilters,
        )
      ) {
        const { entities } = await this.classifyAndTranslateResource(
          resource, isCrossplaneEnabled, isKROEnabled,
          this.cachedCompositeKindLookup, this.cachedRgdLookup, this.cachedCrdMapping,
          this.cachedLookupsComplete,
        );
        const removable = entities.filter(entity => entity.kind !== 'System');
        if (removable.length > 0) {
          await this.applyDeltaMutation([], removable);
        }
        this.logger.info(
          `Delta upsert removed ${removable.length} entities for ineligible ${kind}/${name} from cluster ${clusterName}`,
        );
        return;
      }
    } else {
      // For deletes without explicit entityNames, construct a synthetic resource
      // enriched with enough metadata for classifyAndTranslateResource to route
      // it to the correct translation path (claim, composite, KRO, or plain k8s).
      // Prefer providing entityNames on delete events to avoid mismatches.
      const labels: Record<string, string> = {};
      const spec: Record<string, any> = {};

      if (typeof apiVersion === 'string' && apiVersion.includes('/')) {
        const [group, version] = apiVersion.split('/');
        const lookupKey = `${kind}|${group}|${version}`.toLowerCase();
        const claimKey = `${group}|${kind}`.toLowerCase();

        if (isKROEnabled && this.cachedRgdLookup[lookupKey]) {
          labels['kro.run/resource-graph-definition-id'] = 'synthetic-delete';
        } else if (isCrossplaneEnabled && this.cachedCompositeKindLookup[lookupKey]) {
          spec.crossplane = {};
        } else if (isCrossplaneEnabled && this.cachedClaimKindLookup.has(claimKey)) {
          spec.resourceRef = {};
        }
      }

      resource = {
        apiVersion,
        kind,
        metadata: {
          name,
          namespace,
          annotations: {},
          labels,
        },
        spec,
        clusterName,
      };
    }

    const { entities, resourceType } = await this.classifyAndTranslateResource(
      resource, isCrossplaneEnabled, isKROEnabled,
      this.cachedCompositeKindLookup, this.cachedRgdLookup, this.cachedCrdMapping,
      this.cachedLookupsComplete,
    );

    if (resourceType === 'uncertain') {
      // Translating it now would replace its XR/KRO entity with a plain one.
      this.logger.info(
        `Delta ${action} skipped for ${kind}/${name} from cluster ${clusterName}: its kind is missing from an incomplete XR/KRO lookup`,
      );
      return;
    }

    if (entities.length === 0) {
      this.logger.debug(`Delta ${action} produced no entities for ${kind}/${name}`);
      return;
    }

    if (action === 'upsert') {
      await this.applyDeltaMutation(entities, []);
    } else {
      // Filter out shared System entities — they are shared across multiple
      // resources and should not be removed when a single resource is deleted.
      const removable = entities.filter(e => e.kind !== 'System');
      await this.applyDeltaMutation([], removable);
    }

    this.logger.info(
      `Delta ${action} applied for ${kind}/${name} from cluster ${clusterName} (${entities.length} entities)`,
    );
  }

  private buildKubernetesApiPath(apiVersion: string, kind: string, name: string, namespace?: string): string {
    const group = apiVersion.includes('/') ? apiVersion.split('/')[0] : '';
    const kindPlural = this.cachedCrdMapping[`${group}|${kind}`] || pluralize(kind).toLowerCase();
    const isCore = !apiVersion.includes('/');
    const prefix = isCore ? `/api/${apiVersion}` : `/apis/${apiVersion}`;

    if (namespace) {
      return `${prefix}/namespaces/${namespace}/${kindPlural}/${name}`;
    }
    return `${prefix}/${kindPlural}/${name}`;
  }

  private async translateKubernetesObjectsToEntities(resource: any): Promise<Entity[]> {
    const namespace = resource.metadata.namespace || 'default';
    const annotations = resource.metadata.annotations || {};
    const systemNamespaceModel = this.config.getOptionalString('kubernetesIngestor.mappings.namespaceModel')?.toLowerCase() || 'default';
    let systemNamespaceValue = '';
    if (systemNamespaceModel === 'cluster') {
      systemNamespaceValue = this.getNormalizedClusterName(resource.clusterName);
    } else if (systemNamespaceModel === 'namespace') {
      systemNamespaceValue = namespace || 'default';
    } else {
      systemNamespaceValue = 'default';
    }
    const systemNameModel = this.config.getOptionalString('kubernetesIngestor.mappings.systemModel')?.toLowerCase() || 'namespace';
    let systemNameValue = '';
    const normalizedClusterName = this.getNormalizedClusterName(resource.clusterName);
    if (systemNameModel === 'cluster') {
      systemNameValue = normalizedClusterName;
    } else if (systemNameModel === 'namespace') {
      systemNameValue = namespace || resource.metadata.name;
    } else if (systemNameModel === 'cluster-namespace') {
      if (resource.metadata.namespace) {
        systemNameValue = `${normalizedClusterName}-${resource.metadata.namespace}`;
      } else {
        systemNameValue = `${normalizedClusterName}`;
      }
    } else if (systemNameModel === 'none') {
      systemNameValue = '';
    } else {
      systemNameValue = 'default';
    }
    const systemReferencesNamespaceModel = this.config.getOptionalString('kubernetesIngestor.mappings.referencesNamespaceModel')?.toLowerCase() || 'default';
    let systemReferencesNamespaceValue = '';
    if (systemReferencesNamespaceModel === 'same') {
      systemReferencesNamespaceValue = systemNamespaceValue;
    } else if (systemReferencesNamespaceModel === 'default') {
      systemReferencesNamespaceValue = 'default';
    }
    const nameModel = this.config.getOptionalString('kubernetesIngestor.mappings.nameModel')?.toLowerCase() || 'name';
    let nameValue = '';
    if (nameModel === 'uid') {
      nameValue = resource.metadata.uid;
    } else if (nameModel === 'name-kind') {
      nameValue = `${resource.metadata.name}-${resource.kind.toLowerCase()}`;
    } else if (nameModel === 'name-cluster') {
      nameValue = `${resource.metadata.name}-${normalizedClusterName}`;
    } else if (nameModel === 'name-namespace') {
      nameValue = `${resource.metadata.name}-${namespace}`;
    } else {
      nameValue = resource.metadata.name;
    }
    const titleModel = this.config.getOptionalString('kubernetesIngestor.mappings.titleModel')?.toLowerCase() || 'name';
    let titleValue = '';
    if (titleModel === 'name-cluster') {
      titleValue = `${resource.metadata.name}-${normalizedClusterName}`;
    } else if (titleModel === 'name-namespace') {
      titleValue = `${resource.metadata.name}-${namespace}`;
    } else {
      titleValue = resource.metadata.name;
    }
    const prefix = this.getAnnotationPrefix();

    const customAnnotations = this.extractCustomAnnotations(annotations, resource.clusterName);

    // Add ArgoCD app name if present
    const argoAnnotations = this.extractArgoAppName(annotations);
    const customTags = this.extractCustomTags(resource.metadata);

    // Add the Kubernetes label selector annotation if present
    if (!annotations[`${prefix}/kubernetes-label-selector`]) {
      if (resource.kind === 'Deployment' || resource.kind === 'StatefulSet' || resource.kind === 'DaemonSet' || resource.kind === 'CronJob') {
        const commonLabels = this.findCommonLabels(resource);
        if (commonLabels) {
          customAnnotations['backstage.io/kubernetes-label-selector'] = commonLabels;
        }
      }
    } else {
      customAnnotations['backstage.io/kubernetes-label-selector'] = annotations[`${prefix}/kubernetes-label-selector`];
    }

    // Add custom workload URI
    if (resource.apiVersion) {
      const [apiGroup, version] = resource.apiVersion.includes('/') 
        ? resource.apiVersion.split('/')
        : ['', resource.apiVersion];
      const kindPlural = pluralize(resource.kind);
      const objectName = resource.metadata.name;
      const customWorkloadUri = resource.metadata.namespace
        ? `/apis/${apiGroup}/${version}/namespaces/${namespace}/${kindPlural}/${objectName}`
        : `/apis/${apiGroup}/${version}/${kindPlural}/${objectName}`;
      customAnnotations[`${prefix}/custom-workload-uri`] = customWorkloadUri.toLowerCase();
    }

    // Add source-location and techdocs-ref if present
    if (annotations[`${prefix}/source-code-repo-url`]) {
      const repoUrl = `url:${annotations[`${prefix}/source-code-repo-url`]}`;
      customAnnotations['backstage.io/source-location'] = repoUrl;

      // Construct techdocs-ref
      const branch = annotations[`${prefix}/source-branch`] || 'main';
      const techdocsPath = annotations[`${prefix}/techdocs-path`];

      if (techdocsPath) {
        customAnnotations['backstage.io/techdocs-ref'] = `${repoUrl}/blob/${branch}/${techdocsPath}`;
      }
    }

    // Resolve owner with namespace inheritance support
    const systemOwner = await this.resolveOwnerWithInheritance(
      annotations,
      namespace,
      resource.clusterName,
      systemReferencesNamespaceValue,
      this.getDefaultOwner(),
    );

    // With systemModel "none" we never auto-create a System entity; the
    // component is only linked to an explicitly provided system, if any.
    const systemEntity: Entity | undefined = systemNameModel === 'none' ? undefined : {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'System',
      metadata: {
        name: systemNameValue,
        namespace: annotations[`${prefix}/backstage-namespace`] || systemNamespaceValue,
        annotations: customAnnotations,
      },
      spec: {
        owner: systemOwner,
        type: annotations[`${prefix}/system-type`] || 'kubernetes-namespace',
        ...(annotations[`${prefix}/domain`]
          ? { domain: annotations[`${prefix}/domain`] }
          : {}),
      },
    };

    // Check if we should ingest as Resource instead of Component
    // Per-workload-type override takes precedence over the global setting
    const globalIngestAsResources = this.config.getOptionalBoolean('kubernetesIngestor.components.ingestAsResources') ?? false;
    const ingestAsResources = resource.ingestAsResources ?? globalIngestAsResources;
    const entityKind = ingestAsResources ? 'Resource' : 'Component';

    // Determine the component name, title, namespace, and system for API entity creation
    const componentName = annotations[`${prefix}/name`] || nameValue;
    const componentTitle = annotations[`${prefix}/title`] || titleValue;
    const componentNamespace = annotations[`${prefix}/backstage-namespace`] || systemNamespaceValue;
    const componentOwner = await this.resolveOwnerWithInheritance(
      annotations,
      namespace,
      resource.clusterName,
      systemReferencesNamespaceValue,
      this.getDefaultOwner(),
    );
    const componentSystem = annotations[`${prefix}/system`]
      || (systemNameModel === 'none' ? undefined : `${systemReferencesNamespaceValue}/${systemNameValue}`);

    // Try to fetch API definition from annotations
    let apiEntity: Entity | undefined;
    let apiRef: string | undefined;
    
    if (entityKind === 'Component') {
      const apiResult = await this.fetchAndCreateApiEntity(
        annotations,
        componentName,
        componentTitle,
        componentNamespace,
        resource.clusterName,
        namespace,
        componentOwner,
        componentSystem,
      );
      
      if (apiResult) {
        apiEntity = apiResult.entity;
        apiRef = apiResult.ref;
      }
    }

    // Build providesApis list - combine existing annotation with auto-generated API
    let providesApis: string[] | undefined;
    if (entityKind === 'Component') {
      const existingApis = splitAnnotationValues(annotations[`${prefix}/providesApis`]) || [];
      if (apiRef) {
        providesApis = [...existingApis, apiRef];
      } else if (existingApis.length > 0) {
        providesApis = existingApis;
      }
    }

    const componentEntity: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: entityKind,
      metadata: {
        name: componentName,
        title: annotations[`${prefix}/title`] || titleValue,
        description: annotations[`${prefix}/description`] || `${resource.kind} ${resource.metadata.name} from ${resource.clusterName}`,
        namespace: componentNamespace,
        links: this.parseBackstageLinks(resource.metadata.annotations || {}),
        annotations: {
          ...Object.fromEntries(
            Object.entries(annotations).filter(([key]) => key !== `${prefix}/links`)
          ),
          [`${prefix}/kubernetes-resource-kind`]: resource.kind,
          [`${prefix}/kubernetes-resource-name`]: resource.metadata.name,
          [`${prefix}/kubernetes-resource-api-version`]: resource.apiVersion,
          [`${prefix}/kubernetes-resource-namespace`]: resource.metadata.namespace || '',
          ...(systemNameModel === 'cluster-namespace' || systemNamespaceModel === 'cluster' ? {
            'backstage.io/kubernetes-cluster': this.mapClusterName(resource.clusterName),
          } : {}),
          ...(resource.metadata.namespace ? {
            'backstage.io/kubernetes-namespace': resource.metadata.namespace,
          } : {}),
          ...customAnnotations,
          ...argoAnnotations,
        },
        tags: [`cluster:${normalizedClusterName}`, `kind:${resource.kind?.toLowerCase()}`, ...customTags],
      },
      spec: {
        type: annotations[`${prefix}/component-type`] || resource.workloadType || 'service',
        lifecycle: annotations[`${prefix}/lifecycle`] || 'production',
        owner: componentOwner,
        ...(componentSystem ? { system: componentSystem } : {}),
        dependsOn: splitAnnotationValues(annotations[`${prefix}/dependsOn`]),
        ...(entityKind === 'Component' ? {
          providesApis: providesApis,
          consumesApis: splitAnnotationValues(annotations[`${prefix}/consumesApis`]),
        } : {}),
        ...(annotations[`${prefix}/subcomponent-of`] && {
          subcomponentOf: annotations[`${prefix}/subcomponent-of`],
        }),
      },
    };

    const entities: Entity[] = [];
    if (systemEntity && this.validateEntityName(systemEntity)) {
      entities.push(systemEntity);
    }
    if (this.validateEntityName(componentEntity)) {
      entities.push(componentEntity);
    }
    // Add the API entity if it was created
    if (apiEntity) {
      entities.push(apiEntity);
    }
    return entities;
  }

  private async translateCrossplaneClaimToEntity(claim: any, clusterName: string, crdMapping: any): Promise<Entity[]> {
    // Extract CR values (needed for CRD mapping lookup with group|kind key)
    const [crGroup, crVersion] = claim.apiVersion.split('/');
    const crKind = claim.kind;

    // First, check if this is a valid claim by looking up its kind in the CRD mapping
    if (!crdMapping[`${crGroup}|${crKind}`]) {
      this.logger.debug(`No CRD mapping found for kind ${crKind} in group ${crGroup}, skipping claim processing`);
      return [];
    }
    const prefix = this.getAnnotationPrefix();
    const annotations = claim.metadata.annotations || {};

    const crPlural = crdMapping[`${crGroup}|${crKind}`] || pluralize(claim.kind.toLowerCase()); // Fetch plural from CRD mapping

    // Extract Composite values from `spec.resourceRef`
    const compositeRef = claim.spec?.resourceRef || {};
    const compositeKind = compositeRef.kind || '';
    const compositeName = compositeRef.name || '';
    const compositeGroup = compositeRef.apiVersion?.split('/')?.[0] || '';
    const compositeVersion = compositeRef.apiVersion?.split('/')?.[1] || '';
    const compositePlural = compositeKind ? crdMapping[`${compositeGroup}|${compositeKind}`] || '' : ''; // Fetch plural for composite kind
    const compositionData = claim.compositionData || {};
    const compositionName = compositionData.name || '';
    const compositionFunctions = compositionData.usedFunctions || [];

    // Add Crossplane claim annotations
    const crossplaneAnnotations = {
      [`${prefix}/claim-name`]: claim.metadata.name,
      [`${prefix}/claim-kind`]: crKind,
      [`${prefix}/claim-version`]: crVersion,
      [`${prefix}/claim-group`]: crGroup,
      [`${prefix}/claim-plural`]: crPlural,
      [`${prefix}/crossplane-resource`]: "true",
      [`${prefix}/composite-kind`]: compositeKind,
      [`${prefix}/composite-name`]: compositeName,
      [`${prefix}/composite-group`]: compositeGroup,
      [`${prefix}/composite-version`]: compositeVersion,
      [`${prefix}/composite-plural`]: compositePlural,
      [`${prefix}/composition-name`]: compositionName,
      [`${prefix}/composition-functions`]: compositionFunctions.join(','),
      'backstage.io/kubernetes-label-selector': `crossplane.io/claim-name=${claim.metadata.name},crossplane.io/claim-namespace=${claim.metadata.namespace},crossplane.io/composite=${compositeName}`
    };

    const resourceAnnotations = claim.metadata.annotations || {};
    const customAnnotations = this.extractCustomAnnotations(resourceAnnotations, clusterName);
    const customTags = this.extractCustomTags(claim.metadata);

    // Add ArgoCD app name if present
    const argoAnnotations = this.extractArgoAppName(resourceAnnotations);

    const systemNamespaceModel = this.config.getOptionalString('kubernetesIngestor.mappings.namespaceModel')?.toLowerCase() || 'default';
    let systemNamespaceValue = '';
    const normalizedClusterName = this.getNormalizedClusterName(clusterName);
    if (systemNamespaceModel === 'cluster') {
      systemNamespaceValue = normalizedClusterName;
    } else if (systemNamespaceModel === 'namespace') {
      systemNamespaceValue = claim.metadata.namespace || 'default';
    } else {
      systemNamespaceValue = 'default';
    }
    const systemNameModel = this.config.getOptionalString('kubernetesIngestor.mappings.systemModel')?.toLowerCase() || 'namespace';
    let systemNameValue = '';
    if (systemNameModel === 'cluster') {
      systemNameValue = normalizedClusterName;
    } else if (systemNameModel === 'namespace') {
      systemNameValue = claim.metadata.namespace || claim.metadata.name;
    } else if (systemNameModel === 'cluster-namespace') {
      if (claim.metadata.namespace) {
        systemNameValue = `${normalizedClusterName}-${claim.metadata.namespace}`;
      } else {
        systemNameValue = `${normalizedClusterName}`;
      }
    } else if (systemNameModel === 'none') {
      systemNameValue = '';
    } else {
      systemNameValue = 'default';
    }
    const systemReferencesNamespaceModel = this.config.getOptionalString('kubernetesIngestor.mappings.referencesNamespaceModel')?.toLowerCase() || 'default';
    let systemReferencesNamespaceValue = '';
    if (systemReferencesNamespaceModel === 'same') {
      systemReferencesNamespaceValue = systemNamespaceValue;
    } else if (systemReferencesNamespaceModel === 'default') {
      systemReferencesNamespaceValue = 'default';
    }
    const nameModel = this.config.getOptionalString('kubernetesIngestor.mappings.nameModel')?.toLowerCase() || 'name';
    let nameValue = '';
    if (nameModel === 'uid') {
      nameValue = claim.metadata.uid;
    } else if (nameModel === 'name-kind') {
      nameValue = `${claim.metadata.name}-${crKind.toLowerCase()}`;
    } else if (nameModel === 'name-cluster') {
      nameValue = `${claim.metadata.name}-${normalizedClusterName}`;
    } else if (nameModel === 'name-namespace') {
      nameValue = `${claim.metadata.name}-${claim.metadata.namespace}`;
    } else {
      nameValue = claim.metadata.name;
    }
    const titleModel = this.config.getOptionalString('kubernetesIngestor.mappings.titleModel')?.toLowerCase() || 'name';
    let titleValue = '';
    if (titleModel === 'name-cluster') {
      titleValue = `${claim.metadata.name}-${normalizedClusterName}`;
    } else if (titleModel === 'name-namespace') {
      titleValue = `${claim.metadata.name}-${claim.metadata.namespace}`;
    } else {
      titleValue = claim.metadata.name;
    }

    // Check if we should ingest as Resource instead of Component
    const ingestAsResources = this.config.getOptionalBoolean('kubernetesIngestor.crossplane.claims.ingestAsResources') ?? false;
    const entityKind = ingestAsResources ? 'Resource' : 'Component';

    // Determine the component name, title, namespace, and system for API entity creation
    const componentName = annotations[`${prefix}/name`] || nameValue;
    const componentTitle = annotations[`${prefix}/title`] || titleValue;
    const componentNamespace = annotations[`${prefix}/backstage-namespace`] || systemNamespaceValue;
    const componentOwner = await this.resolveOwnerWithInheritance(
      annotations,
      claim.metadata.namespace,
      clusterName,
      systemReferencesNamespaceValue,
      this.getDefaultOwner(),
    );
    const componentSystem = annotations[`${prefix}/system`]
      || (systemNameModel === 'none' ? undefined : `${systemReferencesNamespaceValue}/${systemNameValue}`);

    // Try to fetch API definition from annotations
    let apiEntity: Entity | undefined;
    let apiRef: string | undefined;
    
    if (entityKind === 'Component') {
      const apiResult = await this.fetchAndCreateApiEntity(
        annotations,
        componentName,
        componentTitle,
        componentNamespace,
        clusterName,
        claim.metadata.namespace || 'default',
        componentOwner,
        componentSystem,
      );
      
      if (apiResult) {
        apiEntity = apiResult.entity;
        apiRef = apiResult.ref;
      }
    }

    // Build providesApis list - combine existing annotation with auto-generated API
    let providesApis: string[] | undefined;
    if (entityKind === 'Component' && apiRef) {
      providesApis = [apiRef];
    }

    const entity: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: entityKind,
      metadata: {
        name: componentName,
        title: annotations[`${prefix}/title`] || titleValue,
        description: annotations[`${prefix}/description`] || `${crKind} ${claim.metadata.name} from ${claim.clusterName}`,
        tags: [`cluster:${normalizedClusterName}`, `kind:${crKind.toLowerCase()}`, ...customTags],
        namespace: componentNamespace,
        links: this.parseBackstageLinks(claim.metadata.annotations || {}),
        annotations: {
          ...Object.fromEntries(
            Object.entries(annotations).filter(([key]) => key !== `${prefix}/links`)
          ),
          [`${prefix}/component-type`]: 'crossplane-claim',
          ...(systemNameModel === 'cluster-namespace' || systemNamespaceModel === 'cluster' ? {
            'backstage.io/kubernetes-cluster': this.mapClusterName(clusterName),
          } : {}),
          ...(claim.metadata.namespace ? {
            'backstage.io/kubernetes-namespace': claim.metadata.namespace,
          } : {}),
          ...customAnnotations,
          ...argoAnnotations,
          ...crossplaneAnnotations,
        },
      },
      spec: {
        type: annotations[`${prefix}/component-type`] || claim.workloadType || 'crossplane-claim',
        lifecycle: annotations[`${prefix}/lifecycle`] || 'production',
        owner: componentOwner,
        ...(componentSystem ? { system: componentSystem } : {}),
        dependsOn: splitAnnotationValues(annotations[`${prefix}/dependsOn`]),
        ...(entityKind === 'Component' ? {
          providesApis: providesApis,
          consumesApis: [`${systemReferencesNamespaceValue}/${claim.kind}-${claim.apiVersion.split('/').join('--')}`],
        } : {}),
        ...(annotations[`${prefix}/subcomponent-of`] && {
          subcomponentOf: annotations[`${prefix}/subcomponent-of`],
        }),
      },
    };

    const entities: Entity[] = [];
    if (this.validateEntityName(entity)) {
      entities.push(entity);
    }
    // Add the API entity if it was created
    if (apiEntity) {
      entities.push(apiEntity);
    }
    return entities;
  }

  private async translateKROInstanceToEntity(instance: any, clusterName: string, rgdLookup: any): Promise<Entity[]> {
    // First, check if this is a valid KRO instance by looking up its kind in the RGD lookup
    const [group, version] = instance.apiVersion.split('/');
    const lookupKey = `${instance.kind}|${group}|${version}`;
    const lookupKeyLower = lookupKey.toLowerCase();
    const rgdData = rgdLookup[lookupKey] || rgdLookup[lookupKeyLower];
    if (!rgdData) {
      this.logger.debug(`No RGD lookup found for key ${lookupKey}, skipping KRO instance processing`);
      return [];
    }

    const prefix = this.getAnnotationPrefix();
    const annotations = instance.metadata.annotations || {};
    const rgdId = instance.metadata.labels['kro.run/resource-graph-definition-id'];

    // Extract RGD and CRD info from lookup data
    const rgd = rgdData.rgd;
    const crdSpec = rgdData.spec;
    
    // Generate CRD name from spec
    const crdName = crdSpec?.names?.plural ? `${crdSpec.names.plural}.${crdSpec.group}` : undefined;

    // Add KRO-specific annotations
    const kroAnnotations = {
      [`${prefix}/kro-rgd-name`]: rgd.metadata.name,
      [`${prefix}/kro-rgd-id`]: rgdId,
      [`${prefix}/kro-rgd-crd-name`]: crdName,
      [`${prefix}/kro-instance-uid`]: instance.metadata?.uid,
      [`${prefix}/kro-instance-namespace`]: instance.metadata?.namespace,
      [`${prefix}/kro-instance-name`]: instance.metadata?.name,
      [`${prefix}/kro-sub-resources`]: (rgd.spec?.resources || []).map((r: any) => {
        if (!r.template) return null;
        const apiVersion = r.template.apiVersion.toLowerCase();
        const kind = r.template.kind.toLowerCase();
        return `${apiVersion}:${kind}`;
      }).filter(Boolean).join(','),
      [`${prefix}/component-type`]: 'kro-instance',
    };

    const resourceAnnotations = instance.metadata.annotations || {};
    const customAnnotations = this.extractCustomAnnotations(resourceAnnotations, clusterName);
    const customTags = this.extractCustomTags(instance.metadata);

    // Add ArgoCD app name if present
    const argoAnnotations = this.extractArgoAppName(resourceAnnotations);

    const systemNamespaceModel = this.config.getOptionalString('kubernetesIngestor.mappings.namespaceModel')?.toLowerCase() || 'default';
    let systemNamespaceValue = '';
    const normalizedClusterName = this.getNormalizedClusterName(clusterName);
    if (systemNamespaceModel === 'cluster') {
      systemNamespaceValue = normalizedClusterName;
    } else if (systemNamespaceModel === 'namespace') {
      systemNamespaceValue = instance.metadata.namespace || 'default';
    } else {
      systemNamespaceValue = 'default';
    }
    const systemNameModel = this.config.getOptionalString('kubernetesIngestor.mappings.systemModel')?.toLowerCase() || 'namespace';
    let systemNameValue = '';
    if (systemNameModel === 'cluster') {
      systemNameValue = normalizedClusterName;
    } else if (systemNameModel === 'namespace') {
      systemNameValue = instance.metadata.namespace || instance.metadata.name;
    } else if (systemNameModel === 'cluster-namespace') {
      if (instance.metadata.namespace) {
        systemNameValue = `${normalizedClusterName}-${instance.metadata.namespace}`;
      } else {
        systemNameValue = `${normalizedClusterName}`;
      }
    } else if (systemNameModel === 'none') {
      systemNameValue = '';
    } else {
      systemNameValue = 'default';
    }
    const systemReferencesNamespaceModel = this.config.getOptionalString('kubernetesIngestor.mappings.referencesNamespaceModel')?.toLowerCase() || 'default';
    let systemReferencesNamespaceValue = '';
    if (systemReferencesNamespaceModel === 'same') {
      systemReferencesNamespaceValue = systemNamespaceValue;
    } else if (systemReferencesNamespaceModel === 'default') {
      systemReferencesNamespaceValue = 'default';
    }
    const nameModel = this.config.getOptionalString('kubernetesIngestor.mappings.nameModel')?.toLowerCase() || 'name';
    let nameValue = '';
    if (nameModel === 'uid') {
      nameValue = instance.metadata.uid;
    } else if (nameModel === 'name-kind') {
      nameValue = `${instance.metadata.name}-${instance.kind?.toLowerCase()}`;
    } else if (nameModel === 'name-cluster') {
      nameValue = `${instance.metadata.name}-${normalizedClusterName}`;
    } else if (nameModel === 'name-namespace') {
      nameValue = `${instance.metadata.name}-${instance.metadata.namespace}`;
    } else {
      nameValue = instance.metadata.name;
    }
    const titleModel = this.config.getOptionalString('kubernetesIngestor.mappings.titleModel')?.toLowerCase() || 'name';
    let titleValue = '';
    if (titleModel === 'name-cluster') {
      titleValue = `${instance.metadata.name}-${normalizedClusterName}`;
    } else if (titleModel === 'name-namespace') {
      titleValue = `${instance.metadata.name}-${instance.metadata.namespace}`;
    } else {
      titleValue = instance.metadata.name;
    }

    // Check if we should ingest as Resource instead of Component
    const ingestAsResources = this.config.getOptionalBoolean('kubernetesIngestor.kro.instances.ingestAsResources') ?? false;
    const entityKind = ingestAsResources ? 'Resource' : 'Component';

    // Determine the component name, title, namespace, and system for API entity creation
    const componentName = annotations[`${prefix}/name`] || nameValue;
    const componentTitle = annotations[`${prefix}/title`] || titleValue;
    const componentNamespace = annotations[`${prefix}/backstage-namespace`] || systemNamespaceValue;
    const componentOwner = await this.resolveOwnerWithInheritance(
      annotations,
      instance.metadata.namespace,
      clusterName,
      systemReferencesNamespaceValue,
      this.getDefaultOwner(),
    );
    const componentSystem = annotations[`${prefix}/system`]
      || (systemNameModel === 'none' ? undefined : `${systemReferencesNamespaceValue}/${systemNameValue}`);

    // Try to fetch API definition from annotations
    let apiEntity: Entity | undefined;
    let apiRef: string | undefined;
    
    if (entityKind === 'Component') {
      const apiResult = await this.fetchAndCreateApiEntity(
        annotations,
        componentName,
        componentTitle,
        componentNamespace,
        clusterName,
        instance.metadata.namespace || 'default',
        componentOwner,
        componentSystem,
      );
      
      if (apiResult) {
        apiEntity = apiResult.entity;
        apiRef = apiResult.ref;
      }
    }

    // Build providesApis list
    let providesApis: string[] | undefined;
    if (entityKind === 'Component' && apiRef) {
      providesApis = [apiRef];
    }

    const entity: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: entityKind,
      metadata: {
        name: componentName,
        title: annotations[`${prefix}/title`] || titleValue,
        description: annotations[`${prefix}/description`] || `${instance.kind} ${instance.metadata.name} from ${instance.clusterName}`,
        tags: [`cluster:${normalizedClusterName}`, `kind:${instance.kind?.toLowerCase()}`, ...customTags],
        namespace: componentNamespace,
        links: this.parseBackstageLinks(instance.metadata.annotations || {}),
        annotations: {
          ...Object.fromEntries(
            Object.entries(annotations).filter(([key]) => key !== `${prefix}/links`)
          ),
          ...(systemNameModel === 'cluster-namespace' || systemNamespaceModel === 'cluster' ? {
            'backstage.io/kubernetes-cluster': this.mapClusterName(clusterName),
          } : {}),
          ...(instance.metadata.namespace ? {
            'backstage.io/kubernetes-namespace': instance.metadata.namespace,
          } : {}),
          ...customAnnotations,
          ...argoAnnotations,
          ...kroAnnotations,
        },
      },
      spec: {
        type: annotations[`${prefix}/component-type`] || instance.workloadType || 'kro-instance',
        lifecycle: annotations[`${prefix}/lifecycle`] || 'production',
        owner: componentOwner,
        ...(componentSystem ? { system: componentSystem } : {}),
        dependsOn: splitAnnotationValues(annotations[`${prefix}/dependsOn`]),
        ...(entityKind === 'Component' ? {
          providesApis: providesApis,
          consumesApis: [`${systemReferencesNamespaceValue}/${instance.kind}-${instance.apiVersion.split('/').join('--')}`],
        } : {}),
        ...(annotations[`${prefix}/subcomponent-of`] && {
          subcomponentOf: annotations[`${prefix}/subcomponent-of`],
        }),
      },
    };

    const entities: Entity[] = [];
    if (this.validateEntityName(entity)) {
      entities.push(entity);
    }
    // Add the API entity if it was created
    if (apiEntity) {
      entities.push(apiEntity);
    }
    return entities;
  }

  private async translateCrossplaneCompositeToEntity(xr: any, clusterName: string, compositeKindLookup: any): Promise<Entity[]> {
    // First, check if this is a valid composite by looking up its kind in the composite kind lookup
    const [group, version] = xr.apiVersion.split('/');
    const lookupKey = `${xr.kind}|${group}|${version}`;
    const lookupKeyLower = lookupKey.toLowerCase();
    if (!compositeKindLookup[lookupKey] && !compositeKindLookup[lookupKeyLower]) {
      this.logger.debug(`No composite kind lookup found for key ${lookupKey}, skipping composite processing`);
      return [];
    }
    const annotations = xr.metadata.annotations || {};
    const prefix = this.getAnnotationPrefix();
    const kind = xr.kind;
    const scope = compositeKindLookup[lookupKey]?.scope || compositeKindLookup[lookupKeyLower]?.scope;
    const crossplaneVersion = 'v2';
    const plural = compositeKindLookup[lookupKey]?.spec?.names?.plural || compositeKindLookup[lookupKeyLower]?.spec?.names?.plural;
    const compositionName = xr.spec?.crossplane?.compositionRef?.name || '';
    const compositionData = xr.compositionData || {};
    const compositionFunctions = compositionData.usedFunctions || [];

    // Add Crossplane annotations
    const crossplaneAnnotations: Record<string, string> = {
      [`${prefix}/crossplane-version`]: crossplaneVersion,
      [`${prefix}/crossplane-scope`]: scope,
      [`${prefix}/composite-kind`]: kind,
      [`${prefix}/composite-name`]: xr.metadata.name,
      [`${prefix}/composite-namespace`]: xr.metadata.namespace || 'default',
      [`${prefix}/composite-group`]: group,
      [`${prefix}/composite-version`]: version,
      [`${prefix}/composite-plural`]: plural,
      [`${prefix}/composition-name`]: compositionName,
      [`${prefix}/crossplane-resource`]: 'true',
      [`${prefix}/component-type`]: 'crossplane-xr',
      'backstage.io/kubernetes-label-selector': `crossplane.io/composite=${xr.metadata.name}`,
    };

    // Add composition-functions annotation if present
    if (compositionFunctions.length > 0) {
      crossplaneAnnotations[`${prefix}/composition-functions`] = compositionFunctions.join(',');
    }

    const resourceAnnotations = xr.metadata.annotations || {};
    const customAnnotations = this.extractCustomAnnotations(resourceAnnotations, clusterName);
    const customTags = this.extractCustomTags(xr.metadata);

    // Add ArgoCD app name if present
    const argoAnnotations = this.extractArgoAppName(resourceAnnotations);

    const systemNamespaceModel = this.config.getOptionalString('kubernetesIngestor.mappings.namespaceModel')?.toLowerCase() || 'default';
    let systemNamespaceValue = '';
    const normalizedClusterName = this.getNormalizedClusterName(clusterName);
    if (systemNamespaceModel === 'cluster') {
      systemNamespaceValue = normalizedClusterName;
    } else if (systemNamespaceModel === 'namespace') {
      systemNamespaceValue = xr.metadata.namespace || 'default';
    } else {
      systemNamespaceValue = 'default';
    }
    const systemNameModel = this.config.getOptionalString('kubernetesIngestor.mappings.systemModel')?.toLowerCase() || 'namespace';
    let systemNameValue = '';
    if (systemNameModel === 'cluster') {
      systemNameValue = normalizedClusterName;
    } else if (systemNameModel === 'namespace') {
      systemNameValue = xr.metadata.namespace || xr.metadata.name;
    } else if (systemNameModel === 'cluster-namespace') {
      if (xr.metadata.namespace) {
        systemNameValue = `${normalizedClusterName}-${xr.metadata.namespace}`;
      } else {
        systemNameValue = `${normalizedClusterName}`;
      }
    } else if (systemNameModel === 'none') {
      systemNameValue = '';
    } else {
      systemNameValue = 'default';
    }
    const systemReferencesNamespaceModel = this.config.getOptionalString('kubernetesIngestor.mappings.referencesNamespaceModel')?.toLowerCase() || 'default';
    let systemReferencesNamespaceValue = '';
    if (systemReferencesNamespaceModel === 'same') {
      systemReferencesNamespaceValue = systemNamespaceValue;
    } else if (systemReferencesNamespaceModel === 'default') {
      systemReferencesNamespaceValue = 'default';
    }
    const nameModel = this.config.getOptionalString('kubernetesIngestor.mappings.nameModel')?.toLowerCase() || 'name';
    let nameValue = '';
    if (nameModel === 'uid') {
      nameValue = xr.metadata.uid;
    } else if (nameModel === 'name-kind') {
      nameValue = `${xr.metadata.name}-${kind.toLowerCase()}`;
    } else if (nameModel === 'name-cluster') {
      nameValue = `${xr.metadata.name}-${normalizedClusterName}`;
    } else if (nameModel === 'name-namespace') {
      nameValue = `${xr.metadata.name}-${xr.metadata.namespace || 'default'}`;
    } else {
      nameValue = xr.metadata.name;
    }
    const titleModel = this.config.getOptionalString('kubernetesIngestor.mappings.titleModel')?.toLowerCase() || 'name';
    let titleValue = '';
    if (titleModel === 'name-cluster') {
      titleValue = `${xr.metadata.name}-${normalizedClusterName}`;
    } else if (titleModel === 'name-namespace') {
      titleValue = `${xr.metadata.name}-${xr.metadata.namespace || 'default'}`;
    } else {
      titleValue = xr.metadata.name;
    }

    // Check if we should ingest as Resource instead of Component (uses same config as claims)
    const ingestAsResources = this.config.getOptionalBoolean('kubernetesIngestor.crossplane.claims.ingestAsResources') ?? false;
    const entityKind = ingestAsResources ? 'Resource' : 'Component';

    // Determine the component name, title, namespace, and system for API entity creation
    const componentName = annotations[`${prefix}/name`] || nameValue;
    const componentTitle = annotations[`${prefix}/title`] || titleValue;
    const componentNamespace = annotations[`${prefix}/backstage-namespace`] || systemNamespaceValue;
    const componentOwner = await this.resolveOwnerWithInheritance(
      annotations,
      xr.metadata.namespace,
      clusterName,
      systemReferencesNamespaceValue,
      this.getDefaultOwner(),
    );
    const componentSystem = annotations[`${prefix}/system`]
      || (systemNameModel === 'none' ? undefined : `${systemReferencesNamespaceValue}/${systemNameValue}`);

    // Try to fetch API definition from annotations
    let apiEntity: Entity | undefined;
    let apiRef: string | undefined;
    
    if (entityKind === 'Component') {
      const apiResult = await this.fetchAndCreateApiEntity(
        annotations,
        componentName,
        componentTitle,
        componentNamespace,
        clusterName,
        xr.metadata.namespace || 'default',
        componentOwner,
        componentSystem,
      );
      
      if (apiResult) {
        apiEntity = apiResult.entity;
        apiRef = apiResult.ref;
      }
    }

    // Build providesApis list
    let providesApis: string[] | undefined;
    if (entityKind === 'Component' && apiRef) {
      providesApis = [apiRef];
    }

    const entity: Entity = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: entityKind,
      metadata: {
        name: componentName,
        title: annotations[`${prefix}/title`] || titleValue,
        description: annotations[`${prefix}/description`] || `${kind} ${xr.metadata.name} from ${xr.clusterName}`,
        tags: [`cluster:${normalizedClusterName}`, `kind:${kind.toLowerCase()}`, ...customTags],
        namespace: componentNamespace,
        links: this.parseBackstageLinks(xr.metadata.annotations || {}),
        annotations: {
          ...Object.fromEntries(
            Object.entries(annotations).filter(([key]) => key !== `${prefix}/links`)
          ),
          'backstage.io/kubernetes-cluster': this.mapClusterName(clusterName),
          ...(xr.metadata.namespace ? {
            'backstage.io/kubernetes-namespace': xr.metadata.namespace,
          } : {}),
          ...customAnnotations,
          ...argoAnnotations,
          ...crossplaneAnnotations,
        },
      },
      spec: {
        type: annotations[`${prefix}/component-type`] || xr.workloadType || 'crossplane-xr',
        lifecycle: annotations[`${prefix}/lifecycle`] || 'production',
        owner: componentOwner,
        ...(componentSystem ? { system: componentSystem } : {}),
        dependsOn: splitAnnotationValues(annotations[`${prefix}/dependsOn`]),
        ...(entityKind === 'Component' ? {
          providesApis: providesApis,
          consumesApis: [`${systemReferencesNamespaceValue}/${xr.kind}-${xr.apiVersion.split('/').join('--')}`],
        } : {}),
        ...(annotations[`${prefix}/subcomponent-of`] && {
          subcomponentOf: annotations[`${prefix}/subcomponent-of`],
        }),
      },
    };

    const entities: Entity[] = [];
    if (this.validateEntityName(entity)) {
      entities.push(entity);
    }
    // Add the API entity if it was created
    if (apiEntity) {
      entities.push(apiEntity);
    }
    return entities;
  }

  /**
   * Fetches namespace annotations for owner inheritance.
   * Returns the namespace resource annotations if found, null otherwise.
   */
  private async fetchNamespaceAnnotations(
    namespaceName: string,
    clusterName: string,
  ): Promise<Record<string, string> | null> {
    const cacheKey = `${clusterName}/${namespaceName}`;
    const cached = this.namespaceAnnotationsCache.get(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    const promise = (async (): Promise<Record<string, string> | null> => {
      try {
        // Namespaces are in the core API, so we use /api/v1/ instead of /apis/
        const namespace = await this.resourceFetcher.proxyKubernetesRequest(clusterName, {
          path: `/api/v1/namespaces/${namespaceName}`,
        });
        return namespace?.metadata?.annotations || null;
      } catch (error) {
        this.logger.debug(
          `Failed to fetch namespace ${namespaceName} from cluster ${clusterName} for owner inheritance: ${error}`,
        );
        return null;
      }
    })();

    this.namespaceAnnotationsCache.set(cacheKey, promise);
    return promise;
  }

  /**
   * Resolves owner with namespace inheritance support.
   * Precedence: Workload annotation > Namespace annotation > Plugin default owner
   */
  private async resolveOwnerWithInheritance(
    workloadAnnotations: Record<string, string>,
    namespaceName: string | undefined,
    clusterName: string,
    namespacePrefix: string,
    defaultOwner: string,
  ): Promise<string> {
    const prefix = this.getAnnotationPrefix();
    const ownerKey = `${prefix}/owner`;

    // First check: Workload annotation (highest priority)
    if (workloadAnnotations[ownerKey]) {
      return resolveOwnerRef(workloadAnnotations[ownerKey], namespacePrefix, defaultOwner);
    }

    // Second check: Namespace annotation (if inheritance is enabled and resource is namespaced)
    const inheritOwnerFromNamespace = this.config.getOptionalBoolean('kubernetesIngestor.inheritOwnerFromNamespace') ?? false;
    if (inheritOwnerFromNamespace && namespaceName) {
      const namespaceAnnotations = await this.fetchNamespaceAnnotations(namespaceName, clusterName);
      if (namespaceAnnotations?.[ownerKey]) {
        return resolveOwnerRef(namespaceAnnotations[ownerKey], namespacePrefix, defaultOwner);
      }
    }

    // Third check: Plugin default owner (lowest priority)
    return resolveOwnerRef(undefined, namespacePrefix, defaultOwner);
  }

  private extractCustomAnnotations(annotations: Record<string, string>, clusterName: string): Record<string, string> {
    const prefix = this.getAnnotationPrefix();
    const customAnnotationsKey = `${prefix}/component-annotations`;
    const defaultAnnotations: Record<string, string> = {
      'backstage.io/managed-by-location': `cluster origin: ${clusterName}`,
      'backstage.io/managed-by-origin-location': `cluster origin: ${clusterName}`,
    };

    if (!annotations[customAnnotationsKey]) {
      return defaultAnnotations;
    }

    const customAnnotations = (splitAnnotationValues(annotations[customAnnotationsKey]) || []).reduce((acc, pair) => {
      const separatorIndex = pair.indexOf('=');
      if (separatorIndex !== -1) {
        const key = pair.substring(0, separatorIndex).trim();
        const value = pair.substring(separatorIndex + 1).trim();
        if (key && value) {
          acc[key] = value;
        }
      }
      return acc;
    }, defaultAnnotations);
    
    return customAnnotations;
  }

  private extractCustomTags(metadata: any): string[] {
    const prefix = this.getAnnotationPrefix();
    const annotations = metadata.annotations || {};
    const tagsKey = `${prefix}/backstage-tags`;
    const sanitize = (s: string) => s.toLowerCase()
      .replace(/[^a-z0-9+#]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (!annotations[tagsKey]) return [];

    const parsed = (splitAnnotationValues(annotations[tagsKey]) || []).reduce((acc: Record<string, string>, pair) => {
      const separatorIndex = pair.indexOf(':');
      if (separatorIndex !== -1) {
        const key = pair.substring(0, separatorIndex).trim();
        const value = pair.substring(separatorIndex + 1).trim();
        if (key && value) acc[key] = value;
      }
      return acc;
    }, {});

    return Object.entries(parsed)
      .map(([k, v]) => {
        const sanitizedKey = sanitize(k);
        const sanitizedValue = sanitize(v);
        if (!sanitizedKey || !sanitizedValue) return '';
        return `${sanitizedKey}:${sanitizedValue}`
          .substring(0, 63)
          .replace(/-+$/g, '');
      })
      .filter((tag): tag is string => Boolean(tag && tag.includes(':')));
  }

  private getAnnotationPrefix(): string {
    return this.config.getOptionalString('kubernetesIngestor.annotationPrefix') || 'terasky.backstage.io';
  }

  private getDefaultOwner(): string {
    return this.config.getOptionalString('kubernetesIngestor.defaultOwner') || 'kubernetes-auto-ingested';
  }

  private extractArgoAppName(annotations: Record<string, string>): Record<string, string> {
    const argoIntegrationEnabled = this.config.getOptionalBoolean('kubernetesIngestor.argoIntegration') ?? true;
    
    if (!argoIntegrationEnabled) {
      return {};
    }

    const trackingId = annotations['argocd.argoproj.io/tracking-id'];
    if (!trackingId) {
      return {};
    }

    // Extract the first segment before the first ':'
    const appName = trackingId.split(':')[0];
    if (!appName) {
      return {};
    }

    return {
      'argocd/app-name': appName,
    };
  }

  private findCommonLabels(resource: any): string | null {
    const highLevelLabels = resource.metadata.labels || {};
    const podLabels = resource.spec?.template?.metadata?.labels || {};

    const commonLabels = Object.keys(highLevelLabels).filter(label => podLabels[label]);
    if (commonLabels.length > 0) {
      return commonLabels.map(label => `${label}=${highLevelLabels[label]}`).join(',');
    } else if (Object.keys(highLevelLabels).length > 0) {
      return Object.keys(highLevelLabels).map(label => `${label}=${highLevelLabels[label]}`).join(',');
    }

    return null;
  }

  /**
   * Creates an API entity from a fetched API definition.
   * @param componentName The name of the component that provides this API
   * @param componentTitle The title of the component (used for API title)
   * @param componentNamespace The namespace of the component
   * @param clusterName The cluster where the resource is located
   * @param definition The API definition in YAML format, or a URL if useTextReference is true
   * @param owner The owner of the API entity
   * @param system The system that this API belongs to (same as the component's system)
   * @param useTextReference If true, use Backstage's $text directive to reference the URL instead of embedding content
   * @returns The API entity or undefined if creation fails
   */
  private createApiEntity(
    componentName: string,
    componentTitle: string,
    componentNamespace: string,
    clusterName: string,
    definition: string,
    owner: string,
    system: string | undefined,
    useTextReference: boolean = false,
  ): Entity | undefined {
    try {
      const prefix = this.getAnnotationPrefix();
      
      // Determine the definition value - either embedded content or $text reference
      const definitionValue = useTextReference 
        ? { $text: definition }
        : definition;
      
      const apiEntity: Entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'API',
        metadata: {
          name: componentName,
          namespace: componentNamespace,
          title: `${componentTitle} API`,
          description: `API provided by ${componentTitle}`,
          annotations: {
            'backstage.io/managed-by-location': `cluster origin: ${clusterName}`,
            'backstage.io/managed-by-origin-location': `cluster origin: ${clusterName}`,
            [`${prefix}/auto-generated-api`]: 'true',
          },
          tags: [`cluster:${this.getNormalizedClusterName(clusterName)}`],
        },
        spec: {
          type: 'openapi',
          lifecycle: 'production',
          owner: owner,
          ...(system ? { system } : {}),
          definition: definitionValue,
        },
      };

      if (this.validateEntityName(apiEntity)) {
        return apiEntity;
      }
      return undefined;
    } catch (error) {
      this.logger.warn(`Failed to create API entity for ${componentName}: ${error}`);
      return undefined;
    }
  }

  /**
   * Fetches and creates an API entity from resource annotations if available.
   * @param annotations The resource annotations
   * @param componentName The name of the component
   * @param componentTitle The title of the component (used for API title)
   * @param componentNamespace The namespace of the component
   * @param clusterName The cluster where the resource is located
   * @param defaultNamespace The default namespace for resource refs
   * @param owner The owner of the API entity
   * @param system The system that this API belongs to (same as the component's system)
   * @returns The API entity and reference, or null if no API annotations or fetch failed
   */
  private async fetchAndCreateApiEntity(
    annotations: Record<string, string>,
    componentName: string,
    componentTitle: string,
    componentNamespace: string,
    clusterName: string,
    defaultNamespace: string,
    owner: string,
    system: string | undefined,
  ): Promise<{ entity: Entity; ref: string } | null> {
    try {
      const result = await this.apiDefinitionFetcher.fetchApiFromAnnotations(
        annotations,
        clusterName,
        defaultNamespace,
      );

      if (!result) {
        // No API annotations present
        return null;
      }

      if (!result.success) {
        this.logger.warn(
          `Failed to fetch API definition for ${componentName}: ${result.error}`,
        );
        return null;
      }

      const apiEntity = this.createApiEntity(
        componentName,
        componentTitle,
        componentNamespace,
        clusterName,
        result.definition!,
        owner,
        system,
        result.useTextReference ?? false,
      );

      if (apiEntity) {
        const apiRef = componentNamespace === 'default' 
          ? componentName 
          : `${componentNamespace}/${componentName}`;
        return { entity: apiEntity, ref: apiRef };
      }

      return null;
    } catch (error) {
      this.logger.warn(`Error processing API annotations for ${componentName}: ${error}`);
      return null;
    }
  }

  private parseBackstageLinks(annotations: Record<string, string>): BackstageLink[] {
    const prefix = this.getAnnotationPrefix();
    const linksAnnotation = annotations[`${prefix}/links`];
    if (!linksAnnotation) {
      return [];
    }

    try {
      const linksArray = JSON.parse(linksAnnotation) as BackstageLink[];
      this.logger.debug(`Parsed ${prefix}/links: ${JSON.stringify(linksArray)}`);

      return linksArray.map((link: BackstageLink) => ({
        url: link.url,
        title: link.title,
        icon: link.icon,
        type: link.type
      }));
    } catch (error) {
      this.logger.warn(`Failed to parse ${prefix}/links annotation: ${error}`)
      this.logger.warn(`Raw annotation value: ${linksAnnotation}`)
      return [];
    }
  }
}
