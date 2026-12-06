# Installing the ScaleOps Frontend Plugin

This guide will help you install and set up the ScaleOps frontend plugin in your Backstage instance.

## Prerequisites

Before installing the frontend plugin, ensure you have:

1. A working Backstage instance
2. **ScaleOps Backend Plugin** installed and configured (required)
3. Access to a ScaleOps instance

## Installation Steps

### 1. Install Backend Plugin First

The frontend plugin requires the backend plugin to be installed and configured. See the [Backend Installation Guide](../backend/install.md) if not already done.

### 2. Add the Frontend Package

Install the plugin package:

```bash
yarn --cwd packages/app add @terasky/backstage-plugin-scaleops-frontend
```

### 3. Add the Plugin to Your App

Add the plugin to the features of your app in `packages/app/src/App.tsx`:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import scaleopsPlugin from '@terasky/backstage-plugin-scaleops-frontend';

export default createApp({
  features: [
    // ... other features
    scaleopsPlugin,
  ],
});
```

The plugin provides two extensions, both shown only for entities with the `backstage.io/kubernetes-label-selector` annotation (`isScaleopsAvailable`):

- `entity-content:scaleops/scaleops.dashboard` - the "ScaleOps Dashboard" tab at `/scaleops`
- `entity-card:scaleops/scaleops.overview` - the ScaleOps summary card on the entity overview page

No manual route or entity page configuration is needed. If your app uses feature discovery, installing the package is enough.

!!! warning "Legacy frontend system no longer supported"
    The plugin supports the new frontend system only. The legacy frontend system exports (`createPlugin`-based `scaleopsPlugin`, and the `ScaleOpsDashboard` / `ScaleopsCard` components for `EntityPage.tsx`) were removed. This is a breaking change. The `/alpha` entry point still re-exports the plugin so existing imports keep working, but new code should import from the main entry point.

### 4. Configure Entity Annotations

Add the required annotation to your component entities in `catalog-info.yaml`:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: my-service
  annotations:
    backstage.io/kubernetes-label-selector: 'app=my-service,env=prod'
spec:
  type: service
  lifecycle: production
```

## Verification

After installation, verify that:

1. The plugin appears in your package.json dependencies
2. The ScaleOps tab appears on entities with the kubernetes label selector annotation
3. Cost data is being displayed correctly
4. Dashboard links work (if enabled in backend config)

### Testing the Installation

1. **Check Entity Page**
   - Navigate to a component with `backstage.io/kubernetes-label-selector` annotation
   - Look for the "ScaleOps" tab
   - Verify data loads without errors

2. **Check Browser Console**
   - No error messages related to ScaleOps
   - API calls to `/api/scaleops/api/*` succeed

## Next Steps

After successful installation:

1. Configure backend plugin settings (see [Backend Configuration](../backend/configure.md))
2. Add annotations to more entities
3. Enable dashboard links (optional)
4. Start monitoring costs and optimizations

For configuration options, proceed to the [Configuration Guide](./configure.md).
