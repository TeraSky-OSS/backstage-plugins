# Configuring the KRO Resources Frontend Plugin

This guide covers the configuration options and best practices for the KRO Resources frontend plugin.

## Frontend System

The plugin supports only the new frontend system (the legacy frontend system is no longer supported). It is configured automatically with sensible defaults and integrated into the appropriate entity pages without manual route configuration.

## Configuration Options

### Permission Framework Integration

The plugin's own card and tabs check permissions for you. If you build your own extensions around KRO entities, the main entry point also exports the conditional rendering hooks and wrapper components it uses:

```typescript
// Permission Hooks
useKroResourceListAvailable()
useKroResourceGraphAvailable()

// Wrapper Components
<IfKroOverviewAvailable>
<IfKroResourceGraphAvailable>
<IfKroResourcesListAvailable>
```

## UI Customization

### Extension Placement

The plugin provides these extensions, shown on entities with KRO annotations:

| Extension ID | Kind |
| --- | --- |
| `entity-card:kro-resources/kro.overview` | Overview card |
| `entity-content:kro-resources/kro.table` | Resources Table tab (`/kro-resources-table`) |
| `entity-content:kro-resources/kro.graph` | Resources Graph tab (`/kro-resources-graph`) |

Disable, reorder or retitle them through `app.extensions` in `app-config.yaml`, for example:

```yaml
app:
  extensions:
    # Hide the graph tab
    - entity-content:kro-resources/kro.graph: false
    # Rename the table tab
    - entity-content:kro-resources/kro.table:
        config:
          title: KRO Resources
```

## Integration with Other Plugins

### Kubernetes Ingestor Integration

The KRO plugin relies on the Kubernetes Ingestor to populate the catalog with KRO resources. Ensure:

1. The Kubernetes Ingestor is configured to watch KRO resources
2. The correct entity types (`kro-instance`) are set up in your catalog
3. The KRO Resources backend plugin is installed and reachable

### KRO Resources Backend

The frontend plugin communicates with the KRO Resources backend plugin for:

- Fetching resource data and relationships
- Retrieving YAML configurations
- Monitoring resource events

Ensure the backend plugin is installed and configured before enabling the frontend. See the [backend install guide](../backend/install.md) for details.

## Best Practices

1. **Performance**: Keep the Resource Graph in its own tab — it is more resource-intensive than table views.
2. **Permissions**: In custom extensions, use the conditional rendering hooks (`useKroResourceListAvailable`, `useKroResourceGraphAvailable`) to gate content rather than rendering empty components.
3. **Entity Types**: The plugin's extensions only appear on entities with KRO annotations (`isKroAvailable`), such as the `kro-instance` component type.
