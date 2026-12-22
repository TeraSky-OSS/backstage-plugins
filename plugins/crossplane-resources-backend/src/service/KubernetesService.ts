import {
  LoggerService,
  DiscoveryService,
  AuthService,
  BackstageCredentials,
} from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import {
  CrossplaneResource,
  CrossplaneResourceTableRow,
  GetResourcesRequest,
  GetEventsRequest,
  GetResourceGraphRequest,
  GetV2ResourceGraphRequest,
  CrossplaneResourceListResponse,
  CrossplaneEventsResponse,
  CrossplaneResourceGraphResponse,
  ManagedResourceDefinition,
  ManagedResourceDefinitionListResponse,
} from '@terasky/backstage-plugin-crossplane-common';
import fetch from 'node-fetch';
import pluralize from 'pluralize';
import { k8sPath } from './k8sPath';

/** Matches core API paths for one Secret or a list of Secrets. */
const SECRET_PATH = /^\/api\/v1\/(namespaces\/[^/]+\/)?secrets(\/|$)/i;

export class KubernetesService {
  constructor(
    private readonly logger: LoggerService,
    private readonly discovery: DiscoveryService,
    private readonly auth: AuthService,
  ) {}

  private async proxyKubernetesRequest(
    credentials: BackstageCredentials,
    clusterName: string,
    path: string,
  ) {
    // Crossplane never needs core Secrets, and returning them would hand out
    // credentials. This check covers every read, including resources that a
    // claim or composite references.
    if (SECRET_PATH.test(path.split('?')[0])) {
      throw new InputError('Reading Secrets is not supported');
    }

    // Forward the caller's identity so that the Kubernetes backend applies
    // the kubernetes.proxy permission to the user, not to this plugin.
    const baseUrl = await this.discovery.getBaseUrl('kubernetes');
    const { token } = await this.auth.getPluginRequestToken({
      onBehalfOf: credentials,
      targetPluginId: 'kubernetes',
    });

    this.logger.info(`Making Kubernetes request to: ${path}`);
    const response = await fetch(`${baseUrl}/proxy${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Backstage-Kubernetes-Cluster': clusterName,
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch Kubernetes resources: ${response.statusText}`);
    }

