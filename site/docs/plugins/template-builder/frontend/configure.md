# Configuring the Template Builder Frontend Plugin

This guide covers the configuration options for the Template Builder frontend plugin.

## New Frontend System Configuration

The plugin supports the new frontend system only (the legacy frontend system is no longer supported) and is configured automatically with sensible defaults:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import templateBuilderPlugin from '@terasky/backstage-plugin-template-builder';

export default createApp({
  features: [
    templateBuilderPlugin,
  ],
});
```

The plugin will automatically register routes and integrate with the catalog without requiring manual configuration.

## Basic Configuration

The Template Builder plugin works out of the box with minimal configuration. However, you can customize various aspects through `app-config.yaml`:

```yaml
templateBuilder:
  # Default layout direction for workflow canvas
  defaultLayout: vertical  # Options: vertical, horizontal
  
  # Enable/disable field extension auto-discovery
  autoDiscoverFieldExtensions: true
  
  # Known field extensions (optional, used as fallback)
  knownFieldExtensions:
    - EntityPicker
    - RepoUrlPicker
    - OwnerPicker
    - EntityNamePicker
```

## Configuration Options

### Default Layout

The `defaultLayout` setting determines the initial workflow canvas orientation:

```yaml
templateBuilder:
  defaultLayout: vertical  # or horizontal
```

- **vertical**: Parameters at top, actions in middle, outputs at bottom (default)
- **horizontal**: Parameters at left, actions in center, outputs at right

Users can toggle between layouts using the toolbar button.

### Field Extension Discovery

Control how the plugin discovers custom field extensions:

```yaml
templateBuilder:
  autoDiscoverFieldExtensions: true  # Enable automatic discovery
  
  # Optional: Provide known extensions as fallback
  knownFieldExtensions:
    - EntityPicker
    - RepoUrlPicker
    - OwnerPicker
    - EntityTagsPicker
    - EntityNamePicker
    - MultiEntityPicker
    - MyCustomFieldExtension
```

When `autoDiscoverFieldExtensions` is `true` (default), the plugin queries the scaffolder backend at runtime to get all registered field extensions. The `knownFieldExtensions` list serves as a fallback if discovery fails.


## Translations

All of the Template Builder's own UI text (page and card titles, toolbar, panels, dialogs, form
labels, workflow canvas nodes and legend, and the validation messages shown by **Validate**) is
translatable. The plugin ships English only and exports `templateBuilderTranslationRef`
(translation ref id `template-builder`) so you can provide your own translations or override
individual strings. The full list of message keys and their English defaults is in the plugin's
`src/translation.ts`.

Content that belongs to the template itself is not translated: the YAML, parameter and field
names, titles and descriptions you author, action IDs and descriptions returned by the scaffolder
backend, and JSON Schema content. The autocomplete hints in the YAML editor also stay in English.

To add a language, register a translation resource with `TranslationBlueprint` from
`@backstage/plugin-app-react`:

```ts
import {
  createFrontendModule,
  createTranslationResource,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { templateBuilderTranslationRef } from '@terasky/backstage-plugin-template-builder';

const templateBuilderGerman = TranslationBlueprint.make({
  name: 'template-builder-de',
  params: {
    resource: createTranslationResource({
      ref: templateBuilderTranslationRef,
      translations: { de: () => import('./template-builder-de') },
    }),
  },
});

// Add this module to your app's `features`.
export const translationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [templateBuilderGerman],
});
```

```ts
// template-builder-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { templateBuilderTranslationRef } from '@terasky/backstage-plugin-template-builder';

export default createTranslationMessages({
  ref: templateBuilderTranslationRef,
  messages: {
    'page.title': 'Vorlagen-Editor',
    'toolbar.downloadYaml': 'YAML herunterladen',
    'nodes.inputCount_one': '{{count}} Eingabe',
    'nodes.inputCount_other': '{{count}} Eingaben',
  },
});
```

To change some English strings without adding a language, pass the messages directly:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';

const templateBuilderOverrides = TranslationBlueprint.make({
  name: 'template-builder-overrides',
  params: {
    resource: createTranslationMessages({
      ref: templateBuilderTranslationRef,
      messages: { 'templateEditorCard.title': 'Template Designer' },
    }),
  },
});
```

Keys you leave out fall back to the English defaults. Messages use `{{name}}` placeholders, and
counted messages use the `_one` / `_other` plural suffixes.

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { templateBuilderTranslationRef } from '@terasky/backstage-plugin-template-builder';

export const templateBuilderWording = TranslationBlueprint.make({
  name: 'template-builder-en',
  params: {
    resource: createTranslationMessages({
      ref: templateBuilderTranslationRef,
      messages: {
        'page.title': 'Your wording',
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

1. **Field Extensions**
    - Keep `autoDiscoverFieldExtensions` enabled for automatic updates
    - Add custom extensions to `knownFieldExtensions` as backup
    - Document custom field extensions for your team

2. **Layout Preferences**
    - Set `defaultLayout` based on team preference
    - Vertical is better for sequential workflows
    - Horizontal is better for complex data flows

3. **Validation**
    - Enable strict validation in production
    - Use lenient validation in development
    - Test templates thoroughly before committing

4. **Performance**
    - Monitor field extension discovery performance
    - Consider caching for large action catalogs
    - Optimize Monaco editor settings for your environment

5. **User Experience**
    - Provide clear documentation about available actions
    - Train users on both visual and YAML editing
    - Encourage validation before downloading templates
