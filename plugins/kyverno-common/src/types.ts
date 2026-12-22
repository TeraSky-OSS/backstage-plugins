import { KubernetesObject } from '@backstage/plugin-kubernetes';
import { EntityMeta } from '@backstage/catalog-model';

export interface PolicyReportSummary {
  error: number;
  fail: number;
  pass: number;
  skip: number;
  warn: number;
}

export interface PolicyReportResult {
  category?: string;
  message?: string;
  policy: string;
  result?: string;
  rule?: string;
  severity?: string;
  source?: string;
  timestamp?: {
    seconds: number;
  };
}

export interface PolicyReport {
  metadata: {
    uid: string;
    namespace: string;
  };
  scope: {
    kind: string;
    name: string;
  };
  summary: PolicyReportSummary;
  results?: PolicyReportResult[];
  clusterName: string;
}

export interface GetPolicyReportsRequest {
  entity: {
    kind: string;
    metadata: EntityMeta;
  };
}

export interface GetPolicyReportsResponse {
  items: PolicyReport[];
}

export interface GetPolicyRequest {
  clusterName: string;
  namespace?: string;
  policyName: string;
  source?: string;
}

export interface GetPolicyResponse {
  policy: KubernetesObject;
}

export interface GetCrossplanePolicyReportsRequest {
  entity: {
    metadata: EntityMeta;
  };
}

export interface GetCrossplanePolicyReportsResponse {
  items: PolicyReport[];
}

// Returns true if the policy object is the deprecated kyverno.io/v1 Policy or ClusterPolicy kind.
export function isDeprecatedPolicy(policy: { kind?: string; apiVersion?: string }): boolean {
  return (
    (policy.kind === 'Policy' || policy.kind === 'ClusterPolicy') &&
    typeof policy.apiVersion === 'string' &&
    policy.apiVersion.startsWith('kyverno.io/')
  );
}

// Returns true when the PolicyReport result `source` field indicates a deprecated policy type.
export function isDeprecatedPolicySource(source: string | undefined): boolean {
  return source === 'kyverno';
}

export interface PolicyPathEntry {
  path: string;
}

// Builds a Kubernetes API path from untrusted values. Every interpolated value
// is URI-encoded as a single path segment, so it can never add segments ("/"),
// a query ("?") or a fragment ("#"). Dot segments ("." / "..") are rejected
// because URL normalisation would resolve them and move the request to a
// different API path (for example a cluster-wide Secret list).
function k8sPath(strings: TemplateStringsArray, ...values: unknown[]): string {
  let path = strings[0];
  values.forEach((value, i) => {
    const segment = String(value ?? '');
    if (segment === '.' || segment === '..') {
      throw new Error(`Invalid Kubernetes path segment: "${segment}"`);
    }
    path += encodeURIComponent(segment) + strings[i + 1];
  });
  return path;
}

