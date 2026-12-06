/**
 * Objects fetched across clusters, plus whether every cluster was read.
 * `complete: false` means at least one cluster could not be read, so the
 * objects are a partial view: callers must not treat absent objects as
 * deleted (no full mutation, no removals).
 *
 * A 403 is reported in `forbiddenClusters` instead of affecting `complete`:
 * it may be a permission blip or a lasting gap, which only the caller can
 * tell apart across runs (see ForbiddenClusterTracker).
 */
export interface ClusterFetchResult<T = any> {
  objects: T[];
  complete: boolean;
  forbiddenClusters: string[];
}

export function isForbidden(error: unknown): boolean {
  return (error as { statusCode?: number } | undefined)?.statusCode === 403;
}

/**
 * Tells a lasting 403 from a transient one. A cluster that answers 403 counts
 * as unread (so nothing it held is removed) until it has done so for
 * `graceRuns` consecutive runs (a run in which the cluster was not read, or
 * was read without a 403, breaks the streak); after that the 403 is accepted as the real
 * state and the cluster counts as read with nothing to offer. Without this, a
 * permanently forbidden cluster would block cleanup for every cluster.
 */
export class ForbiddenClusterTracker {
  private readonly consecutiveRuns = new Map<string, number>();

  constructor(private readonly graceRuns: number) {}

  /**
   * Records the clusters that answered 403 in this run. Returns the ones still
   * inside their grace period (to be treated as unread) and the ones whose 403
   * was just accepted (worth a warning).
   */
  record(forbidden: Iterable<string>): { withinGrace: string[]; accepted: string[] } {
    const now = new Set(forbidden);
    for (const cluster of [...this.consecutiveRuns.keys()]) {
      if (!now.has(cluster)) this.consecutiveRuns.delete(cluster);
    }
    const withinGrace: string[] = [];
    const accepted: string[] = [];
    for (const cluster of now) {
      const runs = (this.consecutiveRuns.get(cluster) ?? 0) + 1;
      this.consecutiveRuns.set(cluster, runs);
      if (runs < this.graceRuns) withinGrace.push(cluster);
      else if (runs === this.graceRuns) accepted.push(cluster);
    }
    return { withinGrace, accepted };
  }

  /**
   * Per-cluster variant of `record`, for reads made inside each cluster's own
   * fetch. Call it once per cluster per run, with whether that read was a 403.
   * Pass `false` for a run where the read was not reached (e.g. an earlier
   * read failed): only consecutive runs that answered 403 count towards the
   * grace period, so an unread run breaks the streak.
   */
  recordCluster(cluster: string, forbidden: boolean): 'ok' | 'withinGrace' | 'accepted' {
    if (!forbidden) {
      this.consecutiveRuns.delete(cluster);
      return 'ok';
    }
    const runs = (this.consecutiveRuns.get(cluster) ?? 0) + 1;
    this.consecutiveRuns.set(cluster, runs);
    if (runs < this.graceRuns) return 'withinGrace';
    return runs === this.graceRuns ? 'accepted' : 'ok';
  }

  /**
   * Forgets the streaks of clusters not read in this run (e.g. absent from
   * discovery), since an unread run breaks the streak.
   */
  retainOnly(readClusters: Set<string>): void {
    for (const cluster of [...this.consecutiveRuns.keys()]) {
      if (!readClusters.has(cluster)) this.consecutiveRuns.delete(cluster);
    }
  }
}

export function isNotFound(error: unknown): boolean {
  return (error as { statusCode?: number } | undefined)?.statusCode === 404;
}

/** The grace period shared with orphan protection. */
export function forbiddenGraceRuns(config: {
  getOptionalNumber(key: string): number | undefined;
}): number {
  return config.getOptionalNumber('kubernetesIngestor.orphanProtection.gracePeriodRuns') ?? 3;
}
