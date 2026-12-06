# Configuring the Kubernetes Resources Frontend Plugin

This guide covers the configuration options available for the Kubernetes Resources frontend plugin.

## Configuration File

The plugin is configured through your `app-config.yaml`. Here's a comprehensive example:

```yaml
kubernetesResources:
  # Whether to enable permission checks
  enablePermissions: true
  # If using a non default annotation prefix in the kubernetes ingestor set this to the value from the kubernetes ingestor as well
  annotationPrefix: terasky.backstage.io
  # Maximum concurrent requests to Kubernetes API
  concurrency: 10
```

## Permission Configuration

If you're using the permission framework, configure it in your backend:

```typescript
import { kubernetesResourcesPermissions } from '@terasky/backstage-plugin-kubernetes-resources-common';

export default async function createRouter(
  env: PluginEnvironment,
): Promise<Router> {
  return createRouter({
    config: env.config,
    logger: env.logger,
    discovery: env.discovery,
    policy: {
      permission: {
        name: kubernetesResourcesPermissions.resourcesList,
        attributes: {},
      },
      result: AuthorizeResult.ALLOW,
    },
  });
}
```

## Entity Content Tabs

The plugin adds two tabs, grouped under **Kubernetes**, to entities that carry the Kubernetes resource annotations (see `isKubernetesResourcesAvailable`):

| Extension ID | Tab | Path |
|---|---|---|
| `entity-content:kubernetes-resources/kubernetes-resources.content` | Resource Table: resources, filtering, details, YAML and events | `/kubernetes-resources` |
| `entity-content:kubernetes-resources/kubernetes-resources.graph` | Resource Graph: dependency graph with zoom, pan and resource details on click | `/kubernetes-resources-graph` |

To hide one of the tabs, disable its extension in `app-config.yaml`:

```yaml
app:
  extensions:
    - entity-content:kubernetes-resources/kubernetes-resources.graph: false
```

## Proxy Configuration

Configure proxy settings for each cluster:

```yaml
proxy:
  '/kubernetes-resources/production':
    target: 'http://k8s-tracker.prod.example.com'
    changeOrigin: true
    headers:
      Authorization: 'Bearer ${K8S_TOKEN}'
      
  '/kubernetes-resources/staging':
    target: 'http://k8s-tracker.staging.example.com'
    changeOrigin: true
    headers:
      Authorization: 'Bearer ${K8S_STAGING_TOKEN}'
```

## Entity Annotations

Configure entity annotations for resource mapping:

```yaml
annotations:
  # Required annotations
  terasky.backstage.io/kubernetes-resource-name: 'nginx-deployment'
  terasky.backstage.io/kubernetes-resource-kind: 'Deployment'
  terasky.backstage.io/kubernetes-resource-api-version: 'apps/v1'
  backstage.io/managed-by-origin-location: 'production'
  
  # Optional annotations
  terasky.backstage.io/kubernetes-resource-namespace: 'web-apps'
```

## Translations

Every string the plugin shows (tab titles, table headings, buttons, panel titles,
`aria-label`s and messages) comes from the `kubernetesResourcesTranslationRef`
translation ref, whose id is `kubernetes-resources`. The plugin ships English
only. To translate it, or to change some of the English wording, add a
translation extension to your app:

```ts
// packages/app/src/translations/kubernetesResources.ts
import { createTranslationResource } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { kubernetesResourcesTranslationRef } from '@terasky/backstage-plugin-kubernetes-resources-frontend';

export const kubernetesResourcesTranslations = TranslationBlueprint.make({
  name: 'kubernetes-resources-de',
  params: {
    resource: createTranslationResource({
      ref: kubernetesResourcesTranslationRef,
      translations: {
        de: () => import('./kubernetesResources-de'),
      },
    }),
  },
});
```

```ts
// packages/app/src/translations/kubernetesResources-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { kubernetesResourcesTranslationRef } from '@terasky/backstage-plugin-kubernetes-resources-frontend';

export default createTranslationMessages({
  ref: kubernetesResourcesTranslationRef,
  messages: {
    'entityContent.tableTitle': 'Ressourcentabelle',
    'resourceTable.title': 'Kubernetes-Ressourcen',
    'detailsPanel.downloadYamlButton': 'YAML herunterladen',
  },
});
```

Then pass the extension to your app, for example with
`createFrontendModule({ pluginId: 'app', extensions: [kubernetesResourcesTranslations] })`
in the app's `features`. Keys you leave out keep their English text. The full
list of keys and their default messages is in
[`src/translation.ts`](https://github.com/TeraSky-OSS/backstage-plugins/blob/main/plugins/kubernetes-resources/src/translation.ts).

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { kubernetesResourcesTranslationRef } from '@terasky/backstage-plugin-kubernetes-resources-frontend';

export const kubernetesResourcesWording = TranslationBlueprint.make({
  name: 'kubernetes-resources-en',
  params: {
    resource: createTranslationMessages({
      ref: kubernetesResourcesTranslationRef,
      messages: {
        'entityContent.tableTitle': 'Your wording',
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

## Best Practices

1. **Proxy Configuration**
    - Use environment variables for tokens
    - Configure timeouts appropriately
    - Enable error handling
    - Set proper headers

2. **Permission Management**
    - Define clear role boundaries
    - Restrict secret access
    - Control YAML visibility
    - Manage event access

3. **Resource Organization**
    - Use consistent naming
    - Group related resources
    - Set appropriate refresh intervals
    - Configure proper layouts

For installation instructions, refer to the [Installation Guide](./install.md). 