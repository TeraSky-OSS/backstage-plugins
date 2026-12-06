import { Entity } from '@backstage/catalog-model';
import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { KubernetesEntityProvider, XRDTemplateEntityProvider } from './EntityProvider';
import { RGDTemplateEntityProvider } from './RGDTemplateEntityProvider';
import { KubernetesDataProvider } from './KubernetesDataProvider';
import { XRDDataProvider } from './XRDDataProvider';
import { CRDDataProvider } from './CRDDataProvider';
import { RGDDataProvider } from './RGDDataProvider';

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

  function makeProvider(cache?: ReturnType<typeof makeCache>) {
    const fetcher = {
      getClusters: jest.fn(async () => {
        if (clusters instanceof Error) throw clusters;
        return clusters;
      }),
    };
    jest
      .spyOn(KubernetesDataProvider.prototype, 'buildBaseWorkloadTypes')
      .mockResolvedValue([]);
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
});

describe('XRDTemplateEntityProvider delta sync', () => {
  const config = new ConfigReader({
    kubernetesIngestor: { crossplane: { enabled: true } },
  });
  let templates: Entity[];
  let complete: boolean;

  function makeProvider(cache: ReturnType<typeof makeCache>) {
    jest
      .spyOn(XRDDataProvider.prototype, 'fetchXRDObjectsWithStatus')
      .mockImplementation(async () => ({ objects: [{}], complete }));
    jest
      .spyOn(CRDDataProvider.prototype, 'fetchCRDObjectsWithStatus')
      .mockResolvedValue({ objects: [], complete: true });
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

  it('keeps the full sync pending after an empty fetch on a cold cache', async () => {
    templates = [];
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0].type).toBe('delta');

    templates = [component('tmpl', 'team-a')];
    await provider.run();
    expect(connection.applyMutation.mock.calls[1][0].type).toBe('full');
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

  function makeProvider(cache: ReturnType<typeof makeCache>) {
    jest
      .spyOn(RGDDataProvider.prototype, 'fetchRGDObjectsWithStatus')
      .mockImplementation(async () => ({ objects: [{}], complete }));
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

  it('keeps the full sync pending after an empty fetch on a cold cache', async () => {
    templates = [];
    const { provider, connection } = makeProvider(makeCache());
    await provider.connect(connection as any);
    await provider.run();
    expect(connection.applyMutation.mock.calls[0][0].type).toBe('delta');

    templates = [component('rgd-tmpl', 'team-a')];
    await provider.run();
    expect(connection.applyMutation.mock.calls[1][0].type).toBe('full');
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
  ])('%s: a forbidden cluster still counts as read', async (_kind, fetch) => {
    expect((await fetch()).complete).toBe(true);
  });
});
