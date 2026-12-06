# Configuring the DevPod Frontend Plugin

This guide covers the configuration options for the DevPod frontend plugin.

The plugin supports only the new frontend system; the legacy frontend system is no longer supported. Its card is added to matching entity pages automatically, and the configuration below in `app-config.yaml` is respected.

## Basic Configuration

Add the following to your `app-config.yaml`:

```yaml
devpod:
  defaultIDE: vscode  # Optional: Set your organization's default IDE
```

## Configuration Options

### Default IDE

The `defaultIDE` setting determines which IDE is pre-selected in the DevPod launcher. If not specified, it defaults to `vscode`.

Supported values:

- `vscode` - Visual Studio Code
- `vscode-insiders` - VS Code Insiders
- `openvscode` - OpenVSCode
- `intellij` - IntelliJ IDEA
- `pycharm` - PyCharm
- `webstorm` - WebStorm
- `goland` - GoLand
- `clion` - CLion
- `phpstorm` - PhpStorm
- `rider` - Rider
- `rubymine` - RubyMine
- `rustrover` - RustRover
- `fleet` - JetBrains Fleet
- `cursor` - Cursor
- `jupyternotebook` - Jupyter Notebook

## Extension Customization

The plugin provides one extension, the entity card `entity-card:devpod/devpod`. Disable it or narrow where it is shown under `app.extensions` in `app-config.yaml`:

```yaml
app:
  extensions:
    # Show the card only on services
    - entity-card:devpod/devpod:
        config:
          filter:
            spec.type: service
    # Or hide it entirely
    # - entity-card:devpod/devpod: false
```

The `filter` setting replaces the default `isDevpodAvailable` check, so keep the `backstage.io/source-location` requirement in mind when you set it.

## Translations

Every string the plugin shows (the card title, field labels, button text, `aria-label`s and messages) comes from the
`devpodTranslationRef` translation ref, whose id is `devpod`.
The plugin ships English only. To translate it, or to change some of the
English wording, add a translation extension to your app:

```ts
// packages/app/src/translations/devpod.ts
import { createTranslationResource } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { devpodTranslationRef } from '@terasky/backstage-plugin-devpod';

export const devpodTranslations = TranslationBlueprint.make({
  name: 'devpod-de',
  params: {
    resource: createTranslationResource({
      ref: devpodTranslationRef,
      translations: {
        de: () => import('./devpod-de'),
      },
    }),
  },
});
```

```ts
// packages/app/src/translations/devpod-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { devpodTranslationRef } from '@terasky/backstage-plugin-devpod';

export default createTranslationMessages({
  ref: devpodTranslationRef,
  messages: {
    'devpodCard.title': 'Remote-Entwicklung',
    'devpodCard.openButton': 'Mit DevPod öffnen',
    'devpodCard.noGitUrl': 'Keine Git-Quell-URL für diese Komponente gefunden',
  },
});
```

Then pass the extension to your app, for example with
`createFrontendModule({ pluginId: 'app', extensions: [devpodTranslations] })`
in the app's `features`. Keys you leave out keep their English text, and
`{{placeholders}}` must be kept in your messages. Plural messages use
i18next's `_one` / `_other` suffixes. The full list of keys and their default
messages is in
[`src/translation.ts`](https://github.com/TeraSky-OSS/backstage-plugins/blob/main/plugins/devpod-plugin/src/translation.ts).

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { devpodTranslationRef } from '@terasky/backstage-plugin-devpod';

export const devpodWording = TranslationBlueprint.make({
  name: 'devpod-en',
  params: {
    resource: createTranslationMessages({
      ref: devpodTranslationRef,
      messages: {
        'devpodCard.title': 'Your wording',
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

1. **IDE Selection**
    - Choose a default IDE that matches your team's primary development environment
    - Consider your developers' preferences and workflows
    - Ensure the selected IDE is installed on development machines

2. **Component Placement**
    - Place the DevPod button where it's easily accessible
    - Consider grouping it with other development-related tools
    - Maintain consistent placement across different entity types

3. **User Experience**
    - Provide clear documentation about available IDEs
    - Ensure DevPod is properly installed on development machines
    - Consider adding links to DevPod installation guides