// Maps a PolicyReport result `source` value to the specific API path(s) to try.
// Returns null when the source is unknown or not provided (caller uses full fallback order).
export function getPolicyPathsForSource(
  source: string,
  policyName: string,
  namespace?: string,
): PolicyPathEntry[] | null {
  switch (source) {
    case 'kyverno':
      return [
        { path: k8sPath`/apis/kyverno.io/v1/clusterpolicies/${policyName}` },
        ...(namespace
          ? [{ path: k8sPath`/apis/kyverno.io/v1/namespaces/${namespace}/policies/${policyName}` }]
          : []),
      ];
    case 'KyvernoValidatingPolicy':
      return [{ path: k8sPath`/apis/policies.kyverno.io/v1/validatingpolicies/${policyName}` }];
    case 'KyvernoNamespacedValidatingPolicy':
      return namespace
        ? [{ path: k8sPath`/apis/policies.kyverno.io/v1/namespaces/${namespace}/namespacedvalidatingpolicies/${policyName}` }]
        : null;
    case 'KyvernoMutatingPolicy':
      return [{ path: k8sPath`/apis/policies.kyverno.io/v1/mutatingpolicies/${policyName}` }];
    case 'KyvernoNamespacedMutatingPolicy':
      return namespace
        ? [{ path: k8sPath`/apis/policies.kyverno.io/v1/namespaces/${namespace}/namespacedmutatingpolicies/${policyName}` }]
        : null;
    case 'KyvernoDeletingPolicy':
      return [{ path: k8sPath`/apis/policies.kyverno.io/v1/deletingpolicies/${policyName}` }];
    case 'KyvernoNamespacedDeletingPolicy':
      return namespace
        ? [{ path: k8sPath`/apis/policies.kyverno.io/v1/namespaces/${namespace}/namespaceddeletingpolicies/${policyName}` }]
        : null;
    case 'KyvernoGeneratingPolicy':
      return [{ path: k8sPath`/apis/policies.kyverno.io/v1/generatingpolicies/${policyName}` }];
    case 'KyvernoNamespacedGeneratingPolicy':
      return namespace
        ? [{ path: k8sPath`/apis/policies.kyverno.io/v1/namespaces/${namespace}/namespacedgeneratingpolicies/${policyName}` }]
        : null;
    case 'KyvernoImageValidatingPolicy':
      return [{ path: k8sPath`/apis/policies.kyverno.io/v1/imagevalidatingpolicies/${policyName}` }];
    case 'KyvernoNamespacedImageValidatingPolicy':
      return namespace
        ? [{ path: k8sPath`/apis/policies.kyverno.io/v1/namespaces/${namespace}/namespacedimagevalidatingpolicies/${policyName}` }]
        : null;
    // Native Kubernetes admission policies (not Kyverno CRDs) can also appear as a
    // PolicyReport result `source` when reported via the built-in ValidatingAdmissionPolicy
    // controller or a policy-reporter integration. Both are cluster-scoped; the API graduated
    // through multiple versions (v1alpha1 -> v1beta1 -> v1), so try all of them.
    case 'ValidatingAdmissionPolicy':
      return [
        { path: k8sPath`/apis/admissionregistration.k8s.io/v1/validatingadmissionpolicies/${policyName}` },
        { path: k8sPath`/apis/admissionregistration.k8s.io/v1beta1/validatingadmissionpolicies/${policyName}` },
        { path: k8sPath`/apis/admissionregistration.k8s.io/v1alpha1/validatingadmissionpolicies/${policyName}` },
      ];
    case 'MutatingAdmissionPolicy':
      return [
        { path: k8sPath`/apis/admissionregistration.k8s.io/v1/mutatingadmissionpolicies/${policyName}` },
        { path: k8sPath`/apis/admissionregistration.k8s.io/v1beta1/mutatingadmissionpolicies/${policyName}` },
        { path: k8sPath`/apis/admissionregistration.k8s.io/v1alpha1/mutatingadmissionpolicies/${policyName}` },
      ];
    default:
      return null;
  }
}

// Ordered list of all policy API paths to try when source is unknown or source-based lookup failed.
// Tries deprecated types first (backward compatibility), then new policies.kyverno.io/v1 types.
export function getAllPolicyFallbackPaths(
  policyName: string,
  namespace?: string,
): PolicyPathEntry[] {
  const paths: PolicyPathEntry[] = [
    { path: k8sPath`/apis/kyverno.io/v1/clusterpolicies/${policyName}` },
  ];
  if (namespace) {
    paths.push({ path: k8sPath`/apis/kyverno.io/v1/namespaces/${namespace}/policies/${policyName}` });
  }
  paths.push(
    { path: k8sPath`/apis/policies.kyverno.io/v1/deletingpolicies/${policyName}` },
    { path: k8sPath`/apis/policies.kyverno.io/v1/generatingpolicies/${policyName}` },
    { path: k8sPath`/apis/policies.kyverno.io/v1/imagevalidatingpolicies/${policyName}` },
    { path: k8sPath`/apis/policies.kyverno.io/v1/mutatingpolicies/${policyName}` },
    { path: k8sPath`/apis/policies.kyverno.io/v1/validatingpolicies/${policyName}` },
    { path: k8sPath`/apis/admissionregistration.k8s.io/v1/validatingadmissionpolicies/${policyName}` },
    { path: k8sPath`/apis/admissionregistration.k8s.io/v1beta1/validatingadmissionpolicies/${policyName}` },
    { path: k8sPath`/apis/admissionregistration.k8s.io/v1alpha1/validatingadmissionpolicies/${policyName}` },
    { path: k8sPath`/apis/admissionregistration.k8s.io/v1/mutatingadmissionpolicies/${policyName}` },
    { path: k8sPath`/apis/admissionregistration.k8s.io/v1beta1/mutatingadmissionpolicies/${policyName}` },
    { path: k8sPath`/apis/admissionregistration.k8s.io/v1alpha1/mutatingadmissionpolicies/${policyName}` },
  );
  if (namespace) {
    paths.push(
      { path: k8sPath`/apis/policies.kyverno.io/v1/namespaces/${namespace}/namespaceddeletingpolicies/${policyName}` },
      { path: k8sPath`/apis/policies.kyverno.io/v1/namespaces/${namespace}/namespacedgeneratingpolicies/${policyName}` },
      { path: k8sPath`/apis/policies.kyverno.io/v1/namespaces/${namespace}/namespacedimagevalidatingpolicies/${policyName}` },
      { path: k8sPath`/apis/policies.kyverno.io/v1/namespaces/${namespace}/namespacedmutatingpolicies/${policyName}` },
      { path: k8sPath`/apis/policies.kyverno.io/v1/namespaces/${namespace}/namespacedvalidatingpolicies/${policyName}` },
    );
  }
  return paths;
}
