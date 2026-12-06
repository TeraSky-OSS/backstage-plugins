# Configuring the Entity Scaffolder Content Frontend Plugin

This guide covers the configuration options available for the Entity Scaffolder Content frontend plugin.

## Frontend System

The plugin supports only the new frontend system; the legacy frontend system is no longer supported. Its built-in entity content extensions are configured with sensible defaults. The options described below are available through direct use of the `EntityScaffolderContent` component in your own entity content extensions (see [Entity Page Integration](#entity-page-integration)).

**Field extensions are discovered automatically**: any extension registered via `FormFieldBlueprint` (e.g. `RepoUrlPicker`, `EntityPicker`) is available without any additional wiring.

## Component Configuration

### EntityScaffolderContent Props

The main component accepts the following configuration props:

```typescript
interface EntityScaffolderContentProps {
  // Define template filtering and grouping
  templateGroupFilters: Array<{
    title?: ReactNode;
    filter: (entity: Entity, template: TemplateEntityV1beta3) => boolean;
  }>;

  // Map entity and template data to template form fields
  buildInitialState: (
    entity: Entity,
    template: TemplateEntityV1beta3,
  ) => Record<string, JsonValue>;

  // Optional explicit field extensions.
  // Usually not needed: extensions registered via FormFieldBlueprint are auto-discovered.
  ScaffolderFieldExtensions?: ReactNode;

  // Optional custom layout options for the workflow stepper
  layouts?: LayoutOptions[];

  // Optional component overrides
  components?: {
    TemplateCard?: ComponentType<{ template: TemplateEntityV1beta3 }>;
  };
}
```

> **Note**: The `buildInitialState` function now receives both the `entity` and the selected `template` as arguments. This allows you to tailor initial values per template.

### Template Group Filters

Configure how templates are filtered and grouped based on entity context:

```typescript
const templateGroupFilters = [
  {
    title: 'Kubernetes Resources',
    filter: (entity, template) =>
      template.metadata?.labels?.type === 'kubernetes' &&
      entity.spec?.type === 'kubernetes-namespace',
  },
  {
    title: 'Application Templates',
    filter: (entity, template) =>
      template.metadata?.labels?.type === 'application' &&
      entity.spec?.type === 'service',
  },
];
```

### Initial State Builder

Define how entity data maps to template form fields. The function now receives both `entity` and `template`:

```typescript
const buildInitialState = (entity: Entity, template: TemplateEntityV1beta3) => ({
  // Basic metadata mapping
  name: entity.metadata.name,
  namespace: entity.metadata.namespace,

  // Extract from annotations
  cluster: entity.metadata?.annotations?.['backstage.io/managed-by-location']?.split(': ')[1],

  // Custom transformations
  labels: Object.entries(entity.metadata.labels || {}).map(
    ([key, value]) => `${key}=${value}`
  ),
});
```

### Field Extensions

Field extensions registered via `FormFieldBlueprint` are **automatically discovered**; no `ScaffolderFieldExtensions` prop is needed.

To pass extensions explicitly, for example ones that are not registered as `FormFieldBlueprint` extensions, use the `ScaffolderFieldExtensions` prop:

```typescript
import { ScaffolderFieldExtensions } from '@backstage/plugin-scaffolder-react';
import { EntityPickerFieldExtension, RepoUrlPickerFieldExtension } from '@backstage/plugin-scaffolder';

<EntityScaffolderContent
  templateGroupFilters={templateGroupFilters}
  buildInitialState={buildInitialState}
  ScaffolderFieldExtensions={
    <ScaffolderFieldExtensions>
      <RepoUrlPickerFieldExtension />
      <EntityPickerFieldExtension />
    </ScaffolderFieldExtensions>
  }
/>
```

> Extensions passed through the `ScaffolderFieldExtensions` prop are merged with the auto-discovered ones.

### Custom Layouts

Pass custom layout options to the workflow stepper:

```typescript
import { LayoutOptions } from '@backstage/plugin-scaffolder-react';

const layouts: LayoutOptions[] = [
  {
    name: 'TwoColumn',
    component: TwoColumnLayout,
  },
];

<EntityScaffolderContent
  templateGroupFilters={templateGroupFilters}
  buildInitialState={buildInitialState}
  layouts={layouts}
/>
```

### Custom Template Card

Override the default template card component:

```typescript
import { TemplateEntityV1beta3 } from '@backstage/plugin-scaffolder-common';

const MyTemplateCard = ({ template }: { template: TemplateEntityV1beta3 }) => (
  <div>
    <h3>{template.metadata.title ?? template.metadata.name}</h3>
    <p>{template.metadata.description}</p>
  </div>
);

<EntityScaffolderContent
  templateGroupFilters={templateGroupFilters}
  buildInitialState={buildInitialState}
  components={{ TemplateCard: MyTemplateCard }}
/>
```

## Form Decorators

Form decorators allow you to collect secrets or modify form state before the scaffold call is made. A common use-case is fetching a GitHub OAuth token to prevent self-approval of Backstage-created PRs.

### How They Work

1. A template declares the decorators it needs in `spec.formDecorators`:

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: my-template
spec:
  # ...
  formDecorators:
    - id: github-token
```

2. When the user submits the form, the plugin automatically runs all declared decorators in order before calling the scaffolder backend.

3. Decorators can set secrets (passed to the backend but not stored in the task) and/or update form state values.

### Registering a Decorator

```typescript
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import {
  createScaffolderFormDecorator,
  FormDecoratorBlueprint,
} from '@backstage/plugin-scaffolder-react/alpha';
import { githubAuthApiRef } from '@backstage/frontend-plugin-api';

const githubTokenDecorator = createScaffolderFormDecorator({
  id: 'github-token',
  deps: {
    githubApi: githubAuthApiRef,
  },
  decorator: async ({ setSecrets, secrets }, { githubApi }) => {
    const token = await githubApi.getAccessToken(['repo']);
    // Functional update — spread existing secrets and add the new one
    setSecrets(prev => ({ ...prev, GITHUB_TOKEN: token }));
  },
});

export const githubTokenDecoratorExtension = FormDecoratorBlueprint.make({
  name: 'github-token',
  params: {
    decorator: githubTokenDecorator,
  },
});

// Add this module to your app's features
export const scaffolderDecoratorsModule = createFrontendModule({
  pluginId: 'scaffolder',
  extensions: [githubTokenDecoratorExtension],
});
```

### Decorator Context

The decorator function receives:

| Property | Type | Description |
|----------|------|-------------|
| `input` | `Record<string, JsonValue>` | Values from the template's `spec.formDecorators[].input` |
| `formState` | `Record<string, JsonValue>` | Current form field values |
| `setFormState` | `(state \| (prev => state)) => void` | Update form field values |
| `secrets` | `Record<string, string>` | Current secrets |
| `setSecrets` | `(state \| (prev => state)) => void` | Update secrets (supports functional updates) |

Both `setFormState` and `setSecrets` accept either a plain object (replaces the entire state) or a functional update `prev => next` (use this when you want to merge with existing values).

## Entity Page Integration

### Built-in Extensions

The plugin registers two entity content extensions, which you can disable or reconfigure (for example `title` or `path`) under `app.extensions` in `app-config.yaml`:

```yaml
app:
  extensions:
    - entity-content:entity-scaffolder-content/entity-scaffolder-content:
        config:
          title: Templates
    - entity-content:entity-scaffolder-content/entity-scaffolder-content-crossplane: false
```

### Custom Integration

To embed templates with your own filters and initial state, register an entity content extension that renders `EntityScaffolderContent`, and add the module to your app's `features`:

```typescript
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { EntityScaffolderContent } from '@terasky/backstage-plugin-entity-scaffolder-content';

const serviceTemplatesContent = EntityContentBlueprint.make({
  name: 'service-templates',
  params: {
    path: '/scaffolder',
    title: 'Service Templates',
    filter: entity => entity.spec?.type === 'service',
    loader: async () => (
      <EntityScaffolderContent
        templateGroupFilters={[
          {
            title: 'Service Templates',
            filter: (entity, template) =>
              template.metadata?.labels?.type === 'service' &&
              entity.spec?.type === 'service',
          },
        ]}
        buildInitialState={(entity, template) => ({
          serviceName: entity.metadata.name,
          owner: entity.spec?.owner,
          type: entity.spec?.type,
        })}
      />
    ),
  },
});

const systemTemplatesContent = EntityContentBlueprint.make({
  name: 'system-templates',
  params: {
    path: '/system-scaffolder',
    title: 'System Templates',
    filter: entity => entity.spec?.type === 'system',
    loader: async () => (
      <EntityScaffolderContent
        templateGroupFilters={[
          {
            title: 'System Resources',
            filter: (entity, template) =>
              template.metadata?.labels?.type === 'system' &&
              entity.spec?.type === 'system',
          },
        ]}
        buildInitialState={(entity, template) => ({
          systemName: entity.metadata.name,
          environment: entity.spec?.environment,
        })}
      />
    ),
  },
});

export const entityTemplatesModule = createFrontendModule({
  pluginId: 'entity-scaffolder-content',
  extensions: [serviceTemplatesContent, systemTemplatesContent],
});
```

### With Explicit Field Extensions

```typescript
import { EntityScaffolderContent } from '@terasky/backstage-plugin-entity-scaffolder-content';
import { GitOpsManifestUpdaterExtension } from '@terasky/backstage-plugin-gitops-manifest-updater';
import { ScaffolderFieldExtensions } from '@backstage/plugin-scaffolder-react';
import { EntityPickerFieldExtension, RepoUrlPickerFieldExtension } from '@backstage/plugin-scaffolder';

// Inside an EntityContentBlueprint loader, as above:
<EntityScaffolderContent
  templateGroupFilters={templateGroupFilters}
  buildInitialState={buildInitialState}
  ScaffolderFieldExtensions={
    <ScaffolderFieldExtensions>
      <RepoUrlPickerFieldExtension />
      <EntityPickerFieldExtension />
      <GitOpsManifestUpdaterExtension />
    </ScaffolderFieldExtensions>
  }
/>
```

## Translations

Every string the plugin shows (the tab titles of the built-in extensions, their template group titles, and the workflow buttons and messages) comes from the
`entityScaffolderContentTranslationRef` translation ref, whose id is `entity-scaffolder-content`.
The plugin ships English only. To translate it, or to change some of the
English wording, add a translation extension to your app:

```ts
// packages/app/src/translations/entityScaffolderContent.ts
import { createTranslationResource } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { entityScaffolderContentTranslationRef } from '@terasky/backstage-plugin-entity-scaffolder-content';

export const entityScaffolderContentTranslations = TranslationBlueprint.make({
  name: 'entity-scaffolder-content-de',
  params: {
    resource: createTranslationResource({
      ref: entityScaffolderContentTranslationRef,
      translations: {
        de: () => import('./entityScaffolderContent-de'),
      },
    }),
  },
});
```

```ts
// packages/app/src/translations/entityScaffolderContent-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { entityScaffolderContentTranslationRef } from '@terasky/backstage-plugin-entity-scaffolder-content';

export default createTranslationMessages({
  ref: entityScaffolderContentTranslationRef,
  messages: {
    'entityContent.title': 'Entity-Scaffolder',
    'templateGroups.management': 'Verwaltungsvorlagen',
    'workflow.viewAllTemplates': 'Alle Vorlagen anzeigen',
  },
});
```

Then pass the extension to your app, for example with
`createFrontendModule({ pluginId: 'app', extensions: [entityScaffolderContentTranslations] })`
in the app's `features`. Keys you leave out keep their English text, and
`{{placeholders}}` must be kept in your messages. Plural messages use
i18next's `_one` / `_other` suffixes. The full list of keys and their default
messages is in
[`src/translation.ts`](https://github.com/TeraSky-OSS/backstage-plugins/blob/main/plugins/entity-scaffolder-content/src/translation.ts).

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { entityScaffolderContentTranslationRef } from '@terasky/backstage-plugin-entity-scaffolder-content';

export const entityScaffolderContentWording = TranslationBlueprint.make({
  name: 'entity-scaffolder-content-en',
  params: {
    resource: createTranslationMessages({
      ref: entityScaffolderContentTranslationRef,
      messages: {
        'entityContent.title': 'Your wording',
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

1. **Template Filtering**
    - Use clear, descriptive group titles
    - Keep filter conditions simple and maintainable
    - Consider template metadata structure
    - Handle edge cases gracefully

2. **Data Mapping**
    - Validate entity data before mapping
    - Provide sensible defaults
    - Use the `template` argument in `buildInitialState` to conditionally populate fields
    - Handle missing data gracefully

3. **Form Decorators**
    - Use decorators to collect sensitive data (tokens, credentials) that should not be stored in the task
    - Always use functional updates (`prev => ({ ...prev, key: value })`) when adding to existing state/secrets
    - Keep decorator logic focused — one concern per decorator

4. **Entity Integration**
    - Use consistent route paths
    - Group related templates logically
    - Consider user workflow
    - Maintain clear navigation

For installation instructions, refer to the [Installation Guide](./install.md).
