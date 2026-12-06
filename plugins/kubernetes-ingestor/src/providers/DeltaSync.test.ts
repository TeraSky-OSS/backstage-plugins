import { Entity } from '@backstage/catalog-model';
import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { KubernetesEntityProvider, XRDTemplateEntityProvider } from './EntityProvider';
import { RGDTemplateEntityProvider } from './RGDTemplateEntityProvider';
import { KubernetesDataProvider } from './KubernetesDataProvider';
import { XRDDataProvider } from './XRDDataProvider';
import { CRDDataProvider } from './CRDDataProvider';
import { RGDDataProvider } from './RGDDataProvider';
import { ForbiddenClusterTracker } from './fetchResult';

/**
 * Regression tests for the cache-backed delta sync:
 * - #224: changes to already-ingested resources must reach the catalog.
 * - #221: entities deleted while the ref cache state was lost must be removed.
 */

function makeCache() {
  const store = new Map<string, unknown>();
  return {
    store,
    get: jest.fn(async (key: string) => store.get(key)),
    set: jest.fn(async (key: string, value: unknown) => {
      store.set(key, value);
    }),
    delete: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    withOptions: jest.fn(),
  };
}

function component(name: string, owner: string, namespace = 'default'): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { name, namespace },
    spec: { type: 'service', lifecycle: 'production', owner },
  };
}

const logger = mockServices.logger.mock();

