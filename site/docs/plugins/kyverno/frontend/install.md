# Installing the Kyverno Policy Reports Frontend Plugin

This guide will help you install and set up the Kyverno Policy Reports frontend plugin in your Backstage instance.

## Prerequisites

Before installing the plugin, ensure you have:

1. A working Backstage instance
2. Kyverno installed in your Kubernetes cluster(s)
3. The Kyverno Policy Reports backend plugin (`@terasky/backstage-plugin-kyverno-policy-reports-backend`) installed


## Installation Steps

### 1. Add the Package

Install the plugin package using yarn:

```bash
yarn --cwd packages/app add @terasky/backstage-plugin-kyverno-policy-reports
```

### 2. Add the Plugin to Your App

The plugin supports only the new frontend system. With feature discovery enabled (`app.packages: all`), installing the package is enough. Otherwise add it to your app's features:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import kyvernoPolicyReportsPlugin from '@terasky/backstage-plugin-kyverno-policy-reports';

export default createApp({
  features: [
    // ...
    kyvernoPolicyReportsPlugin,
  ],
});
```

The plugin adds its overview cards and Kyverno Policy Reports tabs to matching entity pages by itself; no `EntityPage.tsx` routes are needed:

- Kubernetes entities that are not Crossplane claims or XRs get the `kyverno.overview` card and the `/kyverno-policy-reports` tab.
- Crossplane claims and XRs (`spec.type` of `crossplane-claim` or `crossplane-xr`) get the `kyverno.crossplane-overview` card and the `/kyverno-crossplane-policy-reports` tab.

> **Breaking change:** the legacy frontend system is no longer supported. The `KyvernoPolicyReportsTable`, `KyvernoOverviewCard`, `KyvernoCrossplanePolicyReportsTable` and `KyvernoCrossplaneOverviewCard` components were removed. Import the plugin from the main entry point; the `/alpha` entry point still re-exports it for existing imports.

## Verification

After installation, verify that:

1. The plugin appears in your package.json dependencies
2. The Kyverno overview card appears on component pages
3. The policy reports tab is accessible
4. Policy data is being properly displayed

## Troubleshooting

Common issues and solutions:

1. **Missing Overview Card**
    - Ensure the plugin is included in your app's features (or discovered through `app.packages`)
    - Check that the entity has Kubernetes annotations (`isKubernetesAvailable` returns true)
    - Check that the card extension is not disabled in `app.extensions`

2. **No Policy Data**
    - Confirm Kyverno is running in your cluster
    - Check if policy reports are being generated
    - Verify permissions if using the backend plugin

For configuration options and customization, proceed to the [Configuration Guide](./configure.md).
