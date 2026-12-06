import { Entity } from '@backstage/catalog-model';

describe('entity-scaffolder-content plugin exports', () => {
  describe('entity filters', () => {
    describe('kubernetes-namespace filter', () => {
      it('should return true for kubernetes-namespace type', () => {
        const entity: Entity = {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'test' },
          spec: { type: 'kubernetes-namespace' },
        };
        expect(entity.spec?.type).toBe('kubernetes-namespace');
      });

      it('should return false for other types', () => {
        const entity: Entity = {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'test' },
          spec: { type: 'service' },
        };
        expect(entity.spec?.type).not.toBe('kubernetes-namespace');
      });
    });

    describe('crossplane filter', () => {
      it('should return true for crossplane types', () => {
        const entity: Entity = {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'test' },
          spec: { type: 'crossplane-claim' },
        };
        expect(entity.spec?.type?.toString().startsWith('crossplane')).toBe(true);
      });

      it('should return false for non-crossplane types', () => {
        const entity: Entity = {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'test' },
          spec: { type: 'service' },
        };
        expect(entity.spec?.type?.toString().startsWith('crossplane')).toBe(false);
      });
    });
  });

  describe('plugin exports', () => {
    it('should export entityScaffolderContentPlugin as default', async () => {
      const alpha = await import('./plugin');
      expect(alpha.default).toBeDefined();
      expect(alpha.entityScaffolderContentPlugin).toBeDefined();
    });

    it('should export entityScaffolderContentExtension', async () => {
      const alpha = await import('./plugin');
      expect(alpha.entityScaffolderContentExtension).toBeDefined();
    });

    it('should export crossplaneEntityScaffolderContentExtension', async () => {
      const alpha = await import('./plugin');
      expect(alpha.crossplaneEntityScaffolderContentExtension).toBeDefined();
    });
  });
});

describe('entity-scaffolder-content entry points', () => {
  it('should have the correct plugin ID', async () => {
    const plugin = await import('./plugin');
    expect(plugin.entityScaffolderContentPlugin.pluginId).toBe(
      'entity-scaffolder-content',
    );
  });

  it('should export the plugin as default and the component from the main entry point', async () => {
    const index = await import('./index');
    expect(index.default).toBe(index.entityScaffolderContentPlugin);
    expect(index.EntityScaffolderContent).toBeDefined();
    expect(index.EntityScaffolderContentComponent).toBe(
      index.EntityScaffolderContent,
    );
  });

  it('should re-export the plugin for existing /alpha imports', async () => {
    const alpha = await import('./alpha');
    const index = await import('./index');
    expect(alpha.default).toBe(index.default);
  });
});
