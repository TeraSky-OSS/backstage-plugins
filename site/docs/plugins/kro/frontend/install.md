# Installing the KRO Resources Frontend Plugin

## Prerequisites

- Backstage application
- KRO Resources backend plugin (`@terasky/backstage-plugin-kro-resources-backend`)
- Kubernetes plugin

## Installation Steps

1. Install the plugin package:

```bash
# From your Backstage root directory
yarn --cwd packages/app add @terasky/backstage-plugin-kro-resources-frontend
```

### 2. Add the Plugin to Your App

The plugin supports only the new frontend system. With feature discovery enabled (`app.packages: all`), installing the package is enough. Otherwise add it to your app's features:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import kroResourcesPlugin from '@terasky/backstage-plugin-kro-resources-frontend';

export default createApp({
  features: [
    // ...
    kroResourcesPlugin,
  ],
});
```

The plugin adds its overview card and its Resources Table (`/kro-resources-table`) and Resources Graph (`/kro-resources-graph`) tabs to KRO entity pages by itself, and registers the `kroApiRef` API; no `EntityPage.tsx` routes or `apis.ts` factories are needed.

> **Breaking change:** the legacy frontend system is no longer supported. The `KroOverviewCard`, `KroResourceTable` and `KroResourceGraph` components were removed. Import the plugin from the main entry point; the `/alpha` entry point still re-exports it for existing imports.

## Verification

After installation, verify that:

1. The plugin appears in your package.json dependencies
2. The plugin is included in your app (or feature discovery is enabled)
3. The KRO tabs appear for appropriate entity types
4. The permission checks are working as expected

## Troubleshooting

Common issues and solutions:

1. **Missing Tabs**: Ensure the entity has the correct component type
2. **Permission Issues**: Verify the permissions backend is properly configured
3. **Resource Loading**: Check the Kubernetes Ingestor configuration
