# Configuring the Crossplane Resources Frontend Plugin

This guide covers the configuration options and best practices for the Crossplane Resources frontend plugin.

## Frontend System

The plugin supports only the new frontend system (the legacy frontend system is no longer supported). It is configured automatically with sensible defaults, and the configuration in `app-config.yaml` is still respected:

```yaml
crossplane:
  enablePermissions: false # Whether to enable permission checks for the crossplane plugin
```

The plugin is integrated into the appropriate entity pages without manual route configuration.

## Configuration Options

### Basic Configuration

Add the following to your `app-config.yaml`:

```yaml
crossplane:
  enablePermissions: false # Whether to enable permission checks for the crossplane plugin
```

### Permission Framework Integration

When `enablePermissions` is set to `true`, the plugin integrates with Backstage's permission framework. The following permissions are available:

#### Resource Access Permissions
- `crossplane.claims.list`
- `crossplane.claims.view-yaml`
- `crossplane.claims.show-events`
- `crossplane.composite-resources.list`
- `crossplane.composite-resources.view-yaml`
- `crossplane.composite-resources.show-events`
- `crossplane.managed-resources.list`
- `crossplane.managed-resources.view-yaml`
- `crossplane.managed-resources.show-events`

#### Additional Resource Permissions
- `crossplane.additional-resources.list`
- `crossplane.additional-resources.view-yaml`
- `crossplane.additional-resources.show-events`
- `crossplane.resource-graph.show`

### Permission-Aware Helpers

The plugin's own cards and tabs check permissions for you. If you build your own extensions around Crossplane entities, the main entry point also exports the permission-aware helpers it uses:

```typescript
// Permission Hooks
useResourcesListAvailable()
useResourceGraphAvailable()

// Wrapper Components
<IfCrossplaneOverviewAvailable>
<IfCrossplaneResourceGraphAvailable>
<IfCrossplaneResourcesListAvailable>
```

## UI Customization

### Extension Placement

The plugin provides these extensions:

| Extension ID | Kind | Shown on |
| --- | --- | --- |
| `entity-card:crossplane-resources/crossplane.overview` | Overview card | Entities with Crossplane annotations |
| `entity-content:crossplane-resources/crossplane.table` | Resources Table tab (`/crossplane-resources-table`) | Entities with Crossplane annotations |
| `entity-content:crossplane-resources/crossplane.graph` | Resources Graph tab (`/crossplane-resources-graph`) | Entities with Crossplane annotations |
| `entity-card:crossplane-resources/crossplane.mrd-overview` | Managed Resource Definitions card | Crossplane provider entities |
| `entity-content:crossplane-resources/crossplane.mrd` | Managed Resource Definitions tab (`/crossplane-mrd`) | Crossplane provider entities |

Disable, reorder or retitle them through `app.extensions` in `app-config.yaml`, for example:

```yaml
app:
  extensions:
    # Hide the graph tab
    - entity-content:crossplane-resources/crossplane.graph: false
    # Rename the table tab
    - entity-content:crossplane-resources/crossplane.table:
        config:
          title: All Resources
```

## Integration with Other Plugins

### Kubernetes Ingestor Integration

The plugin relies on annotations from the Kubernetes Ingestor. Ensure proper configuration:

1. The Kubernetes Ingestor must be configured to watch Crossplane resources
2. Annotations must be properly set on your Crossplane resources
3. The correct entity types must be defined in your catalog

### Permission Backend Integration

When using the permission framework:

1. Install and configure the Crossplane Permissions backend plugin
2. Enable permissions in the frontend configuration
3. Configure the permission policies in your backend

## Best Practices

1. **Permission Management**
    - Start with permissions disabled during initial setup
    - Enable permissions once basic functionality is verified
    - Configure granular permissions based on user roles

2. **Performance Optimization**
    - Keep resource-intensive views (like graphs) in their own tabs
    - Use permission checks to conditionally render components
    - Consider pagination for large resource sets

3. **Error Handling**
    - Implement proper error boundaries around components
    - Provide meaningful error messages to users
    - Handle permission denied scenarios gracefully

4. **UI/UX Considerations**
    - Group related resources logically
    - Provide clear navigation between different views
    - Include helpful tooltips and documentation links
