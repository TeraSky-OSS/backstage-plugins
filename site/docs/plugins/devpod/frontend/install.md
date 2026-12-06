# Installing the DevPod Frontend Plugin

This guide will help you install and set up the DevPod frontend plugin in your Backstage instance.

## Prerequisites

Before installing the plugin, ensure you have:

1. A working Backstage instance
2. DevPod installed on your development machine(s)
3. Access to modify your Backstage frontend configuration
4. [Backstage UI](https://ui.backstage.io) styles loaded in your app — this plugin's components are built with `@backstage/ui`, which requires `import '@backstage/ui/css/styles.css';` somewhere in your app's entry point (e.g. `packages/app/src/index.tsx`). Most recent Backstage apps already have this from the `new-frontend-plugin` app template; if the plugin's components render unstyled, add the import.

## Installation Steps

### 1. Add the Package

Install the plugin package using your package manager:

```bash
yarn --cwd packages/app add @terasky/backstage-plugin-devpod
```

### 2. Add the Plugin to Your App

The plugin supports only the new frontend system. With feature discovery enabled (`app.packages: all`), installing the package is enough. Otherwise add it to your app's features:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import devpodPlugin from '@terasky/backstage-plugin-devpod';

export default createApp({
  features: [
    // ...
    devpodPlugin,
  ],
});
```

The plugin adds its Remote Development card (`entity-card:devpod/devpod`) to the overview of entities whose `backstage.io/source-location` annotation starts with `url:`; no `EntityPage.tsx` changes are needed.

> **Breaking change:** the legacy frontend system is no longer supported. The `createPlugin`-based plugin and its `DevpodComponent`/`DevpodProvider` component extensions were removed. Import the plugin from the main entry point; the `/alpha` entry point still re-exports it for existing imports. The `DevpodComponent` and `DevpodProvider` React components and `isDevpodAvailable` are still exported for use in your own extensions.

## Verification

After installation, verify that:

1. The plugin appears in your package.json dependencies
2. The DevPod button appears on component overview pages
3. The IDE selection functionality works correctly
4. The CLI command display is accurate

## Troubleshooting

Common issues and solutions:

1. **Missing DevPod Button**
    - Ensure the plugin is included in your app's features (or discovered through `app.packages`)
    - Check if the entity meets the availability conditions (`isDevpodAvailable`)
    - Check that `entity-card:devpod/devpod` is not disabled in `app.extensions`

2. **IDE Selection Issues**
    - Confirm DevPod installation on your machine
    - Check the supported IDE list
    - Verify your default IDE configuration

For configuration options and customization, proceed to the [Configuration Guide](./configure.md).
