import {
  LoggerService,
  DiscoveryService,
  AuthService,
  BackstageCredentials,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError } from '@backstage/errors';
import { Config } from '@backstage/config';
import {
  PolicyReport,
  GetPolicyReportsRequest,
  GetCrossplanePolicyReportsRequest,
  getPolicyPathsForSource,
  getAllPolicyFallbackPaths,
} from '@terasky/backstage-plugin-kyverno-common';
import fetch from 'node-fetch';
import { k8sPath } from './k8sPath';

export class KubernetesService {
  constructor(
    private readonly logger: LoggerService,
    private readonly discovery: DiscoveryService,
    private readonly auth: AuthService,
    private readonly config: Config,
  ) {}

  private getAnnotationPrefix(): string {
    return (
      this.config.getOptionalString('kubernetesIngestor.annotationPrefix') ||
      'terasky.backstage.io'
    );
  }

  private getAnnotation(
    annotations: Record<string, string>,
    key: string,
  ): string | undefined {
    const defaultPrefix = 'terasky.backstage.io';
    const prefix = this.getAnnotationPrefix();
    return (
      annotations[`${prefix}/${key}`] ||
      (prefix !== defaultPrefix
        ? annotations[`${defaultPrefix}/${key}`]
        : undefined)
    );
  }

  // Rejects values that would change the meaning of a Kubernetes API path.
  // k8sPath also encodes and rejects these, this gives a clear 400 up front.
  private validatePathSegment(name: string, value: string | undefined) {
    if (value === undefined) return;
    if (value === '' || value === '.' || value === '..' || /[/?#%\\]/.test(value)) {
      throw new InputError(`Invalid ${name}: "${value}"`);
    }
  }

  private async proxyKubernetesRequest(
    credentials: BackstageCredentials,
    clusterName: string,
    path: string,
  ) {
    // Forward the caller's identity so that the Kubernetes backend applies
    // the kubernetes.proxy permission to the user, not to this plugin.
    const baseUrl = await this.discovery.getBaseUrl('kubernetes');
    const { token } = await this.auth.getPluginRequestToken({
      onBehalfOf: credentials,
      targetPluginId: 'kubernetes',
    });

    const response = await fetch(`${baseUrl}/proxy${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Backstage-Kubernetes-Cluster': clusterName,
      },
    });

    if (response.status === 401 || response.status === 403) {
      // The user is not allowed to read this through the Kubernetes backend.
      // Surface that instead of treating it as a missing resource.
      throw new NotAllowedError('Not allowed to read this Kubernetes resource');
    }
    if (!response.ok) {
      const err = new Error(`Failed to fetch Kubernetes resources: ${response.statusText}`) as Error & { statusCode: number };
      err.statusCode = response.status;
      throw err;
    }

    return await response.json();
  }

  async getPolicyReports(
    request: GetPolicyReportsRequest,
    credentials: BackstageCredentials,
  ): Promise<PolicyReport[]> {
    const { entity } = request;
    const reports: PolicyReport[] = [];

    try {
      // First get all workloads for the entity
      const baseUrl = await this.discovery.getBaseUrl('kubernetes');
      const { token } = await this.auth.getPluginRequestToken({
        onBehalfOf: credentials,
        targetPluginId: 'kubernetes',
      });

      const workloadsResponse = await fetch(`${baseUrl}/services/${encodeURIComponent(entity.metadata.name)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ entity, auth: {} }),
      });

      if (workloadsResponse.status === 401 || workloadsResponse.status === 403) {
        throw new NotAllowedError('Not allowed to read workloads for this entity');
      }
      if (!workloadsResponse.ok) {
        throw new Error(`Failed to fetch workloads: ${workloadsResponse.statusText}`);
      }

      const workloads = await workloadsResponse.json();

      // For each workload, get its policy report
      for (const item of workloads.items) {
        const clusterName = item.cluster.name;
        
        for (const resourceGroup of item.resources) {
          for (const resource of resourceGroup.resources) {
            const { uid, namespace } = resource.metadata || {};
            if (!uid || !namespace) continue;

            try {
              const report = await this.proxyKubernetesRequest(
                credentials,
                clusterName,
                k8sPath`/apis/wgpolicyk8s.io/v1alpha2/namespaces/${namespace}/policyreports/${uid}`,
              );
              reports.push({ ...report, clusterName });
            } catch (error) {
              if (error instanceof NotAllowedError) throw error;
              if ((error as any)?.statusCode !== 404) {
                this.logger.error(`Failed to fetch policy report for ${uid}: ${error}`);
              }
            }
          }
        }
      }

