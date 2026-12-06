import { Config } from '@backstage/config';
import { LoggerService } from '@backstage/backend-plugin-api';
import { DefaultKubernetesResourceFetcher } from '../services';
import { ClusterFetchResult, isForbidden } from './fetchResult';
import { Logger } from 'winston';

export class RGDDataProvider {
  private readonly logger: Logger;

  constructor(
    private readonly resourceFetcher: DefaultKubernetesResourceFetcher,
    private readonly config: Config,
    logger: LoggerService,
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


  async fetchRGDObjects(): Promise<any[]> {
    return (await this.fetchRGDObjectsWithStatus()).objects;
  }

  /** Like fetchRGDObjects, and reports whether every cluster was read. */
  async fetchRGDObjectsWithStatus(): Promise<ClusterFetchResult> {
    let complete = true;
    const forbidden = new Set<string>();
    try {
      // Check if KRO is enabled
      const isKROEnabled = this.config.getOptionalBoolean('kubernetesIngestor.kro.enabled') ?? false;
      if (!isKROEnabled) {
        this.logger.debug('KRO integration is disabled');
        return { objects: [], complete: true, forbiddenClusters: [] };
      }

      // Get allowed clusters from config or discover them
      const allowedClusters = this.config.getOptionalStringArray('kubernetesIngestor.allowedClusterNames');
      let clusters: string[] = [];
      
      if (allowedClusters) {
        clusters = allowedClusters;
      } else {
        try {
          clusters = await this.resourceFetcher.getClusters();
        } catch (error) {
          this.logger.error('Failed to discover clusters:', error instanceof Error ? error : { error: String(error) });
          return { objects: [], complete: false, forbiddenClusters: [] };
        }
      }

      if (clusters.length === 0) {
        this.logger.warn('No clusters found.');
        return { objects: [], complete: false, forbiddenClusters: [] };
      }

      const allFetchedObjects: any[] = [];
      const rgdMap = new Map<string, any>();

      for (const clusterName of clusters) {
        try {
          // Fetch RGDs from the cluster
          const rgds = await this.resourceFetcher.fetchResources({
            clusterName,
            resourcePath: 'kro.run/v1alpha1/resourcegraphdefinitions',
          });

          // Process each RGD
          for (const rgd of rgds as any[]) {
            if (rgd.status?.state !== 'Active') {
              this.logger.debug(`Skipping inactive RGD ${rgd.metadata.name}`);
              continue;
            }

            // Fetch the CRD for this RGD
            const crds = await this.resourceFetcher.fetchResources({
              clusterName,
              resourcePath: 'apiextensions.k8s.io/v1/customresourcedefinitions',
              query: {
                labelSelector: `kro.run/resource-graph-definition-id=${rgd.metadata.uid}`,
              },
            });

            if (crds.length === 0) {
              this.logger.warn(`No CRD found for RGD ${rgd.metadata.name}`);
              continue;
            }

            // Add cluster info and CRD to the RGD object
            const enrichedRGD = {
              ...rgd as Record<string, unknown>,
              clusterName,
              clusterEndpoint: clusterName,
              generatedCRD: crds[0],
              clusterDetails: [{
                name: clusterName,
                url: clusterName,
              }],
            };

            allFetchedObjects.push(enrichedRGD);
          }
        } catch (error: any) {
          // Covers both the RGD list and the per-RGD CRD lookups: a failure in
          // either leaves this cluster's RGDs partially read.
          if (isForbidden(error)) forbidden.add(clusterName);
          else complete = false;
          if (error?.message?.includes('403') || error?.message?.includes('Forbidden')) {
            this.logger.warn(`Cluster ${clusterName}: permission denied accessing KRO APIs. Verify the service account has read access to kro.run resources.`);
          } else {
            this.logger.warn(`Failed to fetch RGDs for cluster ${clusterName}: ${error}`);
          }
        }
      }

      // Now process all RGDs together
      allFetchedObjects.forEach(rgd => {
        const rgdName = rgd.metadata.name;
        if (!rgdMap.has(rgdName)) {
          rgdMap.set(rgdName, {
            ...rgd,
            clusters: [rgd.clusterName],
            clusterDetails: [...rgd.clusterDetails],
          });
        } else {
          const existingRgd = rgdMap.get(rgdName);
          if (!existingRgd.clusters.includes(rgd.clusterName)) {
            existingRgd.clusters.push(rgd.clusterName);
            existingRgd.clusterDetails.push(...rgd.clusterDetails);
          }
        }
      });

      return { objects: Array.from(rgdMap.values()), complete, forbiddenClusters: [...forbidden] };
    } catch (error) {
      this.logger.error('Error fetching RGD objects:', error as Error);
      return { objects: [], complete: false, forbiddenClusters: [] };
    }
  }

  async buildRGDLookup(): Promise<Record<string, any>> {
    return (await this.buildRGDLookupWithStatus()).lookup;
  }

  /**
   * The RGD instance-kind lookup, plus whether every cluster's RGDs were read
   * and which clusters answered 403. A partial lookup misses the kinds of
   * RGDs that exist only on an unread or forbidden cluster.
   */
  async buildRGDLookupWithStatus(): Promise<{
    lookup: Record<string, any>;
    complete: boolean;
    forbiddenClusters: string[];
  }> {
    const result = await this.fetchRGDObjectsWithStatus();
    return {
      lookup: this.lookupFromRGDs(result.objects),
      complete: result.complete,
      forbiddenClusters: result.forbiddenClusters,
    };
  }

  private lookupFromRGDs(rgds: any[]): Record<string, any> {
    const lookup: Record<string, any> = {};

    rgds.forEach(rgd => {
      if (rgd.generatedCRD) {
        const crd = rgd.generatedCRD;
        const kind = crd.spec.names.kind;
        const group = crd.spec.group;
        crd.spec.versions.forEach((version: any) => {
          const key = `${kind}|${group}|${version.name}`;
          const value = {
            rgd,
            scope: crd.spec.scope,
            spec: crd.spec,
          };
          lookup[key] = value;
          lookup[key.toLowerCase()] = value;
        });
      }
    });

    return lookup;
  }
}
