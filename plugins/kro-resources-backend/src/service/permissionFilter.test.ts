import { KroResourceTableRow } from '@terasky/backstage-plugin-kro-common';
import { filterResourcesByPermission } from './permissionFilter';

const row = (
  type: KroResourceTableRow['type'],
  uid: string,
  parentId?: string,
): KroResourceTableRow => ({
  type,
  name: uid,
  group: 'g',
  kind: type,
  status: { synced: true, ready: true, conditions: [] },
  createdAt: '',
  resource: { metadata: { uid } } as any,
  level: parentId ? 1 : 0,
  parentId,
});

describe('filterResourcesByPermission', () => {
  const result = {
    resources: [row('Instance', 'inst'), row('Resource', 'res', 'inst')],
    supportingResources: [{ kind: 'ResourceGraphDefinition' } as any],
  };

  it('shows kept rows at the top level when their parent was removed', () => {
    const { resources } = filterResourcesByPermission(result, {
      instances: false,
      rgds: false,
      resources: true,
    });

    expect(resources).toEqual([
      expect.objectContaining({ name: 'res', parentId: undefined, level: 0 }),
    ]);
  });

  it('keeps the hierarchy when the parent is allowed', () => {
    const { resources } = filterResourcesByPermission(result, {
      instances: true,
      rgds: false,
      resources: true,
    });

    expect(resources[1]).toEqual(
      expect.objectContaining({ name: 'res', parentId: 'inst', level: 1 }),
    );
  });

  it('removes supporting resources without the RGD permission', () => {
    const { supportingResources } = filterResourcesByPermission(result, {
      instances: true,
      rgds: false,
      resources: true,
    });

    expect(supportingResources).toEqual([]);
  });
});
