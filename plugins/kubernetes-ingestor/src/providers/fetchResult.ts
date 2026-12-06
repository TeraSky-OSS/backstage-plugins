/**
 * Objects fetched across clusters, plus whether every cluster was read.
 * `complete: false` means at least one cluster could not be read, so the
 * objects are a partial view: callers must not treat absent objects as
 * deleted (no full mutation, no removals).
 */
export interface ClusterFetchResult<T = any> {
  objects: T[];
  complete: boolean;
}

/**
 * A 403 is a lasting permission gap rather than a transient failure: the
 * cluster is read as having nothing to offer, as the components path does.
 */
export function isForbidden(error: unknown): boolean {
  return (error as { statusCode?: number } | undefined)?.statusCode === 403;
}
