describe('devpod-plugin plugin exports', () => {
  describe('plugin exports', () => {
    it('should export devpodPlugin as default', async () => {
      const plugin = await import('./plugin');
      expect(plugin.default).toBeDefined();
      expect(plugin.devpodPlugin).toBeDefined();
    });
  });

  describe('plugin configuration', () => {
    it('should have correct pluginId', async () => {
      const plugin = await import('./plugin');
      expect(plugin.devpodPlugin.pluginId).toBe('devpod');
    });
  });

  describe('main entry point', () => {
    it('should export the plugin as default and the components', async () => {
      const index = await import('./index');
      expect(index.default).toBe(index.devpodPlugin);
      expect(index.DevpodProvider).toBeDefined();
      expect(index.DevpodComponent).toBeDefined();
      expect(index.isDevpodAvailable).toBeDefined();
    });
  });

  describe('alpha entry point', () => {
    it('should re-export the plugin for existing /alpha imports', async () => {
      const alpha = await import('./alpha');
      const index = await import('./index');
      expect(alpha.default).toBe(index.default);
      expect(alpha.devpodPlugin).toBe(index.devpodPlugin);
    });
  });
});
