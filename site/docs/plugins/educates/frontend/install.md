# Installing the Educates Frontend Plugin

This guide will help you install and set up the Educates frontend plugin in your Backstage instance.

## Prerequisites

Before installing the plugin, ensure you have:

1. A working Backstage instance
2. The Educates backend plugin installed and configured
3. Access to one or more Educates training portals

## Installation Steps

### 1. Add the Package

Install the plugin package using yarn:

```bash
yarn --cwd packages/app add @terasky/backstage-plugin-educates
```

### 2. Add the Plugin to Your App

The plugin supports only the new frontend system. With feature discovery enabled (`app.packages: all`), installing the package is enough. Otherwise add it to your app's features:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import educatesPlugin from '@terasky/backstage-plugin-educates';

export default createApp({
  features: [
    // ...
    educatesPlugin,
  ],
});
```

The plugin registers the Educates Workshops page at `/educates` with its navigation entry, header links and API client by itself; no `App.tsx` routes or `Root.tsx` sidebar items are needed.

> **Breaking change:** the legacy frontend system is no longer supported. The `createPlugin`-based plugin and its `EducatesPage` routable extension were removed. Import the plugin from the main entry point; the `/alpha` entry point still re-exports it for existing imports.

## Verification

After installation, verify that:

1. The plugin appears in your package.json dependencies
2. The Educates Workshops link appears in your sidebar
3. The workshops page loads successfully
4. You can view available workshops from your training portals

## Troubleshooting

Common issues and solutions:

1. **Page Not Found**
    - Ensure the plugin is included in your app's features (or discovered through `app.packages`)
    - Check that `page:educates` is not disabled in `app.extensions`
    - Check that the page path is `/educates` (or the path you configured)

2. **No Workshops Displayed**
    - Confirm backend plugin is installed and configured
    - Check training portal configuration
    - Verify permissions are properly set up

For configuration options and customization, proceed to the [Configuration Guide](./configure.md).
