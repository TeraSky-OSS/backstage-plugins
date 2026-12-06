# Configuring the Kyverno Policy Reports Frontend Plugin

This guide covers the configuration options for the Kyverno Policy Reports frontend plugin.

The plugin supports only the new frontend system; the legacy frontend system is no longer supported. Its cards and tabs are added to matching entity pages automatically, and the configuration below in `app-config.yaml` is respected.

## Basic Configuration

Add the following to your `app-config.yaml`:

```yaml
kyverno:
  enablePermissions: false  # Whether to enable permission checks for the kyverno plugin
```

## Configuration Options

### Permission Framework Integration

When `enablePermissions` is set to `true`, the plugin integrates with Backstage's permission framework. The following permissions are available:  
- `kyverno.overview.view`: Access to overview policy report data  
- `kyverno.reports.view`: Access to detailed policy report data  
- `kyverno.policy.view-yaml`: Access to view the YAML manifest of Kyverno policies  

## Extension Customization

The plugin provides these extensions:

| Extension ID | Kind | Shown on |
|---|---|---|
| `entity-card:kyverno-policy-reports/kyverno.overview` | Overview card | Kubernetes entities that are not Crossplane claims or XRs |
| `entity-content:kyverno-policy-reports/kyverno.reports` | Tab at `/kyverno-policy-reports` | Kubernetes entities that are not Crossplane claims or XRs |
| `entity-card:kyverno-policy-reports/kyverno.crossplane-overview` | Overview card | Crossplane claims and XRs |
| `entity-content:kyverno-policy-reports/kyverno.crossplane-reports` | Tab at `/kyverno-crossplane-policy-reports` | Crossplane claims and XRs |
| `api:kyverno-policy-reports/kyvernoApi` | API | - |

Disable or reconfigure them under `app.extensions` in `app-config.yaml`, for example:

```yaml
app:
  extensions:
    # Hide the Crossplane overview card
    - entity-card:kyverno-policy-reports/kyverno.crossplane-overview: false
    # Change the tab title and path
    - entity-content:kyverno-policy-reports/kyverno.reports:
        config:
          title: Policy Reports
          path: /policy-reports
```

## Best Practices

1. **Permission Management**
    - Start with permissions disabled during initial setup
    - Enable permissions once basic functionality is verified
    - Configure granular permissions based on user roles

2. **Component Placement**
    - Place the overview card where it's easily visible
    - Group policy-related components together
    - Consider the relationship with other security tools

3. **User Experience**
    - Provide clear access to policy details
    - Ensure consistent placement across different entity types
    - Consider adding documentation links for policy understanding