beforeEach(() => {
  jest.restoreAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

describe('KubernetesEntityProvider delta sync', () => {
  const config = new ConfigReader({
    kubernetesIngestor: {
      components: { enabled: true },
      crossplane: { enabled: false },
      kro: { enabled: false },
    },
  });

  // Resources per cluster; each resource is translated to one Component whose
  // owner comes from the resource, so tests can change ownership between runs.
  let clusterResources: Record<string, Array<{ name: string; owner: string }> | Error>;
  let clusters: string[] | Error;
  let workloadTypesComplete: boolean;
  let xrdForbidden: string[];

  function makeProvider(cache?: ReturnType<typeof makeCache>) {
    const fetcher = {
      getClusters: jest.fn(async () => {
        if (clusters instanceof Error) throw clusters;
        return clusters;
      }),
    };
    jest
      .spyOn(KubernetesDataProvider.prototype, 'buildBaseWorkloadTypesWithStatus')
      .mockImplementation(async () => ({ types: [], complete: workloadTypesComplete, forbiddenClusters: xrdForbidden }));
    jest
      .spyOn(KubernetesDataProvider.prototype, 'fetchForCluster')
      .mockImplementation(async (clusterName: string) => {
        const r = clusterResources[clusterName];
        if (r instanceof Error) throw r;
        return (r ?? []).map(x => ({ ...x, clusterName }));
      });
    const provider = new KubernetesEntityProvider(
      { run: jest.fn() } as any,
      logger,
      config,
      fetcher as any,
      undefined,
      cache as any,
    );
    jest
      .spyOn(provider as any, 'classifyAndTranslateResource')
      .mockImplementation(async (resource: any) => ({
        entities: [component(resource.name, resource.owner)],
        resourceType: 'k8s',
      }));
    const connection = { applyMutation: jest.fn().mockResolvedValue(undefined) };
    return { provider, connection };
  }

  beforeEach(() => {
    workloadTypesComplete = true;
    xrdForbidden = [];
    clusters = ['c1', 'c2'];
    clusterResources = {
      c1: [{ name: 'demo', owner: 'team-a' }],
      c2: [{ name: 'other', owner: 'team-x' }],
    };
  });

  it('ingests each cluster with a delta, then prunes with one full mutation when the ref cache is cold (#221)', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();

    const types = connection.applyMutation.mock.calls.map(c => c[0].type);
    expect(types).toEqual(['delta', 'delta', 'full']);
    const full = connection.applyMutation.mock.calls[2][0];
    expect(full.entities.map((e: any) => e.entity.metadata.name).sort()).toEqual([
      'demo',
      'other',
    ]);
    expect(cache.store.get('k8s-ingestor:refs:c1')).toEqual(['component:default/demo']);
    expect(cache.store.get('k8s-ingestor:known-clusters')).toEqual(['c1', 'c2']);
  });

  describe('with Crossplane claims (CRD mapping)', () => {
    let mapping: { mapping: Record<string, string>; complete: boolean; forbiddenClusters: string[] };

    function makeCrossplaneProvider(cache: ReturnType<typeof makeCache>) {
      const made = makeProvider(cache);
      (made.provider as any).config = new ConfigReader({
        kubernetesIngestor: {
          components: { enabled: true },
          crossplane: { enabled: true },
          kro: { enabled: false },
        },
      });
      jest.spyOn(XRDDataProvider.prototype, 'fetchXRDObjectsWithStatus')
        .mockResolvedValue({ objects: [], complete: true, forbiddenClusters: [] });
      jest.spyOn(KubernetesDataProvider.prototype, 'fetchCRDMappingWithStatus')
        .mockImplementation(async () => mapping);
      return made;
    }

    beforeEach(() => {
      mapping = { mapping: {}, complete: true, forbiddenClusters: [] };
    });

    it('defers the cold full sync when the CRD mapping read failed', async () => {
      mapping = { mapping: {}, complete: false, forbiddenClusters: [] };
      const { provider, connection } = makeCrossplaneProvider(makeCache());
      await provider.connect(connection as any);
      await provider.run();
      expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toEqual(['delta', 'delta']);

      mapping = { mapping: {}, complete: true, forbiddenClusters: [] };
      await provider.run();
      expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toContain('full');
    });

    it('removes nothing while a CRD mapping 403 is within its grace period', async () => {
      const { provider, connection } = makeCrossplaneProvider(makeCache());
      await provider.connect(connection as any);
      await provider.run(); // cold and complete: full sync

      mapping = { mapping: {}, complete: true, forbiddenClusters: ['c1'] };
      clusterResources.c1 = []; // the claim no longer translates
      connection.applyMutation.mockClear();
      await provider.run();
      await provider.run();
      const removedSoFar = connection.applyMutation.mock.calls.flatMap(c => c[0].removed ?? []);
      expect(removedSoFar).toEqual([]);

      connection.applyMutation.mockClear();
      await provider.run(); // third 403: accepted
      const removed = connection.applyMutation.mock.calls.flatMap(c => c[0].removed ?? []);
      expect(removed.map((r: any) => r.entity.metadata.name)).toEqual(['demo']);
    });
  });

  // Runs the provider once with c2's fetch held until `during` has run.
  async function runWithEventDuringFetch(
    provider: any,
    during: () => Promise<void>,
  ): Promise<void> {
    let releaseC2!: () => void;
    const c2Gate = new Promise<void>(resolve => {
      releaseC2 = resolve;
    });
    const fetchSpy = jest.spyOn(KubernetesDataProvider.prototype, 'fetchForCluster');
    const original = fetchSpy.getMockImplementation()!;
    fetchSpy.mockImplementation(async (clusterName: string, ...rest: any[]) => {
      if (clusterName === 'c2') await c2Gate;
      return (original as any)(clusterName, ...rest);
    });
    const running = provider.run();
    await new Promise(resolve => setTimeout(resolve, 0));
    await during();
    releaseC2();
    await running;
    fetchSpy.mockImplementation(original as any);
  }

  const deleteDemo = { action: 'delete', apiVersion: 'apps/v1', kind: 'Deployment', name: 'demo', namespace: 'default', clusterName: 'c1' };

  it('keeps separate 403 streaks for XRD reads and the CRD mapping', async () => {
    const { provider, connection } = makeProvider(makeCache());
    (provider as any).config = new ConfigReader({
      kubernetesIngestor: { components: { enabled: true }, crossplane: { enabled: true }, kro: { enabled: false } },
    });
    jest.spyOn(XRDDataProvider.prototype, 'fetchXRDObjectsWithStatus')
      .mockResolvedValue({ objects: [], complete: true, forbiddenClusters: [] });
    let mappingForbidden: string[] = [];
    jest.spyOn(KubernetesDataProvider.prototype, 'fetchCRDMappingWithStatus')
      .mockImplementation(async () => ({ mapping: {}, complete: true, forbiddenClusters: mappingForbidden }));
    await provider.connect(connection as any);
    await provider.run(); // cold and complete: full sync

    clusterResources.c1 = []; // looks deleted
    mappingForbidden = ['c1'];
    await provider.run(); // mapping 403 run 1
    await provider.run(); // mapping 403 run 2
    mappingForbidden = [];
    xrdForbidden = ['c1'];
    connection.applyMutation.mockClear();
    await provider.run(); // first XRD 403: a new streak, still within grace
    expect(connection.applyMutation.mock.calls.flatMap(c => c[0].removed ?? [])).toEqual([]);
  });

  it('breaks a KRO RGD 403 streak when a run reads RGDs fine but fails later', async () => {
    const { provider, connection } = makeProvider(makeCache());
    let mode: 'ok' | 'forbidden' | 'later-failure' = 'ok';
    jest
      .spyOn(KubernetesDataProvider.prototype, 'fetchForCluster')
      .mockImplementation(async (clusterName: string, _types: any, status?: { rgdForbidden: boolean }) => {
        if (clusterName === 'c1' && mode === 'forbidden' && status) status.rgdForbidden = true;
        if (clusterName === 'c1' && mode === 'later-failure') throw new Error('deployments: 503');
        return ((clusterResources[clusterName] as any[]) ?? []).map(x => ({ ...x, clusterName }));
      });
    await provider.connect(connection as any);
    await provider.run(); // cold and complete: full sync

    clusterResources.c1 = [];
    mode = 'forbidden';
    await provider.run(); // 403 run 1
    await provider.run(); // 403 run 2
    mode = 'later-failure'; // RGDs read fine, then the Deployment list fails
    await provider.run();
    mode = 'forbidden';
    connection.applyMutation.mockClear();
    await provider.run(); // first 403 of a new streak: nothing removed
    expect(connection.applyMutation.mock.calls.flatMap(c => c[0].removed ?? [])).toEqual([]);
  });

  it('keeps known clusters and refs in memory when no cache is supplied', async () => {
    const { provider, connection } = makeProvider(undefined);
    await provider.connect(connection as any);
    await provider.run(); // first run: full sync
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toEqual(['delta', 'delta', 'full']);

    clusters = ['c1']; // c2 missing from one discovery
    connection.applyMutation.mockClear();
    await provider.run();
    const types = connection.applyMutation.mock.calls.map(c => c[0].type);
    expect(types).not.toContain('full');
    expect(connection.applyMutation.mock.calls.flatMap(c => c[0].removed ?? [])).toEqual([]);
  });

  it('replays events even when persisting the pending full sync marker fails', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    cache.store.delete('k8s-ingestor:ref-state'); // cold again: this run full-syncs
    const set = cache.set.getMockImplementation()!;
    cache.set.mockImplementation(async (key: string, value: unknown) => {
      if (key === 'k8s-ingestor:full-sync-pending') throw new Error('cache down');
      return set(key, value);
    });
    cache.delete.mockImplementation(async () => {
      throw new Error('cache down');
    });
    connection.applyMutation.mockClear();
    cache.delete.mockClear();

    const inner = jest.spyOn(provider as any, 'deltaUpdateInner').mockResolvedValue(undefined);
    await runWithEventDuringFetch(provider, () => provider.deltaUpdate(deleteDemo as any));
    // This run full-syncs and then fails to clear the pending marker...
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toEqual(['delta', 'delta', 'full']);
    expect(cache.delete).toHaveBeenCalledWith('k8s-ingestor:full-sync-pending');
    // ...and still replays the event recorded during the run.
    expect(inner).toHaveBeenCalledTimes(2); // live, then replayed after the full mutation
  });

  it('keeps the cache cold when a deferred full sync cannot be persisted', async () => {
    clusterResources.c2 = new Error('transient 503'); // cold run defers the full sync
    const cache = makeCache();
    const set = cache.set.getMockImplementation()!;
    cache.set.mockImplementation(async (key: string, value: unknown) => {
      if (key === 'k8s-ingestor:full-sync-pending') throw new Error('cache down');
      return set(key, value);
    });
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toEqual(['delta']);
    // Not marked warm, so after a restart the cache is still cold...
    expect(cache.store.has('k8s-ingestor:ref-state')).toBe(false);
    // ...but the discovery history is kept for the orphan grace period.
    expect(cache.store.get('k8s-ingestor:known-clusters')).toEqual(['c1', 'c2']);
  });

  it('keeps the orphan grace period for a cluster after an unpersisted deferral', async () => {
    clusterResources.c1 = new Error('transient 503'); // cold run: c1 fails, c2 upserts 'other'
    const cache = makeCache();
    const set = cache.set.getMockImplementation()!;
    cache.set.mockImplementation(async (key: string, value: unknown) => {
      if (key === 'k8s-ingestor:full-sync-pending') throw new Error('cache down');
      return set(key, value);
    });
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();

    clusterResources.c1 = [{ name: 'demo', owner: 'team-a' }];
    clusters = ['c1']; // c2 missing from one discovery
    connection.applyMutation.mockClear();
    await provider.run();
    // c2 is within its orphan grace period: no full sync drops 'other'.
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).not.toContain('full');
    expect(connection.applyMutation.mock.calls.flatMap(c => c[0].removed ?? [])).toEqual([]);
  });

  it('records known clusters when the deferred full sync is persisted', async () => {
    clusterResources.c2 = new Error('transient 503');
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    expect(cache.store.get('k8s-ingestor:full-sync-pending')).toBe(true);
    expect(cache.store.get('k8s-ingestor:known-clusters')).toEqual(['c1', 'c2']);
  });

  it('does not count a failed cluster discovery as an absence of every known cluster', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();

    clusters = new Error('discovery 503');
    connection.applyMutation.mockClear();
    await provider.run();
    await provider.run();
    await provider.run(); // three failed discoveries: past the orphan grace period
    expect(connection.applyMutation.mock.calls.flatMap(c => c[0].removed ?? [])).toEqual([]);
    expect(cache.store.get('k8s-ingestor:misses:c1') ?? 0).toBe(0);
    expect(cache.store.get('k8s-ingestor:known-clusters')).toEqual(['c1', 'c2']);
  });

  it('breaks a KRO RGD 403 streak when the cluster is absent from a discovery', async () => {
    const { provider, connection } = makeProvider(makeCache());
    let c1Forbidden = false;
    jest
      .spyOn(KubernetesDataProvider.prototype, 'fetchForCluster')
      .mockImplementation(async (clusterName: string, _types: any, status?: { rgdForbidden: boolean }) => {
        if (clusterName === 'c1' && c1Forbidden && status) status.rgdForbidden = true;
        return ((clusterResources[clusterName] as any[]) ?? []).map(x => ({ ...x, clusterName }));
      });
    await provider.connect(connection as any);
    await provider.run(); // cold and complete: full sync

    clusterResources.c1 = [];
    c1Forbidden = true;
    await provider.run(); // 403 run 1
    await provider.run(); // 403 run 2
    clusters = ['c2']; // c1 absent once (within its orphan grace period)
    await provider.run();
    clusters = ['c1', 'c2'];
    connection.applyMutation.mockClear();
    await provider.run(); // first 403 of a new streak: nothing removed
    expect(connection.applyMutation.mock.calls.flatMap(c => c[0].removed ?? [])).toEqual([]);
  });

  it('keeps an upsert queued behind the full mutation ahead of an older replayed delete', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    cache.store.delete('k8s-ingestor:ref-state'); // cold again: this run full-syncs

    // A tiny catalog, so the test checks the final state rather than calls.
    const catalog = new Set<string>(['demo', 'other']);
    let queued: Promise<void> | undefined;
    connection.applyMutation.mockImplementation(async (m: any) => {
      if (m.type === 'full') {
        catalog.clear();
        m.entities.forEach((e: any) => catalog.add(e.entity.metadata.name));
        // The resource is recreated while the full mutation holds the lock.
        queued = provider.deltaUpdate({ ...deleteDemo, action: 'upsert' } as any);
        return;
      }
      m.added.forEach((e: any) => catalog.add(e.entity.metadata.name));
      m.removed.forEach((e: any) => catalog.delete(e.entity.metadata.name));
    });
    jest.spyOn(provider as any, 'deltaUpdateInner').mockImplementation(async (event: any) => {
      await (provider as any).applyDeltaMutation(
        event.action === 'delete' ? [] : [component(event.name, 'team-a')],
        event.action === 'delete' ? [component(event.name, 'team-a')] : [],
      );
    });

    await runWithEventDuringFetch(provider, () => provider.deltaUpdate(deleteDemo as any));
    await queued;
    expect([...catalog].sort()).toEqual(['demo', 'other']);
  });

  it('removes nothing from a cluster while its KRO RGD 403 is within the grace period', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    let c1RgdForbidden = false;
    jest
      .spyOn(KubernetesDataProvider.prototype, 'fetchForCluster')
      .mockImplementation(async (clusterName: string, _types: any, status?: { rgdForbidden: boolean }) => {
        if (clusterName === 'c1' && c1RgdForbidden && status) status.rgdForbidden = true;
        const r = clusterResources[clusterName];
        if (r instanceof Error) throw r;
        return (r ?? []).map(x => ({ ...x, clusterName }));
      });
    await provider.connect(connection as any);
    await provider.run(); // cold and complete: full sync

    c1RgdForbidden = true;
    clusterResources.c1 = []; // instances hidden by the 403
    connection.applyMutation.mockClear();
    await provider.run();
    await provider.run();
    expect(connection.applyMutation.mock.calls.flatMap(c => c[0].removed ?? [])).toEqual([]);
    expect(cache.store.get('k8s-ingestor:refs:c1')).toEqual(['component:default/demo']);

    await provider.run(); // third 403: accepted
    const removed = connection.applyMutation.mock.calls.flatMap(c => c[0].removed ?? []);
    expect(removed.map((r: any) => r.entity.metadata.name)).toEqual(['demo']);
  });

  it('defers the cold full sync while a KRO RGD 403 is within the grace period', async () => {
    const { provider, connection } = makeProvider(makeCache());
    jest
      .spyOn(KubernetesDataProvider.prototype, 'fetchForCluster')
      .mockImplementation(async (clusterName: string, _types: any, status?: { rgdForbidden: boolean }) => {
        if (clusterName === 'c1' && status) status.rgdForbidden = true;
        return ((clusterResources[clusterName] as any[]) ?? []).map(x => ({ ...x, clusterName }));
      });
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toEqual(['delta', 'delta']);
  });

  it('does not hold back a fast cluster while a slow cluster is still being fetched', async () => {
    let releaseC2!: () => void;
    const c2Gate = new Promise<void>(resolve => {
      releaseC2 = resolve;
    });
    const { provider, connection } = makeProvider(makeCache());
    const fetchSpy = jest.spyOn(KubernetesDataProvider.prototype, 'fetchForCluster');
    const original = fetchSpy.getMockImplementation()!;
    fetchSpy.mockImplementation(async (clusterName: string, ...rest: any[]) => {
      if (clusterName === 'c2') await c2Gate;
      return (original as any)(clusterName, ...rest);
    });
    await provider.connect(connection as any);
    const running = provider.run();

    // Let c1 finish while c2 is still blocked.
    await new Promise(resolve => setTimeout(resolve, 0));
    const early = connection.applyMutation.mock.calls.map(c => c[0]);
    expect(early).toHaveLength(1);
    expect(early[0].type).toBe('delta');
    expect(early[0].added.map((a: any) => a.entity.metadata.name)).toEqual(['demo']);

    releaseC2();
    await running;
    const types = connection.applyMutation.mock.calls.map(c => c[0].type);
    expect(types).toEqual(['delta', 'delta', 'full']);
  });

  it('switches to delta mutations once the ref cache is warm', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    connection.applyMutation.mockClear();

    await provider.run();

    const types = connection.applyMutation.mock.calls.map(c => c[0].type);
    expect(types).toEqual(['delta', 'delta']);
  });

  it('re-emits already-ingested entities so changes reach the catalog (#224)', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    connection.applyMutation.mockClear();

    clusterResources.c1 = [{ name: 'demo', owner: 'team-b' }];
    await provider.run();

    const c1Delta = connection.applyMutation.mock.calls
      .map(c => c[0])
      .find(m => m.added.some((a: any) => a.entity.metadata.name === 'demo'));
    expect(c1Delta).toBeDefined();
    expect(c1Delta.added[0].entity.spec.owner).toBe('team-b');
    expect(c1Delta.removed).toEqual([]);
  });

  it('still removes entities that disappear between warm runs', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    connection.applyMutation.mockClear();

    clusterResources.c1 = [];
    await provider.run();

    const removed = connection.applyMutation.mock.calls.flatMap(c => c[0].removed);
    expect(removed.map((r: any) => r.entity.metadata.name)).toEqual(['demo']);
  });

  it('does not apply a full mutation when a cluster fetch fails, and retries it on the next run', async () => {
    const cache = makeCache();
    clusterResources.c2 = new Error('transient 503');
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();

    const firstTypes = connection.applyMutation.mock.calls.map(c => c[0].type);
    expect(firstTypes).toEqual(['delta']);
    expect(connection.applyMutation.mock.calls[0][0].added[0].entity.metadata.name).toBe('demo');

    connection.applyMutation.mockClear();
    clusterResources.c2 = [{ name: 'other', owner: 'team-x' }];
    await provider.run();

    const secondTypes = connection.applyMutation.mock.calls.map(c => c[0].type);
    expect(secondTypes).toEqual(['delta', 'delta', 'full']);
  });

  it('never applies a full mutation when cluster discovery fails', async () => {
    clusters = new Error('discovery down');
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run();

    expect(connection.applyMutation).not.toHaveBeenCalled();
  });

  it('never applies a full mutation when no clusters are discovered', async () => {
    clusters = [];
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run();

    expect(connection.applyMutation).not.toHaveBeenCalled();
  });

  it('dedupes entities shared across clusters in the full mutation', async () => {
    clusterResources.c2 = [{ name: 'demo', owner: 'team-a' }];
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run();

    const mutation = connection.applyMutation.mock.calls.map(c => c[0]).find(m => m.type === 'full');
    expect(mutation).toBeDefined();
    expect(mutation.entities).toHaveLength(1);
  });
  it('defers a pending full sync while a known cluster is absent within its grace period', async () => {
    const cache = makeCache();
    clusterResources.c2 = new Error('transient 503');
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run(); // cold, c2 fails: full sync pending, both clusters known

    connection.applyMutation.mockClear();
    clusters = ['c1']; // c2 drops out of discovery
    await provider.run();
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toEqual(['delta']);
    expect(cache.store.get('k8s-ingestor:refs:c2')).toBeUndefined();
  });
  it('neither full-syncs nor removes while XRD discovery is incomplete', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run(); // cold and complete: deltas + full
    connection.applyMutation.mockClear();

    workloadTypesComplete = false;
    clusterResources.c1 = []; // looks deleted, but its kind may simply be missing
    await provider.run();
    const calls = connection.applyMutation.mock.calls.map(c => c[0]);
    expect(calls.map(m => m.type)).toEqual(['delta', 'delta']);
    expect(calls.flatMap(m => m.removed)).toEqual([]);
    expect(cache.store.get('k8s-ingestor:refs:c1')).toEqual(['component:default/demo']);
  });

  it('defers the full sync on a cold run with incomplete XRD discovery', async () => {
    workloadTypesComplete = false;
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toEqual(['delta', 'delta']);

    connection.applyMutation.mockClear();
    workloadTypesComplete = true;
    await provider.run();
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toEqual(['delta', 'delta', 'full']);
  });

  it('keeps a deferred full sync across a restart with a persistent cache', async () => {
    const cache = makeCache();
    clusterResources.c2 = new Error('transient 503');
    const first = makeProvider(cache);
    await first.provider.connect(first.connection as any);
    await first.provider.run(); // cold, c2 fails: deferred, known-clusters written
    expect(cache.store.get('k8s-ingestor:full-sync-pending')).toBe(true);

    clusterResources.c2 = [{ name: 'other', owner: 'team-x' }];
    const restarted = makeProvider(cache); // new instance, same persistent cache
    await restarted.provider.connect(restarted.connection as any);
    await restarted.provider.run();
    expect(restarted.connection.applyMutation.mock.calls.map(c => c[0].type)).toEqual([
      'delta',
      'delta',
      'full',
    ]);
    expect(cache.store.has('k8s-ingestor:full-sync-pending')).toBe(false);
  });

  it('re-applies event updates that landed during the run after the full mutation', async () => {
    const cache = makeCache();
    clusterResources.c2 = new Error('transient 503');
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run(); // full sync pending; event updates now accepted
    connection.applyMutation.mockClear();

    clusterResources.c2 = [{ name: 'other', owner: 'team-x' }];
    let releaseC2!: () => void;
    const c2Gate = new Promise<void>(resolve => {
      releaseC2 = resolve;
    });
    const fetchSpy = jest.spyOn(KubernetesDataProvider.prototype, 'fetchForCluster');
    const original = fetchSpy.getMockImplementation()!;
    fetchSpy.mockImplementation(async (clusterName: string, ...rest: any[]) => {
      if (clusterName === 'c2') await c2Gate;
      return (original as any)(clusterName, ...rest);
    });
    const order: string[] = [];
    connection.applyMutation.mockImplementation(async (m: any) => {
      order.push(m.type);
    });
    const inner = jest
      .spyOn(provider as any, 'deltaUpdateInner')
      .mockImplementation(async () => {
        order.push('event');
      });

    const running = provider.run();
    await new Promise(resolve => setTimeout(resolve, 0));
    const event = { action: 'DELETE', apiVersion: 'apps/v1', kind: 'Deployment', name: 'demo', namespace: 'default', clusterName: 'c1' };
    await provider.deltaUpdate(event as any);
    releaseC2();
    await running;

    expect(inner).toHaveBeenCalledTimes(2);
    expect(order).toEqual(['delta', 'event', 'delta', 'full', 'event']);
  });


  it('re-applies event updates after the snapshot deltas of a warm run', async () => {
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run(); // cold: deltas + full; event updates now accepted
    connection.applyMutation.mockClear();

    const order: string[] = [];
    connection.applyMutation.mockImplementation(async (m: any) => {
      order.push(m.type);
    });
    jest.spyOn(provider as any, 'deltaUpdateInner').mockImplementation(async () => {
      order.push('event');
    });
    await runWithEventDuringFetch(provider, () => provider.deltaUpdate(deleteDemo as any));

    // c1's snapshot delta, the live event, c2's delta, then the replay.
    expect(order).toEqual(['delta', 'event', 'delta', 'event']);
  });

  it('re-applies event updates even when the full sync is deferred', async () => {
    clusterResources.c2 = new Error('transient 503');
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run(); // cold, c2 fails: full sync pending
    connection.applyMutation.mockClear();

    const order: string[] = [];
    connection.applyMutation.mockImplementation(async (m: any) => {
      order.push(m.type);
    });
    jest.spyOn(provider as any, 'deltaUpdateInner').mockImplementation(async () => {
      order.push('event');
    });
    // c2 keeps failing, so this run defers the full sync again.
    await runWithEventDuringFetch(provider, () => provider.deltaUpdate(deleteDemo as any));

    expect(order).toEqual(['delta', 'event', 'event']);
  });

  it('does not carry a failed replay into later runs, where it could undo newer state', async () => {
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run();

    const inner = jest.spyOn(provider as any, 'deltaUpdateInner');
    let calls = 0;
    inner.mockImplementation(async () => {
      calls++;
      if (calls === 2) throw new Error('re-fetch failed'); // the replay fails
    });
    await runWithEventDuringFetch(provider, () => provider.deltaUpdate(deleteDemo as any));
    expect(calls).toBe(2);

    await provider.run(); // no stale replay is re-applied
    expect(calls).toBe(2);
  });

  it('marks only the affected cluster as failed when its cached refs cannot be read', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    connection.applyMutation.mockClear();

    const get = cache.get.getMockImplementation()!;
    cache.get.mockImplementation(async (key: string) => {
      if (key === 'k8s-ingestor:refs:c1') throw new Error('cache down');
      return get(key);
    });
    await expect(provider.run()).resolves.toBeUndefined();
    const added = connection.applyMutation.mock.calls.flatMap(c => c[0].added ?? []);
    expect(added.map((a: any) => a.entity.metadata.name)).toEqual(['other']);
  });
});

