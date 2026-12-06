describe('kro-resources plugin exports', () => {
  describe('plugin exports', () => {
    it('should export kroResourcesPlugin as default', async () => {
      const plugin = await import('./plugin');
      expect(plugin.default).toBeDefined();
      expect(plugin.kroResourcesPlugin).toBeDefined();
      expect(plugin.default).toBe(plugin.kroResourcesPlugin);
    });

    it('should export the plugin, filters and API from the main entry point', async () => {
      const index = await import('./index');
      expect(index.default).toBe(index.kroResourcesPlugin);
      expect(index.isKroAvailable).toBeDefined();
      expect(index.kroApiRef).toBeDefined();
      expect(index.KroApiClient).toBeDefined();
    });

    it('should keep the /alpha entry point as a re-export', async () => {
      const alpha = await import('./alpha');
      const index = await import('./index');
      expect(alpha.default).toBe(index.default);
      expect(alpha.kroResourcesPlugin).toBe(index.kroResourcesPlugin);
    });
  });

  describe('plugin configuration', () => {
    it('should have correct pluginId', async () => {
      const plugin = await import('./plugin');
      expect(plugin.kroResourcesPlugin.pluginId).toBe('kro-resources');
    });
  });
});
