describe('ai-rules-plugin plugin exports', () => {
  describe('plugin exports', () => {
    it('should export aiRulesPlugin as default', async () => {
      const plugin = await import('./plugin');
      expect(plugin.default).toBeDefined();
      expect(plugin.aiRulesPlugin).toBeDefined();
    });

    it('should have the correct plugin ID', async () => {
      const plugin = await import('./plugin');
      expect(plugin.aiRulesPlugin.pluginId).toBe('ai-rules');
    });
  });

  describe('main entry point', () => {
    it('should export the plugin as default and the components', async () => {
      const index = await import('./index');
      expect(index.default).toBe(index.aiRulesPlugin);
      expect(index.AIRulesComponent).toBeDefined();
      expect(index.MCPServersComponent).toBeDefined();
      expect(index.AiInstructionsComponent).toBeDefined();
    });
  });

  describe('alpha entry point', () => {
    it('should re-export the plugin for existing /alpha imports', async () => {
      const alpha = await import('./alpha');
      const index = await import('./index');
      expect(alpha.default).toBe(index.default);
    });
  });
});