describe('XRDTemplateEntityProvider delta sync', () => {
  const config = new ConfigReader({
    kubernetesIngestor: { crossplane: { enabled: true } },
  });
  let templates: Entity[];
  let complete: boolean;
  let forbidden: string[];

  function makeProvider(cache: ReturnType<typeof makeCache> | undefined) {
    jest
      .spyOn(XRDDataProvider.prototype, 'fetchXRDObjectsWithStatus')
      .mockImplementation(async () => ({ objects: [{}], complete, forbiddenClusters: forbidden }));
    jest
      .spyOn(CRDDataProvider.prototype, 'fetchCRDObjectsWithStatus')
      .mockResolvedValue({ objects: [], complete: true, forbiddenClusters: [] });
    const provider = new XRDTemplateEntityProvider(
      { run: jest.fn() } as any,
      logger,
      config,
      {} as any,
      cache as any,
    );
    jest.spyOn(provider as any, 'translateXRDVersionsToTemplates').mockImplementation(() => templates);
    jest.spyOn(provider as any, 'translateXRDVersionsToAPI').mockReturnValue([]);
    const connection = { applyMutation: jest.fn().mockResolvedValue(undefined) };
    return { provider, connection };
  }

  beforeEach(() => {
    templates = [component('tmpl', 'team-a')];
    complete = true;
    forbidden = [];
  });

  it('applies a full mutation when the refs key is missing, then deltas that re-emit everything', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0].type).toBe('full');

    templates = [component('tmpl', 'team-b')];
    await provider.run();
    const delta = connection.applyMutation.mock.calls[1][0];
    expect(delta.type).toBe('delta');
    expect(delta.added[0].entity.spec.owner).toBe('team-b');
  });

  it('applies a full mutation for a complete but empty fetch on a cold cache', async () => {
    // Stale entities from before a restart are removed even when no cluster
    // has anything to offer any more.
    templates = [];
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0]).toEqual({ type: 'full', entities: [] });
    expect(cache.store.has('k8s-ingestor:xrd-refs')).toBe(true);

    templates = [component('tmpl', 'team-a')];
    await provider.run();
    expect(connection.applyMutation.mock.calls[1][0].type).toBe('delta');
  });

  it('keeps the full sync pending after an incomplete, empty fetch on a cold cache', async () => {
    templates = [];
    complete = false;
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0].type).toBe('delta');
    expect(cache.store.has('k8s-ingestor:xrd-refs')).toBe(false);
  });

  it('does not apply a full mutation while a cluster cannot be read, and retries it', async () => {
    complete = false;
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0].type).toBe('delta');

    complete = true;
    await provider.run();
    expect(connection.applyMutation.mock.calls[1][0].type).toBe('full');
  });

  it('removes entities a cold, incomplete run upserted once a complete fetch no longer has them', async () => {
    const cache = makeCache();
    complete = false;
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run(); // cold, incomplete: upsert only, full sync deferred

    complete = true;
    templates = [];
    await provider.run(); // complete and empty: the full sync removes what was upserted
    expect(connection.applyMutation.mock.calls[1][0]).toEqual({ type: 'full', entities: [] });
    expect(cache.store.has('k8s-ingestor:xrd-refs')).toBe(true);
    expect(cache.store.has('k8s-ingestor:xrd-refs:cold-accepted')).toBe(false);
  });

  it('treats a 403 as unread for the grace period, then accepts it', async () => {
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    forbidden = ['bad'];
    await provider.run(); // 403 run 1: within grace, full sync deferred
    await provider.run(); // 403 run 2: within grace
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toEqual(['delta', 'delta']);
    await provider.run(); // 403 run 3: accepted
    expect(connection.applyMutation.mock.calls[2][0].type).toBe('full');
  });

  it('removes nothing while a 403 is within its grace period on a warm cache', async () => {
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run(); // cold and complete: full sync

    forbidden = ['bad'];
    templates = []; // looks deleted, but the cluster is only forbidden
    await provider.run();
    await provider.run();
    expect(connection.applyMutation.mock.calls[1][0].removed).toEqual([]);
    expect(connection.applyMutation.mock.calls[2][0].removed).toEqual([]);

    await provider.run(); // 403 accepted: now removed
    const removed = connection.applyMutation.mock.calls[3][0].removed;
    expect(removed.map((r: any) => r.entity.metadata.name)).toEqual(['tmpl']);
  });

  it('removes entities after a full sync and an empty fetch when no cache is supplied', async () => {
    const { provider, connection } = makeProvider(undefined);
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0].type).toBe('full');

    templates = [];
    await provider.run();
    const delta = connection.applyMutation.mock.calls[1][0];
    expect(delta.type).toBe('delta');
    expect(delta.removed.map((r: any) => r.entity.metadata.name)).toEqual(['tmpl']);
  });

  it('removes cold-accepted entities when Crossplane is disabled', async () => {
    const cache = makeCache();
    complete = false;
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run(); // cold, incomplete: tmpl is only in the cold-accepted record

    const disabled = new XRDTemplateEntityProvider(
      { run: jest.fn() } as any,
      logger,
      new ConfigReader({ kubernetesIngestor: { crossplane: { enabled: false } } }),
      {} as any,
      cache as any,
    );
    await disabled.connect(connection as any);
    await disabled.run();
    const cleanup = connection.applyMutation.mock.calls[1][0];
    expect(cleanup.removed.map((r: any) => r.entity.metadata.name)).toEqual(['tmpl']);
    expect(cache.store.has('k8s-ingestor:xrd-refs:cold-accepted')).toBe(false);
  });

  it('also removes them when no cache is supplied', async () => {
    complete = false;
    const { provider, connection } = makeProvider(undefined);
    await provider.connect(connection as any);
    await provider.run();

    complete = true;
    templates = [];
    await provider.run();
    expect(connection.applyMutation.mock.calls[1][0]).toEqual({ type: 'full', entities: [] });
  });

  it('removes nothing on a warm run with a partial fetch', async () => {
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run();

    complete = false;
    templates = [];
    await provider.run();
    expect(connection.applyMutation.mock.calls[1][0].removed).toEqual([]);

    complete = true;
    await provider.run();
    const removed = connection.applyMutation.mock.calls[2][0].removed;
    expect(removed.map((r: any) => r.entity.metadata.name)).toEqual(['tmpl']);
  });
});

