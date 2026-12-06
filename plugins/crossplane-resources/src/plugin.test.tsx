describe('crossplane-resources plugin exports', () => {
  describe('plugin exports', () => {
    it('should export crossplaneResourcesPlugin as default', async () => {
      const plugin = await import('./plugin');
      expect(plugin.default).toBeDefined();
      expect(plugin.crossplaneResourcesPlugin).toBeDefined();
      expect(plugin.default).toBe(plugin.crossplaneResourcesPlugin);
    });

    it('should export the plugin, filters and API from the main entry point', async () => {
      const index = await import('./index');
      expect(index.default).toBe(index.crossplaneResourcesPlugin);
      expect(index.isCrossplaneAvailable).toBeDefined();
      expect(index.crossplaneApiRef).toBeDefined();
      expect(index.CrossplaneApiClient).toBeDefined();
    });

    it('should keep the /alpha entry point as a re-export', async () => {
      const alpha = await import('./alpha');
      const index = await import('./index');
      expect(alpha.default).toBe(index.default);
      expect(alpha.crossplaneResourcesPlugin).toBe(index.crossplaneResourcesPlugin);
    });
  });

  describe('plugin configuration', () => {
    it('should have correct pluginId', async () => {
      const plugin = await import('./plugin');
      expect(plugin.crossplaneResourcesPlugin.pluginId).toBe('crossplane-resources');
    });
  });
});
