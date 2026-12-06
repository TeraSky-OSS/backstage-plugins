# Installing the VCF Automation Frontend Plugin

This guide will help you install and set up the VCF Automation frontend plugin in your Backstage instance.

## Prerequisites

Before installing this plugin, ensure you have:

1. [VCF Automation Backend Plugin](../backend/about.md) - Required for API integration
2. [VCF Ingestor Plugin](../ingestor/about.md) - Required for entity synchronization

## Installation Steps

### 1. Install the Plugin

Add the plugin to your Backstage project:

```bash
# From your Backstage root directory
yarn --cwd packages/app add @terasky/backstage-plugin-vcf-automation
```

### 2. Add the Plugin to Your App

The plugin is built for the new Backstage frontend system. Add it to the `features` of your app in `packages/app/src/App.tsx`:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import vcfAutomationPlugin from '@terasky/backstage-plugin-vcf-automation';

export default createApp({
  features: [
    // ... other features
    vcfAutomationPlugin,
  ],
});
```

If your app uses feature discovery (`app.packages: all` in `app-config.yaml`), the plugin is picked up automatically once the package is installed and this step is not needed.

The plugin registers the `vcfAutomationApiRef` API (backed by `VcfAutomationClient`) and adds its entity cards and tabs to the matching entity pages automatically. No `apis.ts`, `App.tsx` route binding or `EntityPage.tsx` changes are required.

!!! warning "Legacy frontend system no longer supported"
    The legacy frontend system exports (the `createPlugin`-based `vcfAutomationPlugin` and the
    `VcfAutomation*` routable extensions) and the `rootRouteRef` export have been removed. This is a
    breaking change: apps on the legacy frontend system must migrate to the new frontend system to
    use this plugin. The `/alpha` entry point still works and re-exports the main entry point, but
    new code should import from `@terasky/backstage-plugin-vcf-automation`.

## Provided Extensions

| Extension | Kind | Shown for | Tab path |
|-----------|------|-----------|----------|
| `vcfAutomationApi` | API | - | - |
| `vcfDeploymentOverviewCard` / `vcfDeploymentContent` | Entity card / tab "VCF Deployment Details" | `spec.type: vcf-automation-deployment` | `/vcf-automation-deployment` |
| `vcfVSphereVMOverviewCard` / `vcfVSphereVMContent` | Entity card / tab "VCF vSphere VM Details" | `spec.type: Cloud.vSphere.Machine` (case-insensitive) | `/vcf-automation-vsphere-vm` |
| `vcfProjectOverviewCard` / `vcfProjectContent` | Entity card / tab "VCF Project Details" | `spec.type: vcf-automation-project` | `/vcf-automation-project` |
| `vcfGenericResourceOverviewCard` / `vcfGenericResourceContent` | Entity card / tab "VCF Generic Resource Details" | `kind: Resource` with tag `vcf-automation-resource` | `/vcf-automation-generic-resource` |
| `vcfCCINamespaceOverviewCard` / `vcfCCINamespaceContent` | Entity card / tab "VCF CCI Namespace Details" | `spec.type: CCI.Supervisor.Namespace` (case-insensitive) | `/vcf-automation-cci-namespace` |
| `vcfCCIResourceOverviewCard` / `vcfCCIResourceContent` | Entity card / tab "VCF CCI Resource Details" | `spec.type: CCI.Supervisor.Resource` (case-insensitive) | `/vcf-automation-cci-resource` |

Each extension can be disabled or reconfigured through the `app.extensions` section of `app-config.yaml`.

## Available Components Summary

The underlying React components are still exported from the main entry point for use in your own extensions:

### Traditional Components
- `VCFAutomationDeploymentOverview` & `VCFAutomationDeploymentDetails` - For VCF deployments
- `VCFAutomationVSphereVMOverview` & `VCFAutomationVSphereVMDetails` - For vSphere VMs
- `VCFAutomationGenericResourceOverview` & `VCFAutomationGenericResourceDetails` - For generic resources
- `VCFAutomationProjectOverview` & `VCFAutomationProjectDetails` - For VCF projects

### CCI Components
- `VCFAutomationCCINamespaceOverview` & `VCFAutomationCCINamespaceDetails` - For CCI Supervisor Namespaces
- `VCFAutomationCCIResourceOverview` & `VCFAutomationCCIResourceDetails` - For CCI Supervisor Resources
- `VCFAutomationVMPowerManagement` - For VM power management (automatically included in CCI resource overview for VMs)

### Entity Type Mappings
- **CCI.Supervisor.Namespace** → Uses CCI Namespace components
- **CCI.Supervisor.Resource** → Uses CCI Resource components  
- **Cloud.vSphere.Machine** → Uses vSphere VM components
- **Other types** → Uses generic resource components

## VM Power Management

For VirtualMachine components in all-apps organizations, the plugin provides power management capabilities:

### Features

- **Power State Display**: Shows current VM power state (PoweredOn/PoweredOff)
- **Power Actions**: Power On/Off buttons based on current state  
- **Permission Control**: Requires `vcf-automation.vm-power-management.run` permission (defined in vcf-automation-common)
- **Confirmation Dialogs**: Confirms actions before execution
- **Support for Both VM Types**:
  - **Deployment-managed VMs**: Uses deployment API to check action validity and execute
  - **Standalone VMs**: Uses Kubernetes API to check status and update power state

### Permissions

Add the following permission to your permission policy:

```typescript
import { vmPowerManagementPermission } from '@terasky/backstage-plugin-vcf-automation-common';

// In your permission policy:
{
  permission: vmPowerManagementPermission,
  result: AuthorizeResult.ALLOW, // or implement conditional logic as needed
}
```

The permission is defined in the `vcf-automation-common` plugin and automatically registered with the permission system.

### Usage

The power management component is automatically included in `VCFAutomationCCIResourceOverview` for VirtualMachine entities in all-apps organizations. No additional configuration is required.

## What's Next?

- [Configure the plugin](configure.md)
- [Learn about the plugin's features](about.md)