describe('RGDTemplateEntityProvider delta sync', () => {
  const config = new ConfigReader({
    kubernetesIngestor: { kro: { enabled: true, rgds: { enabled: true } } },
  });
  let templates: Entity[];
  let complete: boolean;
  let forbidden: string[];

  function makeProvider(cache: ReturnType<typeof makeCache> | undefined) {
    jest
      .spyOn(RGDDataProvider.prototype, 'fetchRGDObjectsWithStatus')
      .mockImplementation(async () => ({ objects: [{}], complete, forbiddenClusters: forbidden }));
    const provider = new RGDTemplateEntityProvider(
      { run: jest.fn() } as any,
      logger as any,
      config,
      {} as any,
      cache as any,
    );
    jest.spyOn(provider as any, 'translateRGDToTemplate').mockImplementation(() => templates);
    jest.spyOn(provider as any, 'translateRGDToAPI').mockReturnValue([]);
    const connection = { applyMutation: jest.fn().mockResolvedValue(undefined) };
    return { provider, connection };
  }

  beforeEach(() => {
    templates = [component('rgd-tmpl', 'team-a')];
    complete = true;
    forbidden = [];
  });

  it('applies a full mutation when the refs key is missing, then deltas that re-emit everything', async () => {
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0].type).toBe('full');

    templates = [component('rgd-tmpl', 'team-b')];
    await provider.run();
    const delta = connection.applyMutation.mock.calls[1][0];
    expect(delta.type).toBe('delta');
    expect(delta.added[0].entity.spec.owner).toBe('team-b');
  });

  it('applies a full mutation for a complete but empty fetch on a cold cache', async () => {
    // Stale entities from before a restart are removed even when no cluster
    // has anything to offer any more.
    templates = [];
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0]).toEqual({ type: 'full', entities: [] });
    expect(cache.store.has('k8s-ingestor:rgd-refs')).toBe(true);

    templates = [component('rgd-tmpl', 'team-a')];
    await provider.run();
    expect(connection.applyMutation.mock.calls[1][0].type).toBe('delta');
  });

  it('keeps the full sync pending after an incomplete, empty fetch on a cold cache', async () => {
    templates = [];
    complete = false;
    const cache = makeCache();
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0].type).toBe('delta');
    expect(cache.store.has('k8s-ingestor:rgd-refs')).toBe(false);
  });

  it('does not apply a full mutation while a cluster cannot be read, and retries it', async () => {
    complete = false;
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0].type).toBe('delta');

    complete = true;
    await provider.run();
    expect(connection.applyMutation.mock.calls[1][0].type).toBe('full');
  });

  it('removes entities a cold, incomplete run upserted once a complete fetch no longer has them', async () => {
    const cache = makeCache();
    complete = false;
    const { provider, connection } = makeProvider(cache);
    await provider.connect(connection as any);
    await provider.run(); // cold, incomplete: upsert only, full sync deferred

    complete = true;
    templates = [];
    await provider.run(); // complete and empty: the full sync removes what was upserted
    expect(connection.applyMutation.mock.calls[1][0]).toEqual({ type: 'full', entities: [] });
    expect(cache.store.has('k8s-ingestor:rgd-refs')).toBe(true);
    expect(cache.store.has('k8s-ingestor:rgd-refs:cold-accepted')).toBe(false);
  });

  it('treats a 403 as unread for the grace period, then accepts it', async () => {
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    forbidden = ['bad'];
    await provider.run(); // 403 run 1: within grace, full sync deferred
    await provider.run(); // 403 run 2: within grace
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toEqual(['delta', 'delta']);
    await provider.run(); // 403 run 3: accepted
    expect(connection.applyMutation.mock.calls[2][0].type).toBe('full');
  });

  it('removes nothing while a 403 is within its grace period on a warm cache', async () => {
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run(); // cold and complete: full sync

    forbidden = ['bad'];
    templates = []; // looks deleted, but the cluster is only forbidden
    await provider.run();
    await provider.run();
    expect(connection.applyMutation.mock.calls[1][0].removed).toEqual([]);
    expect(connection.applyMutation.mock.calls[2][0].removed).toEqual([]);

    await provider.run(); // 403 accepted: now removed
    const removed = connection.applyMutation.mock.calls[3][0].removed;
    expect(removed.map((r: any) => r.entity.metadata.name)).toEqual(['rgd-tmpl']);
  });

  // Real RGDDataProvider over a fake cluster API, so both 403 paths (the RGD
  // list and the per-RGD CRD lookup) go through the fetcher and the tracker.
  describe.each([
    ['the RGD list', 'list'],
    ['the per-RGD CRD lookup', 'crd'],
  ])('a 403 on %s', (_label, path) => {
    it('removes nothing within the grace period, and a recovery restarts the grace period', async () => {
      let forbiddenPath: string | undefined;
      let rgdNames = ['web'];
      const fetcher = {
        getClusters: jest.fn(async () => ['c1']),
        fetchResources: jest.fn(async ({ resourcePath }: { resourcePath: string }) => {
          const isList = resourcePath.startsWith('kro.run/');
          if (forbiddenPath === (isList ? 'list' : 'crd')) {
            throw Object.assign(new Error('forbidden'), { statusCode: 403 });
          }
          return isList
            ? rgdNames.map(name => ({ metadata: { name, uid: name }, status: { state: 'Active' } }))
            : [{ spec: { group: 'kro.run', names: { kind: 'Web', plural: 'webs' }, versions: [] } }];
        }),
      };
      const provider = new RGDTemplateEntityProvider(
        { run: jest.fn() } as any,
        logger as any,
        config,
        fetcher as any,
        makeCache() as any,
      );
      jest
        .spyOn(provider as any, 'translateRGDToTemplate')
        .mockImplementation((rgd: any) => [component(rgd.metadata.name, 'team-a')]);
      jest.spyOn(provider as any, 'translateRGDToAPI').mockReturnValue([]);
      const connection = { applyMutation: jest.fn().mockResolvedValue(undefined) };
      await provider.connect(connection as any);
      const removedNames = () =>
        connection.applyMutation.mock.calls
          .at(-1)![0].removed?.map((r: any) => r.entity.metadata.name) ?? [];

      await provider.run(); // cold and complete: full sync with 'web'
      expect(connection.applyMutation.mock.calls[0][0].type).toBe('full');

      forbiddenPath = path;
      await provider.run(); // 403 run 1
      await provider.run(); // 403 run 2
      expect(removedNames()).toEqual([]);

      forbiddenPath = undefined; // access is back, and 'web' was deleted meanwhile
      rgdNames = [];
      await provider.run();
      expect(removedNames()).toEqual(['web']);

      rgdNames = ['web'];
      await provider.run(); // re-added
      forbiddenPath = path;
      await provider.run(); // a new 403 starts a fresh grace period: nothing removed
      await provider.run();
      expect(removedNames()).toEqual([]);
      await provider.run(); // third consecutive 403: accepted, now removed
      expect(removedNames()).toEqual(['web']);
    });
  });

  it('removes entities after a full sync and an empty fetch when no cache is supplied', async () => {
    const { provider, connection } = makeProvider(undefined);
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0].type).toBe('full');

    templates = [];
    await provider.run();
    const delta = connection.applyMutation.mock.calls[1][0];
    expect(delta.type).toBe('delta');
    expect(delta.removed.map((r: any) => r.entity.metadata.name)).toEqual(['rgd-tmpl']);
  });

  it('also removes them when no cache is supplied', async () => {
    complete = false;
    const { provider, connection } = makeProvider(undefined);
    await provider.connect(connection as any);
    await provider.run();

    complete = true;
    templates = [];
    await provider.run();
    expect(connection.applyMutation.mock.calls[1][0]).toEqual({ type: 'full', entities: [] });
  });
});

