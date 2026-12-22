import { InputError } from '@backstage/errors';

/**
 * Tagged template for building Kubernetes API paths from untrusted values.
 *
 * Every interpolated value is URI-encoded as a single path segment, so a
 * value can never add segments ("/"), a query ("?") or a fragment ("#").
 * Values that are dot segments ("." or "..") are rejected, because URL
 * parsing would resolve them and move the request to another API path.
 *
 * @example
 * k8sPath`/api/v1/namespaces/${namespace}/events`
 */
export function k8sPath(
  strings: TemplateStringsArray,
  ...values: unknown[]
): string {
  let path = strings[0];
  values.forEach((value, i) => {
    const segment = String(value ?? '');
    if (segment === '.' || segment === '..') {
      throw new InputError(`Invalid Kubernetes path segment: "${segment}"`);
    }
    path += encodeURIComponent(segment) + strings[i + 1];
  });
  return path;
}
