import templateBuilderPluginDefault, {
  templateBuilderPlugin,
  templateBuilderApi,
  templateBuilderPage,
  templateBuilderEditPage,
  templateEditorEntityCard,
} from './plugin';

describe('template-builder', () => {
  it('should export plugin', () => {
    expect(templateBuilderPlugin).toBeDefined();
  });

  it('should export the plugin as default', () => {
    expect(templateBuilderPluginDefault).toBe(templateBuilderPlugin);
  });

  it('should export its extensions', () => {
    expect(templateBuilderApi).toBeDefined();
    expect(templateBuilderPage).toBeDefined();
    expect(templateBuilderEditPage).toBeDefined();
    expect(templateEditorEntityCard).toBeDefined();
  });
});
