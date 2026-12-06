describe('educates plugin exports', () => {
  describe('plugin exports', () => {
    it('should export educatesPlugin as default', async () => {
      const alpha = await import('./plugin');
      expect(alpha.default).toBeDefined();
      expect(alpha.educatesPlugin).toBeDefined();
    });

    it('should export educatesApi', async () => {
      const alpha = await import('./plugin');
      expect(alpha.educatesApi).toBeDefined();
    });

    it('should export educatesPage', async () => {
      const alpha = await import('./plugin');
      expect(alpha.educatesPage).toBeDefined();
    });

  });

  describe('plugin configuration', () => {
    it('should have correct pluginId', async () => {
      const alpha = await import('./plugin');
      expect(alpha.educatesPlugin.pluginId).toBe('educates');
    });

    it('should include header actions blueprint', async () => {
      const alpha = await import('./plugin');
      expect(alpha.educatesHeaderActions).toBeDefined();
    });

    it('should include API blueprint', async () => {
      const alpha = await import('./plugin');
      expect(alpha.educatesApi).toBeDefined();
    });

    it('should include page blueprint', async () => {
      const alpha = await import('./plugin');
      expect(alpha.educatesPage).toBeDefined();
    });

  });
});

describe('educates entry points', () => {
  it('should export the plugin as default from the main entry point', async () => {
    const index = await import('./index');
    expect(index.default).toBe(index.educatesPlugin);
    expect(index.educatesApiRef).toBeDefined();
  });

  it('should re-export the plugin for existing /alpha imports', async () => {
    const alpha = await import('./alpha');
    const index = await import('./index');
    expect(alpha.default).toBe(index.default);
  });
});
