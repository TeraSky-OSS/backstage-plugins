# Installing VCF Operations Frontend Plugin

This guide walks you through installing the VCF Operations Frontend plugin in your Backstage application.

## Prerequisites
- VCF Operations Backend plugin installed and configured

## Installation Steps

### 1. Install the Package

Add the frontend plugin to your Backstage application:

```bash
# From your Backstage root directory
yarn --cwd packages/app add @terasky/backstage-plugin-vcf-operations
```
  
### 2. Add the Plugin to Your App

The plugin is built for the new Backstage frontend system. Add it to the `features` of your app in `packages/app/src/App.tsx`:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import vcfOperationsPlugin from '@terasky/backstage-plugin-vcf-operations';

export default createApp({
  features: [
    // ... other features
    vcfOperationsPlugin,
  ],
});
```

If your app uses feature discovery (`app.packages: all` in `app-config.yaml`), the plugin is picked up automatically once the package is installed and this step is not needed.

The plugin provides these extensions, so no `apis.ts` or `EntityPage.tsx` changes are required:

| Extension | Kind | Details |
|-----------|------|---------|
| `vcfOperationsApi` | API | Registers `vcfOperationsApiRef` backed by `VcfOperationsClient` |
| `vcfOperationsContent` | Entity tab "VCF Operations" | Path `/vcf-operations`; shown for entities with the `terasky.backstage.io/vcf-automation-resource-type` annotation |

!!! warning "Legacy frontend system no longer supported"
    The legacy frontend system exports (the `createPlugin`-based `vcfOperationsPlugin`,
    `VCFOperationsExplorerPage`, `VCFOperationsExplorerComponent`) and the `rootRouteRef` export have
    been removed. This is a breaking change: apps on the legacy frontend system must migrate to the new
    frontend system to use this plugin. The `/alpha` entry point still works and re-exports the main
    entry point, but new code should import from `@terasky/backstage-plugin-vcf-operations`.

## Verification

### 1. Start the Frontend

Start your Backstage frontend to ensure the plugin loads correctly:

```bash
yarn start
```

### 2. Check Plugin Registration

Verify the plugin appears in your Backstage instance:

1. Navigate to an entity with VCF Operations support
2. Look for the "Metrics" or "VCF Operations" tab
3. Check that the tab loads without errors

### 3. Test Functionality

Test the core functionality:

1. Select different metrics categories
2. Try different time ranges and aggregation options
3. Verify auto-refresh functionality
4. Test manual refresh button

## Common Installation Issues

### Permission Errors

If you see permission denied errors:

1. Verify backend plugin is installed and configured
2. Check permission configuration in app-config.yaml
3. Ensure user has required permissions

### Component Not Found Errors

If components don't load:

```bash
# Verify plugin packages are installed
yarn list @terasky/backstage-plugin-vcf-operations
yarn list @terasky/backstage-plugin-vcf-operations-common

# Reinstall if necessary
yarn cache clean
yarn install
```

### Theme Integration Issues

If styling appears broken:

1. Ensure your app uses a Backstage UI (`@backstage/ui`) version compatible with the plugin
2. Check for theme conflicts
3. Verify CSS import order
4. Test with default Backstage theme

## Next Steps

After successful installation:

1. **[Configure the Frontend](configure.md)** - Set up component options and permissions
2. **Test Integration** - Verify functionality with your VCF Operations environment
3. **Customize Styling** - Adapt the interface to match your organization's branding
4. **Train Users** - Provide documentation and training for end users

## Getting Help

If you encounter issues during installation:

1. Verify all prerequisites are met
2. Review browser console for detailed error messages
3. Ensure backend plugin is properly configured
4. Test with a minimal configuration first

The VCF Operations Frontend plugin provides a powerful interface for infrastructure monitoring - once installed and configured, your teams can start monitoring VCF Operations metrics directly within Backstage!