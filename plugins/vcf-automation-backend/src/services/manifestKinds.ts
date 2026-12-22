import { Config } from '@backstage/config';

/**
 * Supervisor resource kinds whose manifests can be read and edited through
 * the manifest endpoints, with the API groups each kind is served from.
 *
 * These are the kinds the VCF Automation ingestor imports by default (plus
 * TanzuKubernetesCluster), which are the only kinds the frontend shows a
 * manifest editor for. An empty string stands for the core API group
 * (apiVersion "v1").
 */
const BUILT_IN_MANIFEST_KINDS: Record<string, string[]> = {
  VirtualMachine: ['vmoperator.vmware.com'],
  VirtualMachineService: ['vmoperator.vmware.com'],
  Cluster: ['cluster.x-k8s.io'],
  TanzuKubernetesCluster: ['run.tanzu.vmware.com'],
  PersistentVolumeClaim: [''],
};

/**
 * Kinds that are never served by the manifest endpoints, even when they are
 * listed in `supervisorResourceKinds`: they hold credentials or grant access.
 */
const DENIED_MANIFEST_KINDS = new Set(
  [
    'Secret',
    'ConfigMap',
    'ServiceAccount',
    'TokenRequest',
    'Role',
    'RoleBinding',
    'ClusterRole',
    'ClusterRoleBinding',
    'Namespace',
  ].map(kind => kind.toLowerCase()),
);

const KIND_PATTERN = /^[A-Z][A-Za-z0-9]*$/;
const API_VERSION_PATTERN =
  /^(?:([a-z0-9](?:[-a-z0-9.]*[a-z0-9])?)\/)?(v[0-9]+(?:(?:alpha|beta)[0-9]+)?)$/;

/**
 * Returns the kinds allowed on the manifest endpoints: the built-in kinds
 * plus any extra kinds configured for the ingestor through
 * `vcfAutomation.supervisorResourceKinds` (top level or per instance), minus
 * the denied kinds.
 */
export function getAllowedManifestKinds(config: Config): Set<string> {
  const kinds = new Set(Object.keys(BUILT_IN_MANIFEST_KINDS));
  const configured = [
    ...(config.getOptionalStringArray('vcfAutomation.supervisorResourceKinds') ?? []),
    ...(config.getOptionalConfigArray('vcfAutomation.instances') ?? []).flatMap(
      instance => instance.getOptionalStringArray('supervisorResourceKinds') ?? [],
    ),
  ];
  for (const kind of configured) {
    kinds.add(kind);
  }
  for (const kind of kinds) {
    if (DENIED_MANIFEST_KINDS.has(kind.toLowerCase()) || !KIND_PATTERN.test(kind)) {
      kinds.delete(kind);
    }
  }
  return kinds;
}

/**
 * Checks that a manifest request targets an allowed kind with a well-formed
 * apiVersion that matches the kind's API group (for built-in kinds).
 *
 * @returns an error message, or undefined when the target is allowed.
 */
export function validateManifestTarget(
  apiVersion: unknown,
  kind: unknown,
  allowedKinds: Set<string>,
): string | undefined {
  if (typeof apiVersion !== 'string' || typeof kind !== 'string' || !apiVersion || !kind) {
    return 'apiVersion and kind are required';
  }
  if (DENIED_MANIFEST_KINDS.has(kind.toLowerCase()) || !allowedKinds.has(kind)) {
    return `Kind "${kind}" is not supported. Supported kinds: ${[...allowedKinds].sort().join(', ')}`;
  }
  const match = API_VERSION_PATTERN.exec(apiVersion);
  if (!match) {
    return `Invalid apiVersion "${apiVersion}"`;
  }
  const group = match[1] ?? '';
  const expectedGroups = BUILT_IN_MANIFEST_KINDS[kind];
  if (expectedGroups && !expectedGroups.includes(group)) {
    return `apiVersion "${apiVersion}" does not match kind "${kind}"`;
  }
  return undefined;
}

/**
 * Checks that a manifest submitted for an update describes the same object
 * as the request path. Fields that are missing from the manifest are left
 * for the API server to fill in or reject.
 *
 * @returns an error message, or undefined when the manifest is consistent.
 */
export function validateManifestBody(
  manifest: unknown,
  target: { apiVersion: string; kind: string; namespaceName: string; resourceName: string },
): string | undefined {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return 'manifest must be an object';
  }
  const m = manifest as {
    apiVersion?: unknown;
    kind?: unknown;
    metadata?: { name?: unknown; namespace?: unknown };
  };
  if (m.kind !== undefined && m.kind !== target.kind) {
    return 'manifest kind does not match the kind query parameter';
  }
  if (m.apiVersion !== undefined && m.apiVersion !== target.apiVersion) {
    return 'manifest apiVersion does not match the apiVersion query parameter';
  }
  if (m.metadata?.name !== undefined && m.metadata.name !== target.resourceName) {
    return 'manifest metadata.name does not match the resource name';
  }
  if (m.metadata?.namespace !== undefined && m.metadata.namespace !== target.namespaceName) {
    return 'manifest metadata.namespace does not match the namespace name';
  }
  return undefined;
}
