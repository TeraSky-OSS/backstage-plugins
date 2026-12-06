# Configuring the Educates Frontend Plugin

This guide covers the configuration options available for the Educates frontend plugin.

## Frontend System

The plugin supports only the new frontend system; the legacy frontend system is no longer supported. It provides these extensions, which you can disable or reconfigure under `app.extensions` in `app-config.yaml`:

| Extension ID | Purpose |
|---|---|
| `page:educates` | The Educates Workshops page at `/educates` |
| `plugin-header-action:educates` | Links to the Educates homepage, docs, hub and GitHub in the page header |
| `api:educates/educatesApi` | API client for the Educates backend |

For example, to serve the page at a different path:

```yaml
app:
  extensions:
    - page:educates:
        config:
          path: /workshops
```

## Configuration File

The frontend plugin relies on the backend configuration. 

## Available Permissions

Configure these permissions to control access to plugin features:

1. `educates.workshops.view`
    - Required to view the workshops catalog
    - Controls access to workshop details

2. `educates.workshop-sessions.create`
    - Required to launch workshop sessions
    - Controls ability to create new sessions

## UI Customization

### Theme Integration

The plugin is built with Backstage UI (`@backstage/ui`) and follows your app's active light or dark theme through the `--bui-*` CSS custom properties. Customize its appearance by overriding those tokens in your app's theme CSS rather than with Material UI theme overrides.

## Portal Configuration

Portal configuration is managed through the backend plugin. Refer to the [backend configuration guide](../backend/configure.md) for details on:

- Adding training portals
- Configuring authentication
- Managing portal connections
- Setting up session handling

## Environment Variables

The frontend plugin doesn't require specific environment variables, but ensure the backend plugin's environment variables are properly configured as they affect frontend functionality.

## Translations

Every string the plugin shows (the page title, link labels, portal and workshop card text, tooltips, `aria-label`s and messages) comes from the
`educatesTranslationRef` translation ref, whose id is `educates`.
The plugin ships English only. To translate it, or to change some of the
English wording, add a translation extension to your app:

```ts
// packages/app/src/translations/educates.ts
import { createTranslationResource } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { educatesTranslationRef } from '@terasky/backstage-plugin-educates';

export const educatesTranslations = TranslationBlueprint.make({
  name: 'educates-de',
  params: {
    resource: createTranslationResource({
      ref: educatesTranslationRef,
      translations: {
        de: () => import('./educates-de'),
      },
    }),
  },
});
```

```ts
// packages/app/src/translations/educates-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { educatesTranslationRef } from '@terasky/backstage-plugin-educates';

export default createTranslationMessages({
  ref: educatesTranslationRef,
  messages: {
    'page.title': 'Educates-Workshops',
    'workshopCard.startButton': 'Workshop starten',
    'workshopCard.available': 'Verfügbar: {{available}} / {{capacity}}',
    'portalHeader.workshopCount_one': '({{count}} Workshop)',
    'portalHeader.workshopCount_other': '({{count}} Workshops)',
  },
});
```

Then pass the extension to your app, for example with
`createFrontendModule({ pluginId: 'app', extensions: [educatesTranslations] })`
in the app's `features`. Keys you leave out keep their English text, and
`{{placeholders}}` must be kept in your messages. Plural messages use
i18next's `_one` / `_other` suffixes. The full list of keys and their default
messages is in
[`src/translation.ts`](https://github.com/TeraSky-OSS/backstage-plugins/blob/main/plugins/educates/src/translation.ts).

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { educatesTranslationRef } from '@terasky/backstage-plugin-educates';

export const educatesWording = TranslationBlueprint.make({
  name: 'educates-en',
  params: {
    resource: createTranslationMessages({
      ref: educatesTranslationRef,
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