describe('KubernetesEntityProvider XRD discovery', () => {
  it('reads XRDs once per run and builds the lookups and workload types from that read', async () => {
    const xrdRead = { objects: [], complete: true, forbiddenClusters: [] };
    const fetchXrds = jest
      .spyOn(XRDDataProvider.prototype, 'fetchXRDObjectsWithStatus')
      .mockResolvedValue(xrdRead);
    const lookupArgs = jest.spyOn(XRDDataProvider.prototype, 'buildCompositeKindLookup');
    const workloadTypes = jest.spyOn(KubernetesDataProvider.prototype, 'buildBaseWorkloadTypesWithStatus');
    jest
      .spyOn(KubernetesDataProvider.prototype, 'fetchCRDMappingWithStatus')
      .mockResolvedValue({ mapping: {}, complete: true, forbiddenClusters: [] });
    jest.spyOn(KubernetesDataProvider.prototype, 'fetchForCluster').mockResolvedValue([]);
    const provider = new KubernetesEntityProvider(
      { run: jest.fn() } as any,
      logger,
      new ConfigReader({ kubernetesIngestor: { components: { enabled: true }, crossplane: { enabled: true } } }),
      { getClusters: jest.fn(async () => ['c1']) } as any,
      undefined,
      makeCache() as any,
    );
    await provider.connect({ applyMutation: jest.fn().mockResolvedValue(undefined) } as any);
    await provider.run();

    expect(fetchXrds).toHaveBeenCalledTimes(1);
    expect(lookupArgs).toHaveBeenCalledWith(xrdRead.objects);
    expect(workloadTypes).toHaveBeenCalledWith(xrdRead);
  });
});

