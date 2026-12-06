# Installing the Template Builder Frontend Plugin

This guide will help you install and set up the Template Builder frontend plugin in your Backstage instance.

## Prerequisites

Before installing the plugin, ensure you have:

1. A working Backstage instance (version 1.30.0 or higher)
2. Access to modify your Backstage frontend configuration
3. The Backstage Scaffolder plugin installed and configured

## Installation Steps

### 1. Add the Package

Install the plugin package using your package manager:

```bash
yarn --cwd packages/app add @terasky/backstage-plugin-template-builder
```

### 2. Add the Plugin to Your App

The plugin supports the new frontend system only. Add it to your app (or rely on feature discovery):

```typescript
// packages/app/src/App.tsx
import { createApp } from '@backstage/frontend-defaults';
import templateBuilderPlugin from '@terasky/backstage-plugin-template-builder';

export default createApp({
  features: [
    // ... other features
    templateBuilderPlugin,
  ],
});
```

This automatically registers:

- the `/template-builder` page and the `/template-builder/edit/:namespace/:kind/:name` edit page
- the template builder API (`templateBuilderApiRef`)
- the template editor entity card (`entity-card:template-builder/template-editor`), shown on `Template` entities

!!! warning "Legacy frontend system no longer supported"
    The legacy frontend system (adding `<Route path="/template-builder" element={<TemplateBuilderPage />} />` to `App.tsx` and `<TemplateEditorCard />` to `EntityPage.tsx`) is no longer supported. This is a breaking change. The `/alpha` entry point still re-exports the plugin so existing imports keep working, but new code should import from the main entry point.

## Verification

After installation, verify that:

1. The plugin appears in your package.json dependencies
2. The `/template-builder` route is accessible
3. The editor loads without errors
4. Field extensions are properly discovered
5. Actions appear in the action palette

## Next Steps

After successful installation, proceed to:

- [Configuration Guide](./configure.md) - Configure default settings
- [Overview](../overview.md) - Learn about all features

## Support

For additional help:

- Check the [GitHub Issues](https://github.com/TeraSky-OSS/backstage-plugins/issues)
- Review the plugin documentation
- Contact the TeraSky support team