    return await response.json();
  }

  private getApiGroup(apiVersion?: string): string {
    if (!apiVersion) return 'Unknown';
    
    if (apiVersion.includes('/')) {
      const [group] = apiVersion.split('/');
      return group;
    } 
      return apiVersion === 'v1' ? 'core' : apiVersion;
    
  }

  async getResources(
    request: GetResourcesRequest,
    credentials: BackstageCredentials,
  ): Promise<CrossplaneResourceListResponse> {
      const {
        clusterName,
        namespace,
        group,
        version,
        plural,
        name,
        kind,
      } = request;

    const resources: CrossplaneResourceTableRow[] = [];
    const supportingResources: CrossplaneResource[] = [];

    try {
      // Fetch the resource
      let url: string;
      // Special handling for V1 composite resources - they are always cluster-scoped
      if (kind?.startsWith('Composite') || kind?.endsWith('Composite')) {
        url = k8sPath`/apis/${group}/${version}/${plural}/${name}`;
      } else if (!group || group === 'v1') {
        if (namespace) {
          url = k8sPath`/api/v1/namespaces/${namespace}/${plural}/${name}`;
        } else {
          url = k8sPath`/api/v1/${plural}/${name}`;
        }
      } else {
        // Other API groups
        if (namespace) {
          url = k8sPath`/apis/${group}/${version}/namespaces/${namespace}/${plural}/${name}`;
        } else {
          url = k8sPath`/apis/${group}/${version}/${plural}/${name}`;
        }
      }

      const resource = await this.proxyKubernetesRequest(credentials, clusterName, url);
      this.logger.info('Fetched resource:', resource);

      // Determine resource type based on kind and spec
      let type: 'Claim' | 'Resource' | 'XRD';
      if (resource.kind?.endsWith('Claim')) {
        type = 'Claim';
      } else if (resource.kind === 'CompositeResourceDefinition') {
        type = 'XRD';
      } else {
        type = 'Resource';
      }

      resources.push({
        type,
        name: resource.metadata?.name || 'Unknown',
        namespace: resource.metadata?.namespace,
        group: this.getApiGroup(resource.apiVersion),
        kind: resource.kind || 'Unknown',
        status: {
          ready: resource.status?.conditions?.find((c: any) => c.type === 'Ready')?.status === 'True' || false,
          synced: resource.status?.conditions?.find((c: any) => c.type === 'Synced')?.status === 'True' || false,
          conditions: resource.status?.conditions || []
        },
        createdAt: resource.metadata?.creationTimestamp || '',
        resource: resource,
        level: 0,
        parentId: undefined
      });

      // If this is a claim, fetch supporting resources
      if (type === 'Claim') {
        // Get the composite resource if it exists
        // Check both status.compositeResourceRef (newer Crossplane) and spec.resourceRef (older Crossplane)
        const compositeRef = resource.status?.compositeResourceRef || resource.spec?.resourceRef;
        if (compositeRef) {
          const { name: compositeRefName, apiVersion: compositeRefApiVersion, kind: compositeRefKind } = compositeRef;
          const [compositeRefGroup, compositeRefVersion] = compositeRefApiVersion.split('/');
          const compositeRefPluralKind = pluralize(compositeRefKind.toLowerCase());

          try {
            const composite = await this.proxyKubernetesRequest(credentials, 
              clusterName,
              k8sPath`/apis/${compositeRefGroup}/${compositeRefVersion}/${compositeRefPluralKind}/${compositeRefName}`,
            );
            this.logger.info('Composite resource fetched:', composite);
            resources.push({
              type: 'Resource',
              name: composite.metadata?.name || 'Unknown',
              namespace: composite.metadata?.namespace,
              group: this.getApiGroup(composite.apiVersion),
              kind: composite.kind || 'Unknown',
              status: {
                ready: composite.status?.conditions?.find((c: any) => c.type === 'Ready')?.status === 'True' || false,
                synced: composite.status?.conditions?.find((c: any) => c.type === 'Synced')?.status === 'True' || false,
                conditions: composite.status?.conditions || []
              },
              createdAt: composite.metadata?.creationTimestamp || '',
              resource: composite,
              level: 1,
              parentId: resource.metadata?.uid || `${resource.kind}-${resource.metadata?.name}`
            });

            // Get managed resources - check both status.resourceRefs and spec.resourceRefs
            const resourceRefs = composite.status?.resourceRefs || composite.spec?.resourceRefs;
            if (resourceRefs) {
              for (const ref of resourceRefs) {
                const { name: mrName, apiVersion: mrApiVersion, kind: mrKind, namespace: refNamespace } = ref;
                this.logger.info('Processing managed resource ref:', { name: mrName, apiVersion: mrApiVersion, kind: mrKind, namespace: refNamespace });
                
                let mrGroup: string;
                let mrVersion: string;
                if (mrApiVersion.includes('/')) {
                  [mrGroup, mrVersion] = mrApiVersion.split('/');
                } else {
                  mrGroup = '';
                  mrVersion = mrApiVersion;
                }
                this.logger.info('Parsed API version:', { group: mrGroup, version: mrVersion });

                const mrPluralKind = pluralize(mrKind.toLowerCase());
                const targetNamespace = refNamespace || namespace;

                try {
                  // Try namespaced first, if it fails try cluster-scoped
                  let managed;
                  try {
                    // Handle core API group resources (like Service, Pod, etc.)
                    if (!mrGroup && mrVersion === 'v1') {
                      this.logger.info(`Trying core API group namespaced resource: /api/v1/namespaces/${targetNamespace}/${mrPluralKind}/${mrName}`);
                      managed = await this.proxyKubernetesRequest(credentials, 
                        clusterName,
                        k8sPath`/api/v1/namespaces/${targetNamespace}/${mrPluralKind}/${mrName}`,
                      );
                    } else {
                      this.logger.info(`Trying namespaced managed resource: /apis/${mrGroup}/${mrVersion}/namespaces/${targetNamespace}/${mrPluralKind}/${mrName}`);
                      managed = await this.proxyKubernetesRequest(credentials, 
                        clusterName,
                        k8sPath`/apis/${mrGroup}/${mrVersion}/namespaces/${targetNamespace}/${mrPluralKind}/${mrName}`,
                      );
                    }
                  } catch (error) {
                    // If not found in namespace, try cluster-scoped
                    if (!mrGroup && mrVersion === 'v1') {
                      this.logger.info(`Trying core API group cluster-scoped resource: /api/v1/${mrPluralKind}/${mrName}`);
                      managed = await this.proxyKubernetesRequest(credentials, 
                        clusterName,
                        k8sPath`/api/v1/${mrPluralKind}/${mrName}`,
                      );
                    } else {
                      this.logger.info(`Trying cluster-scoped managed resource: /apis/${mrGroup}/${mrVersion}/${mrPluralKind}/${mrName}`);
                      managed = await this.proxyKubernetesRequest(credentials, 
                        clusterName,
                        k8sPath`/apis/${mrGroup}/${mrVersion}/${mrPluralKind}/${mrName}`,
                      );
                    }
                  }
                  this.logger.info('Managed resource fetched:', managed);
                  resources.push({
                    type: 'Resource',
                    name: managed.metadata?.name || 'Unknown',
                    namespace: managed.metadata?.namespace,
                    group: this.getApiGroup(managed.apiVersion),
                    kind: managed.kind || 'Unknown',
                    status: {
                      ready: managed.status?.conditions?.find((c: any) => c.type === 'Ready')?.status === 'True' || false,
                      synced: managed.status?.conditions?.find((c: any) => c.type === 'Synced')?.status === 'True' || false,
                      conditions: managed.status?.conditions || []
                    },
                    createdAt: managed.metadata?.creationTimestamp || '',
                    resource: managed,
                    level: 2,
                    parentId: composite.metadata?.uid || `${composite.kind}-${composite.metadata?.name}`
                  });
                } catch (error) {
                  this.logger.error(`Failed to fetch managed resource ${mrName}: ${error}`);
                }
              }
            }
          } catch (error) {
            this.logger.error(`Failed to fetch composite resource: ${error}`);
          }
        }
      }

      return { resources, supportingResources };
    } catch (error) {
      this.logger.error(`Failed to fetch resources: ${error}`);
      throw error;
    }
  }

  async getEvents(
    request: GetEventsRequest,
    credentials: BackstageCredentials,
  ): Promise<CrossplaneEventsResponse> {
    const { clusterName, namespace, resourceName, resourceKind } = request;

    try {
      const path = `${k8sPath`/api/v1/namespaces/${namespace}/events`}?fieldSelector=${encodeURIComponent(
        `involvedObject.name=${resourceName},involvedObject.kind=${resourceKind}`,
      )}`;

      const response = await this.proxyKubernetesRequest(credentials, clusterName, path);
      return { events: response.items || [] };
    } catch (error) {
      this.logger.error(`Failed to fetch events: ${error}`);
      throw error;
    }
  }

  async getResourceGraph(
    request: GetResourceGraphRequest,
    credentials: BackstageCredentials,
  ): Promise<CrossplaneResourceGraphResponse> {
    const {
      clusterName,
      namespace,
      claimName,
      claimGroup,
      claimVersion,
      claimPlural,
    } = request;

    const resources: CrossplaneResource[] = [];

    try {
      // Fetch the claim directly using the provided group, version, and plural
      this.logger.info(`Fetching claim: /apis/${claimGroup}/${claimVersion}/namespaces/${namespace}/${claimPlural}/${claimName}`);
      const claim = await this.proxyKubernetesRequest(credentials, 
        clusterName,
        k8sPath`/apis/${claimGroup}/${claimVersion}/namespaces/${namespace}/${claimPlural}/${claimName}`,
      );
      this.logger.info('Claim fetched:', claim);
      resources.push(claim);

      // Get the composite resource if it exists
      // Check both status.compositeResourceRef (newer Crossplane) and spec.resourceRef (older Crossplane)
      const compositeRef = claim.status?.compositeResourceRef || claim.spec?.resourceRef;
      this.logger.info('Found composite ref:', compositeRef);
      if (compositeRef) {
        const { name: compName, apiVersion: compApiVersion, kind: compKind } = compositeRef;
        const [compGroup, compVersion] = compApiVersion.split('/');
        const compPluralKind = pluralize(compKind.toLowerCase());

        // Composite resources are cluster-scoped, so we don't include namespace in the path
        this.logger.info(`Fetching composite resource: /apis/${compGroup}/${compVersion}/${compPluralKind}/${compName}`);
        const composite = await this.proxyKubernetesRequest(credentials, 
          clusterName,
          k8sPath`/apis/${compGroup}/${compVersion}/${compPluralKind}/${compName}`,
        );
        this.logger.info('Composite resource fetched:', composite);
        resources.push(composite);

        // Get managed resources - check both status.resourceRefs and spec.resourceRefs
        const resourceRefs = composite.status?.resourceRefs || composite.spec?.resourceRefs;
        this.logger.info('Found resource refs:', resourceRefs);
        if (resourceRefs) {
          for (const ref of resourceRefs) {
            const { name: mrName, apiVersion: mrApiVersion, kind: mrKind } = ref;
            this.logger.info('Processing managed resource ref:', { name: mrName, apiVersion: mrApiVersion, kind: mrKind });
            
            let mrGroup: string;
            let mrVersion: string;
            if (mrApiVersion.includes('/')) {
              [mrGroup, mrVersion] = mrApiVersion.split('/');
            } else {
              mrGroup = '';
              mrVersion = mrApiVersion;
            }
            this.logger.info('Parsed API version:', { group: mrGroup, version: mrVersion });

            const mrPluralKind = pluralize(mrKind.toLowerCase());

            try {
              // Try namespaced first, if it fails try cluster-scoped
              let managed;
              try {
              // Handle core API group resources (like Service, Pod, etc.)
              if (!mrGroup && mrVersion === 'v1') {
                this.logger.info(`Trying core API group namespaced resource: /api/v1/namespaces/${namespace}/${mrPluralKind}/${mrName}`);
                managed = await this.proxyKubernetesRequest(credentials, 
                  clusterName,
                  k8sPath`/api/v1/namespaces/${namespace}/${mrPluralKind}/${mrName}`,
                );
              } else {
                this.logger.info(`Trying namespaced managed resource: /apis/${mrGroup}/${mrVersion}/namespaces/${namespace}/${mrPluralKind}/${mrName}`);
                managed = await this.proxyKubernetesRequest(credentials, 
                  clusterName,
                  k8sPath`/apis/${mrGroup}/${mrVersion}/namespaces/${namespace}/${mrPluralKind}/${mrName}`,
                );
              }
              } catch (error) {
                // If not found in namespace, try cluster-scoped
                if (!mrGroup && mrVersion === 'v1') {
                  this.logger.info(`Trying core API group cluster-scoped resource: /api/v1/${mrPluralKind}/${mrName}`);
                  managed = await this.proxyKubernetesRequest(credentials, 
                    clusterName,
                    k8sPath`/api/v1/${mrPluralKind}/${mrName}`,
                  );
                } else {
                  this.logger.info(`Trying cluster-scoped managed resource: /apis/${mrGroup}/${mrVersion}/${mrPluralKind}/${mrName}`);
                  managed = await this.proxyKubernetesRequest(credentials, 
                    clusterName,
                    k8sPath`/apis/${mrGroup}/${mrVersion}/${mrPluralKind}/${mrName}`,
                  );
                }
              }
              this.logger.info('Managed resource fetched:', managed);
              resources.push(managed);

              // Check if this is an Object resource with a manifest in status.atProvider
              // These are resources deployed to remote clusters via provider-kubernetes
              if (managed.kind === 'Object' && managed.status?.atProvider?.manifest) {
                this.logger.info('Found Object with remote cluster manifest');
                const remoteManifest = managed.status.atProvider.manifest;
                
                // Create a synthetic resource from the manifest
                // Add a synthetic owner reference to link it to the Object
                const syntheticResource = {
                  ...remoteManifest,
                  metadata: {
                    ...remoteManifest.metadata,
                    // Generate a deterministic UID based on the Object's UID and the remote resource
                    uid: `${managed.metadata?.uid}-remote-${remoteManifest.metadata?.name || 'unknown'}`,
                    ownerReferences: [
                      {
                        apiVersion: managed.apiVersion,
                        kind: managed.kind,
                        name: managed.metadata?.name,
                        uid: managed.metadata?.uid,
                        controller: true,
                        blockOwnerDeletion: true,
                      },
                    ],
                  },
                };
                
                this.logger.info('Adding remote cluster resource from Object:', {
                  kind: remoteManifest.kind,
                  name: remoteManifest.metadata?.name,
                });
                resources.push(syntheticResource);
              }
            } catch (error) {
              this.logger.error(`Failed to fetch managed resource ${mrName}: ${error}`);
            }
          }
        }
      }

      this.logger.info(`Returning resource graph with ${resources.length} resources`);
      return { resources };
    } catch (error) {
      this.logger.error(`Failed to fetch resources for graph: ${error}`);
      throw error;
    }
  }

  async getV2ResourceGraph(
    request: GetV2ResourceGraphRequest,
    credentials: BackstageCredentials,
  ): Promise<CrossplaneResourceGraphResponse> {
    const {
      clusterName,
      namespace,
      name,
      group,
      version,
      plural,
      scope,
    } = request;

    const resources: CrossplaneResource[] = [];

    try {
      // Fetch the composite resource
      const url = scope === 'Namespaced'
        ? k8sPath`/apis/${group}/${version}/namespaces/${namespace}/${plural}/${name}`
        : k8sPath`/apis/${group}/${version}/${plural}/${name}`;

      this.logger.info(`Fetching composite resource: ${url}`);
      const composite = await this.proxyKubernetesRequest(credentials, clusterName, url);
      this.logger.info('Composite resource fetched:', composite);
      resources.push(composite);

      // Get managed resources from spec.crossplane.resourceRefs
      const resourceRefs = composite.spec?.crossplane?.resourceRefs;
      this.logger.info('Found resource refs:', resourceRefs);
      if (resourceRefs) {
        for (const ref of resourceRefs) {
          const { name: mrName, apiVersion: mrApiVersion, kind: mrKind, namespace: refNamespace } = ref;
          this.logger.info('Processing managed resource ref:', { name: mrName, apiVersion: mrApiVersion, kind: mrKind, namespace: refNamespace });
            
          let mrGroup: string;
          let mrVersion: string;
          if (mrApiVersion.includes('/')) {
            [mrGroup, mrVersion] = mrApiVersion.split('/');
          } else {
            mrGroup = '';
            mrVersion = mrApiVersion;
          }
          this.logger.info('Parsed API version:', { group: mrGroup, version: mrVersion });

          const mrPluralKind = pluralize(mrKind.toLowerCase());

          try {
            // Try namespaced first, if it fails try cluster-scoped
            let managed;
            try {
              // Handle core API group resources (like Service, Pod, etc.)
              const mrNamespace = refNamespace || namespace;
              if (!mrGroup && mrVersion === 'v1') {
                this.logger.info(`Trying core API group namespaced resource: /api/v1/namespaces/${mrNamespace}/${mrPluralKind}/${mrName}`);
                managed = await this.proxyKubernetesRequest(credentials, 
                  clusterName,
                  k8sPath`/api/v1/namespaces/${mrNamespace}/${mrPluralKind}/${mrName}`,
                );
              } else {
                this.logger.info(`Trying namespaced managed resource: /apis/${mrGroup}/${mrVersion}/namespaces/${mrNamespace}/${mrPluralKind}/${mrName}`);
                managed = await this.proxyKubernetesRequest(credentials, 
                  clusterName,
                  k8sPath`/apis/${mrGroup}/${mrVersion}/namespaces/${mrNamespace}/${mrPluralKind}/${mrName}`,
                );
              }
            } catch (error) {
              // If not found in namespace, try cluster-scoped
              if (!mrGroup && mrVersion === 'v1') {
                this.logger.info(`Trying core API group cluster-scoped resource: /api/v1/${mrPluralKind}/${mrName}`);
                managed = await this.proxyKubernetesRequest(credentials, 
                  clusterName,
                  k8sPath`/api/v1/${mrPluralKind}/${mrName}`,
                );
              } else {
                this.logger.info(`Trying cluster-scoped managed resource: /apis/${mrGroup}/${mrVersion}/${mrPluralKind}/${mrName}`);
                managed = await this.proxyKubernetesRequest(credentials, 
                  clusterName,
                  k8sPath`/apis/${mrGroup}/${mrVersion}/${mrPluralKind}/${mrName}`,
                );
              }
            }
            this.logger.info('Managed resource fetched:', managed);
            resources.push(managed);

            // Check if this is an Object resource with a manifest in status.atProvider
            // These are resources deployed to remote clusters via provider-kubernetes
            if (managed.kind === 'Object' && managed.status?.atProvider?.manifest) {
              this.logger.info('Found Object with remote cluster manifest');
              const remoteManifest = managed.status.atProvider.manifest;
              
              // Create a synthetic resource from the manifest
              // Add a synthetic owner reference to link it to the Object
              const syntheticResource = {
                ...remoteManifest,
                metadata: {
                  ...remoteManifest.metadata,
                  // Generate a deterministic UID based on the Object's UID and the remote resource
                  uid: `${managed.metadata?.uid}-remote-${remoteManifest.metadata?.name || 'unknown'}`,
                  ownerReferences: [
                    {
                      apiVersion: managed.apiVersion,
                      kind: managed.kind,
                      name: managed.metadata?.name,
                      uid: managed.metadata?.uid,
                      controller: true,
                      blockOwnerDeletion: true,
                    },
                  ],
                },
              };
              
              this.logger.info('Adding remote cluster resource from Object:', {
                kind: remoteManifest.kind,
                name: remoteManifest.metadata?.name,
              });
              resources.push(syntheticResource);
            }

            // For each managed resource, check if it has its own resourceRefs (nested composition)
            const nestedRefs = managed.spec?.crossplane?.resourceRefs;
            this.logger.info('Found nested resource refs:', nestedRefs);
            if (nestedRefs) {
              for (const nestedRef of nestedRefs) {
                const { name: nestedMrName, apiVersion: nestedMrApiVersion, kind: nestedMrKind, namespace: nestedNamespace } = nestedRef;
                this.logger.info('Processing nested managed resource ref:', { name: nestedMrName, apiVersion: nestedMrApiVersion, kind: nestedMrKind, namespace: nestedNamespace });
            
                let nestedMrGroup: string;
                let nestedMrVersion: string;
                if (nestedMrApiVersion.includes('/')) {
                  [nestedMrGroup, nestedMrVersion] = nestedMrApiVersion.split('/');
                } else {
                  nestedMrGroup = '';
                  nestedMrVersion = nestedMrApiVersion;
                }
                this.logger.info('Parsed API version:', { group: nestedMrGroup, version: nestedMrVersion });

                const nestedMrPluralKind = pluralize(nestedMrKind.toLowerCase());

                try {
                  // Try namespaced first, if it fails try cluster-scoped
                  let nestedManaged;
                  try {
                    // Handle core API group resources (like Service, Pod, etc.)
                    const mrNamespace = nestedNamespace || namespace;
                    if (!nestedMrGroup || nestedMrGroup === 'v1' || nestedMrVersion === 'v1') {
                      this.logger.info(`Trying core API group namespaced resource: /api/v1/namespaces/${mrNamespace}/${nestedMrPluralKind}/${nestedMrName}`);
                      nestedManaged = await this.proxyKubernetesRequest(credentials, 
                        clusterName,
                        k8sPath`/api/v1/namespaces/${mrNamespace}/${nestedMrPluralKind}/${nestedMrName}`,
                      );
                    } else {
                      this.logger.info(`Trying namespaced nested managed resource: /apis/${nestedMrGroup}/${nestedMrVersion}/namespaces/${mrNamespace}/${nestedMrPluralKind}/${nestedMrName}`);
                      nestedManaged = await this.proxyKubernetesRequest(credentials, 
                        clusterName,
                        k8sPath`/apis/${nestedMrGroup}/${nestedMrVersion}/namespaces/${mrNamespace}/${nestedMrPluralKind}/${nestedMrName}`,
                      );
                    }
                  } catch (error) {
                    // If not found in namespace, try cluster-scoped
                    if (!nestedMrGroup || nestedMrGroup === 'v1' || nestedMrVersion === 'v1') {
                      this.logger.info(`Trying core API group cluster-scoped resource: /api/v1/${nestedMrPluralKind}/${nestedMrName}`);
                      nestedManaged = await this.proxyKubernetesRequest(credentials, 
                        clusterName,
                        k8sPath`/api/v1/${nestedMrPluralKind}/${nestedMrName}`,
                      );
                    } else {
                      this.logger.info(`Trying cluster-scoped nested managed resource: /apis/${nestedMrGroup}/${nestedMrVersion}/${nestedMrPluralKind}/${nestedMrName}`);
                      nestedManaged = await this.proxyKubernetesRequest(credentials, 
                        clusterName,
                        k8sPath`/apis/${nestedMrGroup}/${nestedMrVersion}/${nestedMrPluralKind}/${nestedMrName}`,
                      );
                    }
                  }
                  this.logger.info('Nested managed resource fetched:', nestedManaged);
                  resources.push(nestedManaged);

                  // Check if this nested resource is also an Object with a remote manifest
                  if (nestedManaged.kind === 'Object' && nestedManaged.status?.atProvider?.manifest) {
                    this.logger.info('Found nested Object with remote cluster manifest');
                    const remoteManifest = nestedManaged.status.atProvider.manifest;
                    
                    // Create a synthetic resource from the manifest
                    const syntheticResource = {
                      ...remoteManifest,
                      metadata: {
                        ...remoteManifest.metadata,
                        // Generate a deterministic UID based on the Object's UID and the remote resource
                        uid: `${nestedManaged.metadata?.uid}-remote-${remoteManifest.metadata?.name || 'unknown'}`,
                        ownerReferences: [
                          {
                            apiVersion: nestedManaged.apiVersion,
                            kind: nestedManaged.kind,
                            name: nestedManaged.metadata?.name,
                            uid: nestedManaged.metadata?.uid,
                            controller: true,
                            blockOwnerDeletion: true,
                          },
                        ],
                      },
                    };
                    
                    this.logger.info('Adding remote cluster resource from nested Object:', {
                      kind: remoteManifest.kind,
                      name: remoteManifest.metadata?.name,
                    });
                    resources.push(syntheticResource);
                  }
                } catch (error) {
                  this.logger.error(`Failed to fetch nested managed resource ${nestedMrName}: ${error}`);
                }
              }
            }
          } catch (error) {
            this.logger.error(`Failed to fetch managed resource ${mrName}: ${error}`);
          }
        }
      }

      this.logger.info(`Returning resource graph with ${resources.length} resources`);
      return { resources };
    } catch (error) {
      this.logger.error(`Failed to fetch resources for graph: ${error}`);
      throw error;
    }
  }

  async getManagedResourceDefinitions(
    clusterName: string,
    credentials: BackstageCredentials,
    providerName?: string,
  ): Promise<ManagedResourceDefinitionListResponse> {
    try {
      const response = await this.proxyKubernetesRequest(credentials, 
        clusterName,
        '/apis/apiextensions.crossplane.io/v1alpha1/managedresourcedefinitions',
      );

      let items: ManagedResourceDefinition[] = response.items || [];

      if (providerName) {
        items = items.filter((item: ManagedResourceDefinition) =>
          item.metadata?.ownerReferences?.some(
            ref => ref.kind === 'Provider' && ref.name === providerName,
          ),
        );
      }

      const namespacedCount = items.filter(
        (item: ManagedResourceDefinition) => item.spec?.scope === 'Namespaced',
      ).length;
      const clusterScopedCount = items.filter(
        (item: ManagedResourceDefinition) => item.spec?.scope === 'Cluster',
      ).length;
      const activeCount = items.filter(
        (item: ManagedResourceDefinition) => item.spec?.state === 'Active',
      ).length;
      const inactiveCount = items.filter(
        (item: ManagedResourceDefinition) => item.spec?.state === 'Inactive',
      ).length;

      this.logger.info(
        `Returning ${items.length} ManagedResourceDefinitions for cluster ${clusterName}`,
      );

      return { items, namespacedCount, clusterScopedCount, activeCount, inactiveCount };
    } catch (error) {
      this.logger.error(`Failed to fetch ManagedResourceDefinitions: ${error}`);
      throw error;
    }
  }
}