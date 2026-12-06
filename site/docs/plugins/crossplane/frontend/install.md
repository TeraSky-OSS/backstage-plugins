# Installing the Crossplane Resources Frontend Plugin

This guide will help you install and set up the Crossplane Resources frontend plugin in your Backstage instance.

## Prerequisites

Before installing the frontend plugin, ensure you have:

1. A working Backstage instance
2. The Kubernetes Ingestor plugin installed and configured
3. The Crossplane Resources backend plugin (`@terasky/backstage-plugin-crossplane-resources-backend`) installed

## Installation Steps

### 1. Add the Package

Install the frontend plugin package using your package manager:

```bash
yarn --cwd packages/app add @terasky/backstage-plugin-crossplane-resources-frontend
```

### 2. Add the Plugin to Your App

The plugin supports only the new frontend system. With feature discovery enabled (`app.packages: all`), installing the package is enough. Otherwise add it to your app's features:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import crossplaneResourcesPlugin from '@terasky/backstage-plugin-crossplane-resources-frontend';

export default createApp({
  features: [
    // ...
    crossplaneResourcesPlugin,
  ],
});
```

The plugin adds everything to matching entity pages by itself; no `EntityPage.tsx` routes or `apis.ts` factories are needed:

- The Crossplane overview card, and the Resources Table (`/crossplane-resources-table`) and Resources Graph (`/crossplane-resources-graph`) tabs, on entities with Crossplane annotations. They pick the Crossplane v1 or v2 view from the entity.
- The Managed Resource Definitions card and tab (`/crossplane-mrd`) on Crossplane provider entities.
- The `crossplaneApiRef` API, backed by `CrossplaneApiClient`.

> **Breaking change:** the legacy frontend system is no longer supported. The `CrossplaneResourcesTableSelector`, `CrossplaneResourceGraphSelector`, `CrossplaneOverviewCardSelector`, `CrossplaneV1*` and `CrossplaneV2*` components were removed, and the API no longer needs to be registered in `apis.ts`. Import the plugin from the main entry point; the `/alpha` entry point still re-exports it for existing imports.

## Verification

After installation, verify that:

1. The plugin appears in your package.json dependencies
2. The plugin is included in your app (or feature discovery is enabled)
3. The Crossplane tabs appear for appropriate entity types
4. The permission checks are working as expected

## Troubleshooting

Common issues and solutions:

1. **Missing Tabs**: Ensure the entity has the correct component type
2. **Permission Issues**: Verify the permissions backend is properly configured
3. **Resource Loading**: Check the Kubernetes Ingestor configuration
