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

### Translations

All user-visible text in the plugin can be translated. The plugin ships English only and
exports a translation ref, `crossplaneResourcesTranslationRef` (id `crossplane-resources`), that you can bring your own
translations for. The full list of message keys and their English defaults is in the
plugin's [`src/translation.ts`](https://github.com/TeraSky-OSS/backstage-plugins/blob/main/plugins/crossplane-resources/src/translation.ts).

Provide the messages for a language with `createTranslationMessages`. Keys you leave out keep
their English default:

```ts
// crossplane-resources-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { crossplaneResourcesTranslationRef } from '@terasky/backstage-plugin-crossplane-resources-frontend';

export default createTranslationMessages({
  ref: crossplaneResourcesTranslationRef,
  messages: {
    'entityContent.resourcesTable': 'Ressourcentabelle',
    'entityContent.resourcesGraph': 'Ressourcengraph',
    'overviewCard.title': 'Crossplane-Übersicht',
  },
});
```

Then register them with a `TranslationBlueprint` extension, for example in an app module:

```ts
import {
  createFrontendModule,
  createTranslationResource,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { crossplaneResourcesTranslationRef } from '@terasky/backstage-plugin-crossplane-resources-frontend';

const crossplaneResourcesGerman = TranslationBlueprint.make({
  name: 'crossplane-resources-de',
  params: {
    resource: createTranslationResource({
      ref: crossplaneResourcesTranslationRef,
      translations: { de: () => import('./crossplane-resources-de') },
    }),
  },
});

export const translationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [crossplaneResourcesGerman],
});
```

Add `translationsModule` to the `features` of `createApp`. The tab titles are translated too
(`entityContent.*` keys); a `title` set through `app.extensions` config takes precedence over
the translation.

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { crossplaneResourcesTranslationRef } from '@terasky/backstage-plugin-crossplane-resources-frontend';

export const crossplaneResourcesWording = TranslationBlueprint.make({
  name: 'crossplane-resources-en',
  params: {
    resource: createTranslationMessages({
      ref: crossplaneResourcesTranslationRef,
      messages: {
        'entityContent.resourcesTable': 'Your wording',
      },
    }),
  },
});
```

### Making a new language selectable

Registering a translation does not add its language to the app. List every language the app offers, including `en`, on the `api:app/app-language` extension in `app-config.yaml`. The language picker in Settings appears once two or more languages are listed:

```yaml
app:
  extensions:
    - api:app/app-language:
        config:
          availableLanguages: [en, de]
          defaultLanguage: en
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