      return reports;
    } catch (error) {
      this.logger.error(`Failed to fetch policy reports: ${error}`);
      throw error;
    }
  }

  async getPolicy(
    credentials: BackstageCredentials,
    clusterName: string,
    namespace: string | undefined,
    policyName: string,
    source?: string,
  ): Promise<any> {
    // An empty namespace means a cluster-scoped policy, as on the HTTP route.
    const policyNamespace = namespace || undefined;
    this.validatePathSegment('policy name', policyName);
    this.validatePathSegment('namespace', policyNamespace);

    // When source is provided, try the known path(s) for that source first.
    if (source) {
      const sourcePaths = getPolicyPathsForSource(source, policyName, policyNamespace);
      if (sourcePaths) {
        for (const { path } of sourcePaths) {
          try {
            const policy = await this.proxyKubernetesRequest(credentials, clusterName, path);
            return policy;
          } catch (error) {
            if (error instanceof NotAllowedError) throw error;
            // continue to next path
          }
        }
      }
    }

    // Full fallback: try all known policy types in order.
    const fallbackPaths = getAllPolicyFallbackPaths(policyName, policyNamespace);
    for (const { path } of fallbackPaths) {
      try {
        const policy = await this.proxyKubernetesRequest(credentials, clusterName, path);
        return policy;
      } catch (error) {
        if (error instanceof NotAllowedError) throw error;
        // continue to next path
      }
    }

    const err = new Error(`Policy ${policyName} not found`);
    this.logger.error(`Failed to fetch policy ${policyName}: ${err}`);
    throw err;
  }

  async getCrossplanePolicyReports(
    request: GetCrossplanePolicyReportsRequest,
    credentials: BackstageCredentials,
  ): Promise<PolicyReport[]> {
    const { entity } = request;
    const reports: PolicyReport[] = [];

    try {
      const annotations = entity.metadata.annotations || {};
      const crossplaneVersion = this.getAnnotation(annotations, 'crossplane-version');
      const labelSelector = annotations['backstage.io/kubernetes-label-selector'];
      const cluster = annotations['backstage.io/managed-by-location']?.split(': ')[1];

      if (!cluster) {
        throw new Error('Missing cluster annotation: backstage.io/managed-by-location');
      }

      const resourcesToFetch: any[] = [];

      // Fetch claim (v1 only)
      if (crossplaneVersion === 'v1') {
        const claimPlural = this.getAnnotation(annotations, 'claim-plural');
        const claimGroup = this.getAnnotation(annotations, 'claim-group');
        const claimVersion = this.getAnnotation(annotations, 'claim-version');
        const claimName = this.getAnnotation(annotations, 'claim-name');
        const namespace = labelSelector?.split(',').find(s => s.startsWith('crossplane.io/claim-namespace'))?.split('=')[1];

        if (claimPlural && claimGroup && claimVersion && claimName && namespace) {
          try {
            const claimUrl = k8sPath`/apis/${claimGroup}/${claimVersion}/namespaces/${namespace}/${claimPlural}/${claimName}`;
            const claim = await this.proxyKubernetesRequest(credentials, cluster, claimUrl);
            resourcesToFetch.push(claim);
          } catch (error) {
            if (error instanceof NotAllowedError) throw error;
            this.logger.warn(`Failed to fetch claim ${claimName}: ${error}`);
          }
        }
      }

      // Fetch composite (for both v1 and v2)
      const compositePlural = this.getAnnotation(annotations, 'composite-plural');
      const compositeGroup = this.getAnnotation(annotations, 'composite-group');
      const compositeVersion = this.getAnnotation(annotations, 'composite-version');
      const compositeName = this.getAnnotation(annotations, 'composite-name');
      const compositeScope = this.getAnnotation(annotations, 'crossplane-scope');

      if (compositePlural && compositeGroup && compositeVersion && compositeName) {
        try {
          let compositeUrl;
          if (compositeScope === 'Namespaced') {
            const ns = labelSelector?.split(',').find(s => 
              s.startsWith('crossplane.io/claim-namespace') || 
              s.startsWith('crossplane.io/composite-namespace')
            )?.split('=')[1] ||
              this.getAnnotation(annotations, 'composite-namespace') ||
              'default';
            compositeUrl = k8sPath`/apis/${compositeGroup}/${compositeVersion}/namespaces/${ns}/${compositePlural}/${compositeName}`;
          } else {
            compositeUrl = k8sPath`/apis/${compositeGroup}/${compositeVersion}/${compositePlural}/${compositeName}`;
          }
          const composite = await this.proxyKubernetesRequest(credentials, cluster, compositeUrl);
          resourcesToFetch.push(composite);
        } catch (error) {
          if (error instanceof NotAllowedError) throw error;
          this.logger.warn(`Failed to fetch composite ${compositeName}: ${error}`);
        }
      }

      // Fetch policy reports for each resource
      for (const resource of resourcesToFetch) {
        if (!resource || !resource.metadata) continue;
        
        const { uid, namespace } = resource.metadata;
        if (!uid) continue;

        try {
          let reportUrl;
          if (namespace) {
            reportUrl = k8sPath`/apis/wgpolicyk8s.io/v1alpha2/namespaces/${namespace}/policyreports/${uid}`;
          } else {
            reportUrl = k8sPath`/apis/wgpolicyk8s.io/v1alpha2/clusterpolicyreports/${uid}`;
          }

          const report = await this.proxyKubernetesRequest(credentials, cluster, reportUrl);
          reports.push({ ...report, clusterName: cluster });
        } catch (error) {
          if (error instanceof NotAllowedError) throw error;
          if ((error as any)?.statusCode !== 404) {
            this.logger.error(`Failed to fetch policy report for ${uid}: ${error}`);
          }
        }
      }

      return reports;
    } catch (error) {
      this.logger.error(`Failed to fetch Crossplane policy reports: ${error}`);
      throw error;
    }
  }
}