describe('KubernetesEntityProvider with an incomplete XR/KRO kind lookup', () => {
  const xr = {
    apiVersion: 'ex.org/v1', kind: 'XDb', spec: { crossplane: {} },
    metadata: { name: 'db', namespace: 'default' }, clusterName: 'c1',
  };
  let lookupComplete: boolean;
  let lookup: Record<string, any>;
  let xrdForbidden: string[];

  function makeXrProvider(cache = makeCache(), gracePeriodRuns = 1) {
    jest.spyOn(XRDDataProvider.prototype, 'fetchXRDObjectsWithStatus')
      .mockImplementation(async () => ({ objects: [], complete: lookupComplete, forbiddenClusters: xrdForbidden }));
    jest.spyOn(XRDDataProvider.prototype, 'buildCompositeKindLookup').mockImplementation(async () => lookup);
    jest.spyOn(XRDDataProvider.prototype, 'buildClaimKindLookup').mockResolvedValue(new Set());
    jest.spyOn(KubernetesDataProvider.prototype, 'buildBaseWorkloadTypesWithStatus')
      .mockImplementation(async () => ({ types: [], complete: lookupComplete, forbiddenClusters: xrdForbidden }));
    jest.spyOn(KubernetesDataProvider.prototype, 'fetchCRDMappingWithStatus')
      .mockResolvedValue({ mapping: {}, complete: true, forbiddenClusters: [] });
    jest.spyOn(KubernetesDataProvider.prototype, 'fetchForCluster').mockResolvedValue([xr]);
    const provider = new KubernetesEntityProvider(
      { run: jest.fn() } as any,
      logger,
      new ConfigReader({
        kubernetesIngestor: {
          components: { enabled: true },
          crossplane: { enabled: true },
          kro: { enabled: false },
          orphanProtection: { gracePeriodRuns }, // 1: a 403 is accepted at once
        },
      }),
      { getClusters: jest.fn(async () => ['c1']) } as any,
      undefined,
      cache as any,
    );
    jest.spyOn(provider as any, 'translateCrossplaneCompositeToEntity')
      .mockResolvedValue([component('db-xr', 'team-a')]);
    jest.spyOn(provider as any, 'translateKubernetesObjectsToEntities')
      .mockResolvedValue([component('db-plain', 'team-a')]);
    const connection = { applyMutation: jest.fn().mockResolvedValue(undefined) };
    return { provider, connection };
  }
  const emitted = (connection: any) => connection.applyMutation.mock.calls.flatMap(
    (c: any[]) => (c[0].added ?? c[0].entities ?? []).map((e: any) => e.entity.metadata.name),
  );

  beforeEach(() => {
    lookupComplete = true;
    xrdForbidden = [];
    lookup = { 'xdb|ex.org|v1': { scope: 'Namespaced' } };
  });

  const removedNames = (connection: any) => connection.applyMutation.mock.calls.flatMap(
    (c: any[]) => (c[0].removed ?? []).map((e: any) => e.entity.metadata.name),
  );

  it('removes nothing for a skipped XR while the XRD 403 is within its grace period', async () => {
    const cache = makeCache();
    const first = makeXrProvider(cache, 3);
    await first.provider.connect(first.connection as any);
    await first.provider.run(); // db-xr recorded

    // A restarted provider (no retained lookup) whose XRD read is forbidden
    // on another cluster: the lookup misses XDb.
    xrdForbidden = ['c2'];
    lookup = {};
    const second = makeXrProvider(cache, 3);
    await second.provider.connect(second.connection as any);
    await second.provider.run(); // 403 run 1
    await second.provider.run(); // 403 run 2
    expect(removedNames(second.connection)).toEqual([]);
    expect(emitted(second.connection)).toEqual([]);
  });

  it('stops blocking removals once the XRD 403 outlasts the grace period, without emitting a plain workload', async () => {
    const cache = makeCache();
    const first = makeXrProvider(cache, 3);
    await first.provider.connect(first.connection as any);
    await first.provider.run(); // db-xr recorded

    xrdForbidden = ['c2'];
    lookup = {};
    const second = makeXrProvider(cache, 3);
    await second.provider.connect(second.connection as any);
    await second.provider.run();
    await second.provider.run();
    await second.provider.run(); // 403 run 3: accepted
    expect(removedNames(second.connection)).toEqual(['db-xr']);
    expect(emitted(second.connection)).not.toContain('db-plain');
  });

  it('full-syncs a cold cache once the XRD 403 is accepted, skipping the unclassifiable XR', async () => {
    xrdForbidden = ['c2'];
    lookup = {};
    const { provider, connection } = makeXrProvider(makeCache(), 2);
    await provider.connect(connection as any);
    await provider.run(); // within grace: no full sync
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).not.toContain('full');
    await provider.run(); // accepted
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toContain('full');
    expect(emitted(connection)).toEqual([]);
  });

  it('skips an event-bus upsert for an XR its incomplete lookup cannot classify', async () => {
    lookupComplete = false;
    lookup = {};
    const { provider, connection } = makeXrProvider();
    (provider as any).resourceFetcher.proxyKubernetesRequest = jest.fn(async () => ({ ...xr }));
    await provider.connect(connection as any);
    await provider.run();
    connection.applyMutation.mockClear();

    await (provider as any).deltaUpdateInner({
      action: 'upsert', apiVersion: 'ex.org/v1', kind: 'XDb', name: 'db', namespace: 'default', clusterName: 'c1',
    });
    expect(connection.applyMutation).not.toHaveBeenCalled();

    // Once a complete lookup has the kind, the event is translated as an XR.
    lookupComplete = true;
    lookup = { 'xdb|ex.org|v1': { scope: 'Namespaced' } };
    await provider.run();
    connection.applyMutation.mockClear();
    await (provider as any).deltaUpdateInner({
      action: 'upsert', apiVersion: 'ex.org/v1', kind: 'XDb', name: 'db', namespace: 'default', clusterName: 'c1',
    });
    expect(emitted(connection)).toEqual(['db-xr']);
  });

  it('keeps classifying an XR with the last complete lookup when the XRD read is partial', async () => {
    const { provider, connection } = makeXrProvider();
    await provider.connect(connection as any);
    await provider.run();
    expect(emitted(connection)).toContain('db-xr');

    lookupComplete = false;
    lookup = {}; // the XRD that serves XDb was on the unread cluster
    connection.applyMutation.mockClear();
    await provider.run();
    expect(emitted(connection)).toEqual(['db-xr']);
  });

  it('skips an XR it cannot classify instead of replacing it with a plain workload', async () => {
    lookupComplete = false;
    lookup = {};
    const { provider, connection } = makeXrProvider();
    await provider.connect(connection as any);
    await provider.run();
    expect(emitted(connection)).toEqual([]);
    expect(connection.applyMutation.mock.calls.flatMap(c => c[0].removed ?? [])).toEqual([]);
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).not.toContain('full');
  });

  it('classifies an XR missing from a complete lookup as a plain workload, as before', async () => {
    lookup = {};
    const { provider, connection } = makeXrProvider();
    await provider.connect(connection as any);
    await provider.run();
    expect(emitted(connection)).toContain('db-plain');
  });

  it('treats an RGD lookup with a forbidden cluster as incomplete', async () => {
    const { provider, connection } = makeXrProvider();
    (provider as any).config = new ConfigReader({
      kubernetesIngestor: { components: { enabled: true }, crossplane: { enabled: false }, kro: { enabled: true } },
    });
    jest.spyOn(RGDDataProvider.prototype, 'buildRGDLookupWithStatus')
      .mockResolvedValue({ lookup: {}, complete: true, forbiddenClusters: ['c2'] });
    const instance = {
      apiVersion: 'example.com/v1', kind: 'Web', clusterName: 'c1',
      metadata: { name: 'w1', namespace: 'default', labels: { 'kro.run/resource-graph-definition-id': 'web' } },
      kroData: { rgd: {}, crd: {} },
    };
    jest.spyOn(KubernetesDataProvider.prototype, 'fetchForCluster').mockResolvedValue([instance]);
    await provider.connect(connection as any);
    await provider.run();
    // Not re-emitted as an ordinary entity: skipped until the lookup is complete.
    expect(emitted(connection)).toEqual([]);
  });

  it('holds back the full sync while an RGD lookup 403 is within its grace period, then accepts it', async () => {
    const { provider, connection } = makeXrProvider(makeCache(), 2);
    (provider as any).config = new ConfigReader({
      kubernetesIngestor: {
        components: { enabled: true }, crossplane: { enabled: false }, kro: { enabled: true },
        orphanProtection: { gracePeriodRuns: 2 },
      },
    });
    jest.spyOn(RGDDataProvider.prototype, 'buildRGDLookupWithStatus')
      .mockResolvedValue({ lookup: {}, complete: true, forbiddenClusters: ['c2'] });
    const instance = {
      apiVersion: 'example.com/v1', kind: 'Web', clusterName: 'c1',
      metadata: { name: 'w1', namespace: 'default', labels: { 'kro.run/resource-graph-definition-id': 'web' } },
      kroData: { rgd: {}, crd: {} },
    };
    jest.spyOn(KubernetesDataProvider.prototype, 'fetchForCluster').mockResolvedValue([instance]);
    await provider.connect(connection as any);
    await provider.run(); // within grace
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).not.toContain('full');
    await provider.run(); // accepted: no longer blocks the full sync
    expect(connection.applyMutation.mock.calls.map(c => c[0].type)).toContain('full');
    expect(emitted(connection)).toEqual([]);
  });

  it('skips a confirmed KRO instance whose kind is missing from an incomplete RGD lookup', async () => {
    const { provider } = makeXrProvider();
    jest.spyOn(provider as any, 'translateKROInstanceToEntity').mockResolvedValue([component('w1-kro', 'team-a')]);
    const instance = {
      apiVersion: 'example.com/v1', kind: 'Web', clusterName: 'c1',
      metadata: { name: 'w1', namespace: 'default', labels: { 'kro.run/resource-graph-definition-id': 'web' } },
      kroData: { rgd: {}, crd: {} },
    };
    const classify = (rgdComplete: boolean) => (provider as any).classifyAndTranslateResource(
      instance, false, true, {}, {}, {}, { composite: true, rgd: rgdComplete },
    );
    expect(await classify(false)).toEqual({ entities: [], resourceType: 'uncertain' });
    expect((await classify(true)).resourceType).toBe('k8s'); // complete lookup: unchanged behaviour
  });
});

