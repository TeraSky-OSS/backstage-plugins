import springInitializerPluginDefault, {
  springInitializerPlugin,
  springInitializerExtension,
} from './plugin';

describe('plugin exports', () => {
  it('should export springInitializerPlugin', () => {
    expect(springInitializerPlugin).toBeDefined();
  });

  it('should export springInitializerPlugin as default', () => {
    expect(springInitializerPluginDefault).toBe(springInitializerPlugin);
  });

  it('should export springInitializerExtension', () => {
    expect(springInitializerExtension).toBeDefined();
  });
});