describe('KubernetesEntityProvider cluster discovery', () => {
  it('discovers clusters once per run, so every read covers the same clusters', async () => {
    const fetcher = {
      // A cluster joins between calls: a second call would see a different list.
      getClusters: jest.fn()
        .mockResolvedValueOnce(['c1'])
        .mockResolvedValue(['c1', 'c2']),
      fetchResources: jest.fn(async () => []),
    };
    jest.spyOn(KubernetesDataProvider.prototype, 'fetchForCluster').mockResolvedValue([]);
    const provider = new KubernetesEntityProvider(
      { run: jest.fn() } as any,
      logger,
      new ConfigReader({
        kubernetesIngestor: { components: { enabled: true }, crossplane: { enabled: true }, kro: { enabled: true } },
      }),
      fetcher as any,
      undefined,
      makeCache() as any,
    );
    await provider.connect({ applyMutation: jest.fn().mockResolvedValue(undefined) } as any);
    await provider.run();
    expect(fetcher.getClusters).toHaveBeenCalledTimes(1);

    await provider.run(); // the next run discovers again
    expect(fetcher.getClusters).toHaveBeenCalledTimes(2);
  });
});

describe('fetch completeness reporting', () => {
  // One cluster answers, the other fails with the given HTTP status.
  function fetcherFailing(status: number) {
    return {
      getClusters: jest.fn(async () => ['ok', 'bad']),
      fetchResources: jest.fn(async ({ clusterName }: { clusterName: string }) => {
        if (clusterName === 'bad') {
          throw Object.assign(new Error(`status ${status}`), { statusCode: status });
        }
        return [];
      }),
    };
  }

  const xrdConfig = new ConfigReader({ kubernetesIngestor: {} });
  const rgdConfig = new ConfigReader({ kubernetesIngestor: { kro: { enabled: true } } });
  const crdConfig = new ConfigReader({
    kubernetesIngestor: { genericCRDTemplates: { crds: ['widgets.example.com'] } },
  });

  it.each([
    ['XRD', () => new XRDDataProvider(fetcherFailing(503) as any, xrdConfig, logger).fetchXRDObjectsWithStatus()],
    ['RGD', () => new RGDDataProvider(fetcherFailing(503) as any, rgdConfig, logger as any).fetchRGDObjectsWithStatus()],
    ['CRD', () => new CRDDataProvider(fetcherFailing(503) as any, crdConfig, logger).fetchCRDObjectsWithStatus()],
  ])('%s: a transient cluster failure makes the result incomplete', async (_kind, fetch) => {
    expect((await fetch()).complete).toBe(false);
  });

  it.each([
    ['XRD', () => new XRDDataProvider(fetcherFailing(403) as any, xrdConfig, logger).fetchXRDObjectsWithStatus()],
    ['RGD', () => new RGDDataProvider(fetcherFailing(403) as any, rgdConfig, logger as any).fetchRGDObjectsWithStatus()],
    ['CRD', () => new CRDDataProvider(fetcherFailing(403) as any, crdConfig, logger).fetchCRDObjectsWithStatus()],
  ])('%s: a forbidden cluster is reported, not counted as a failed read', async (_kind, fetch) => {
    const result = await fetch();
    expect(result.complete).toBe(true);
    expect(result.forbiddenClusters).toEqual(['bad']);
  });

  it('RGD: a 403 on the per-RGD CRD lookup is reported as forbidden, and clears once readable', async () => {
    let crdForbidden = true;
    const fetcher = {
      getClusters: jest.fn(async () => ['c1']),
      fetchResources: jest.fn(async ({ resourcePath }: { resourcePath: string }) => {
        if (resourcePath.startsWith('kro.run/')) {
          return [{ metadata: { name: 'web', uid: 'web' }, status: { state: 'Active' } }];
        }
        if (crdForbidden) throw Object.assign(new Error('forbidden'), { statusCode: 403 });
        return [{ spec: { group: 'kro.run', names: { kind: 'Web', plural: 'webs' } } }];
      }),
    };
    const rgds = new RGDDataProvider(fetcher as any, rgdConfig, logger as any);
    expect(await rgds.fetchRGDObjectsWithStatus()).toEqual({
      objects: [],
      complete: true,
      forbiddenClusters: ['c1'],
    });

    crdForbidden = false;
    const retried = await rgds.fetchRGDObjectsWithStatus();
    expect(retried.complete).toBe(true);
    expect(retried.forbiddenClusters).toEqual([]);
    expect(retried.objects).toHaveLength(1);
  });

  it('CRD mapping: reports a forbidden cluster separately and a failed one as incomplete', async () => {
    const config = new ConfigReader({ kubernetesIngestor: {} });
    const forbidden = await new KubernetesDataProvider(fetcherFailing(403) as any, config, logger)
      .fetchCRDMappingWithStatus();
    expect(forbidden).toEqual({ mapping: {}, complete: true, forbiddenClusters: ['bad'] });

    const failed = await new KubernetesDataProvider(fetcherFailing(503) as any, config, logger)
      .fetchCRDMappingWithStatus();
    expect(failed.complete).toBe(false);
    expect(failed.forbiddenClusters).toEqual([]);
  });

  it.each([
    [403, 'reports it', { rgdForbidden: true }],
    [404, 'treats KRO as not installed', { rgdForbidden: false }],
  ])('fetchForCluster: a %s listing KRO RGDs %s', async (status, _label, expected) => {
    const config = new ConfigReader({
      kubernetesIngestor: {
        crossplane: { enabled: false },
        kro: { enabled: true, instances: { ingestAllInstances: true } },
      },
    });
    const fetcher = {
      getClusters: jest.fn(async () => ['c1']),
      fetchResources: jest.fn(async ({ resourcePath }: { resourcePath: string }) => {
        if (resourcePath.startsWith('kro.run/')) {
          throw Object.assign(new Error(`status ${status}`), { statusCode: status });
        }
        return [];
      }),
    };
    const fetchStatus = { rgdForbidden: false };
    await expect(
      new KubernetesDataProvider(fetcher as any, config, logger).fetchForCluster('c1', [], fetchStatus),
    ).resolves.toEqual(expect.any(Array));
    expect(fetchStatus).toEqual(expected);
  });

  it('fetchForCluster: a 403 listing RGDs for a labeled workload leaves it out and reports it', async () => {
    const config = new ConfigReader({
      kubernetesIngestor: { crossplane: { enabled: false }, kro: { enabled: true } },
    });
    const fetcher = {
      getClusters: jest.fn(async () => ['c1']),
      fetchResources: jest.fn(async ({ resourcePath }: { resourcePath: string }) => {
        if (resourcePath.startsWith('kro.run/v1alpha1/resourcegraphdefinitions')) {
          throw Object.assign(new Error('status 403'), { statusCode: 403 });
        }
        if (resourcePath.includes('webs')) {
          return [{
            apiVersion: 'kro.run/v1alpha1',
            kind: 'Web',
            metadata: { name: 'w1', namespace: 'default', labels: { 'kro.run/resource-graph-definition-id': 'web' } },
          }];
        }
        return [];
      }),
    };
    const fetchStatus = { rgdForbidden: false };
    const objects = await new KubernetesDataProvider(fetcher as any, config, logger).fetchForCluster(
      'c1', [{ group: 'kro.run', apiVersion: 'v1alpha1', plural: 'webs' }], fetchStatus,
    );
    expect(objects.find((o: any) => o.metadata?.name === 'w1')).toBeUndefined();
    expect(fetchStatus.rgdForbidden).toBe(true);
  });

  it('fetchForCluster: a 403 listing RGDs keeps a labeled built-in workload as an ordinary workload', async () => {
    const config = new ConfigReader({
      kubernetesIngestor: { crossplane: { enabled: false }, kro: { enabled: true } },
    });
    const fetcher = {
      getClusters: jest.fn(async () => ['c1']),
      fetchResources: jest.fn(async ({ resourcePath }: { resourcePath: string }) => {
        if (resourcePath.startsWith('kro.run/v1alpha1/resourcegraphdefinitions')) {
          throw Object.assign(new Error('status 403'), { statusCode: 403 });
        }
        if (resourcePath.includes('deployments')) {
          return [{
            apiVersion: 'apps/v1',
            kind: 'Deployment',
            metadata: { name: 'web-child', namespace: 'default', labels: { 'kro.run/resource-graph-definition-id': 'web' } },
          }];
        }
        return [];
      }),
    };
    const fetchStatus = { rgdForbidden: false };
    const objects = await new KubernetesDataProvider(fetcher as any, config, logger).fetchForCluster(
      'c1', [{ group: 'apps', apiVersion: 'v1', plural: 'deployments' }], fetchStatus,
    );
    const kept = objects.find((o: any) => o.metadata?.name === 'web-child');
    expect(kept).toBeDefined();
    expect(kept.kroData).toBeUndefined();
    expect(fetchStatus.rgdForbidden).toBe(true);
  });

  describe('fetchForCluster: classifying a labeled workload when the RGD read answers 403', () => {
    const config = new ConfigReader({
      kubernetesIngestor: { crossplane: { enabled: false }, kro: { enabled: true } },
    });
    const rgd = {
      metadata: { name: 'web', uid: 'web' },
      status: { state: 'Active' },
      spec: { schema: { group: 'example.com', kind: 'Web' } },
    };
    function setup(resources: Record<string, any[]>) {
      let forbidden = false;
      const fetcher = {
        getClusters: jest.fn(async () => ['c1']),
        fetchResources: jest.fn(async ({ resourcePath }: { resourcePath: string }) => {
          if (resourcePath.startsWith('kro.run/v1alpha1/resourcegraphdefinitions')) {
            if (forbidden) throw Object.assign(new Error('status 403'), { statusCode: 403 });
            return [rgd];
          }
          const key = Object.keys(resources).find(k => resourcePath.includes(k));
          return key ? resources[key] : [];
        }),
      };
      return { fetcher, forbid: () => { forbidden = true; } };
    }
    const labels = { 'kro.run/resource-graph-definition-id': 'web' };
    const ingress = { apiVersion: 'networking.k8s.io/v1', kind: 'Ingress', metadata: { name: 'web-ing', namespace: 'default', labels } };
    const childCr = { apiVersion: 'other.example.org/v1', kind: 'Cache', metadata: { name: 'web-cache', namespace: 'default', labels } };
    const instance = { apiVersion: 'example.com/v1', kind: 'Web', metadata: { name: 'w1', namespace: 'default', labels } };
    const types = [
      { group: 'networking.k8s.io', apiVersion: 'v1', plural: 'ingresses' },
      { group: 'other.example.org', apiVersion: 'v1', plural: 'caches' },
      { group: 'example.com', apiVersion: 'v1', plural: 'webs' },
    ];
    const names = (objects: any[]) => objects.map((o: any) => o.metadata?.name).sort();

    it('keeps a labeled workload in a protected built-in group even without a previous read', async () => {
      const { fetcher, forbid } = setup({ ingresses: [ingress] });
      forbid();
      const status = { rgdForbidden: false };
      const objects = await new KubernetesDataProvider(fetcher as any, config, logger)
        .fetchForCluster('c1', [types[0]], status, new Map());
      expect(names(objects)).toEqual(['web-ing']);
      expect(status.rgdForbidden).toBe(true);
    });

    it('uses the RGD from the last successful read to keep labeled children and leave out instances', async () => {
      const { fetcher, forbid } = setup({ ingresses: [ingress], caches: [childCr], webs: [instance] });
      const known = new Map<string, any>();
      const provider = new KubernetesDataProvider(fetcher as any, config, logger);
      expect(names(await provider.fetchForCluster('c1', types, { rgdForbidden: false }, known)))
        .toEqual(['w1', 'web-cache', 'web-ing']);

      forbid();
      const status = { rgdForbidden: false };
      const objects = await provider.fetchForCluster('c1', types, status, known);
      expect(names(objects)).toEqual(['web-cache', 'web-ing']); // the instance is left out
      expect(status.rgdForbidden).toBe(true);
    });

    it('leaves out a labeled custom resource it cannot classify', async () => {
      const { fetcher, forbid } = setup({ caches: [childCr] });
      forbid();
      const objects = await new KubernetesDataProvider(fetcher as any, config, logger)
        .fetchForCluster('c1', [types[1]], { rgdForbidden: false }, new Map());
      expect(names(objects)).toEqual([]);
    });
  });

  it('fetchForCluster: any other error listing KRO RGDs fails the cluster', async () => {
    const config = new ConfigReader({
      kubernetesIngestor: {
        crossplane: { enabled: false },
        kro: { enabled: true, instances: { ingestAllInstances: true } },
      },
    });
    const fetcher = {
      getClusters: jest.fn(async () => ['c1']),
      fetchResources: jest.fn(async () => {
        throw Object.assign(new Error('status 503'), { statusCode: 503 });
      }),
    };
    await expect(
      new KubernetesDataProvider(fetcher as any, config, logger).fetchForCluster('c1', []),
    ).rejects.toThrow('503');
  });

  it('ForbiddenClusterTracker.recordCluster tracks each cluster on its own', () => {
    const tracker = new ForbiddenClusterTracker(2);
    expect(tracker.recordCluster('a', true)).toBe('withinGrace');
    expect(tracker.recordCluster('b', false)).toBe('ok');
    expect(tracker.recordCluster('a', true)).toBe('accepted');
    expect(tracker.recordCluster('a', true)).toBe('ok');
    expect(tracker.recordCluster('a', false)).toBe('ok'); // recovered
    expect(tracker.recordCluster('a', true)).toBe('withinGrace');
  });

  it('ForbiddenClusterTracker accepts a 403 only after the grace period and resets on recovery', () => {
    const tracker = new ForbiddenClusterTracker(3);
    expect(tracker.record(['a'])).toEqual({ withinGrace: ['a'], accepted: [] });
    expect(tracker.record(['a'])).toEqual({ withinGrace: ['a'], accepted: [] });
    expect(tracker.record(['a'])).toEqual({ withinGrace: [], accepted: ['a'] });
    expect(tracker.record(['a'])).toEqual({ withinGrace: [], accepted: [] });
    expect(tracker.record([])).toEqual({ withinGrace: [], accepted: [] }); // recovered
    expect(tracker.record(['a'])).toEqual({ withinGrace: ['a'], accepted: [] }); // grace restarts
  });
});
