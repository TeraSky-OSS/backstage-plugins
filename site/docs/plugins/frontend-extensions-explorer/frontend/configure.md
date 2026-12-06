# Configuring the Frontend Extensions Explorer Plugin

## Overview

The Frontend Extensions Explorer plugin requires no mandatory configuration. It works out of the box once installed and reads all data at runtime from the `appTreeApiRef`.

## Enabling the Plugin

Like any NFS plugin, you can control whether the plugin (and its individual extensions) are active via `app-config.yaml`:

```yaml
app:
  extensions:
    # The plugin is enabled by default once installed.
    # To explicitly disable the page or nav item, use:
    - page:frontend-extensions-explorer:
        disabled: true
    - nav-item:frontend-extensions-explorer:
        disabled: true
```

## Configuring the Nav Item Position

By default the nav item is appended to the sidebar. If your app's sidebar uses groups or ordering, you can control placement via the nav extension config:

```yaml
app:
  extensions:
    - nav-item:frontend-extensions-explorer:
        config:
          # Place after a specific nav item (app-dependent config keys)
          routeRef: /frontend-extensions-explorer
```

## Access Control

This plugin reads and displays information about every extension loaded in the app — including extension IDs, plugin names, and active configuration values. You may want to restrict access in production environments.

To limit the plugin to internal/admin users, disable it by default and enable it only in non-production `app-config` files:

```yaml
# app-config.yaml (production — disable by default)
app:
  extensions:
    - page:frontend-extensions-explorer:
        disabled: true
    - nav-item:frontend-extensions-explorer:
        disabled: true
```

```yaml
# app-config.local.yaml (development — enable explicitly)
app:
  extensions:
    - page:frontend-extensions-explorer:
        disabled: false
    - nav-item:frontend-extensions-explorer:
        disabled: false
```

## Translations

All of the explorer's own UI text (the page title, stats, filters, view toggles, plugin cards, table
column headings, status labels, extension type labels and the details panel) is translatable. The
plugin ships English only and exports `frontendExtensionsExplorerTranslationRef` (translation ref id
`frontend-extensions-explorer`) so you can provide your own translations or override individual
strings. The full list of message keys and their English defaults is in the plugin's
`src/translation.ts`. Data read from the app tree, such as extension IDs, plugin IDs, attachment
points and configuration values, is shown as is and is not translated.

To add a language, register a translation resource with `TranslationBlueprint` from
`@backstage/plugin-app-react`:

```ts
import {
  createFrontendModule,
  createTranslationResource,
} from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { frontendExtensionsExplorerTranslationRef } from '@terasky/backstage-plugin-frontend-extensions-explorer';

const extensionsExplorerGerman = TranslationBlueprint.make({
  name: 'frontend-extensions-explorer-de',
  params: {
    resource: createTranslationResource({
      ref: frontendExtensionsExplorerTranslationRef,
      translations: { de: () => import('./frontend-extensions-explorer-de') },
    }),
  },
});

// Add this module to your app's `features`.
export const translationsModule = createFrontendModule({
  pluginId: 'app',
  extensions: [extensionsExplorerGerman],
});
```

```ts
// frontend-extensions-explorer-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { frontendExtensionsExplorerTranslationRef } from '@terasky/backstage-plugin-frontend-extensions-explorer';

export default createTranslationMessages({
  ref: frontendExtensionsExplorerTranslationRef,
  messages: {
    'page.title': 'Erweiterungs-Explorer',
    'actions.collapseAll': 'Alle einklappen',
    'actions.expandAll': 'Alle ausklappen',
  },
});
```

To change some English strings without adding a language, pass the messages directly:

```ts
const extensionsExplorerOverrides = TranslationBlueprint.make({
  name: 'frontend-extensions-explorer-overrides',
  params: {
    resource: createTranslationMessages({
      ref: frontendExtensionsExplorerTranslationRef,
      messages: { 'page.title': 'Extensions' },
    }),
  },
});
```

Keys you leave out fall back to the English defaults.

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { frontendExtensionsExplorerTranslationRef } from '@terasky/backstage-plugin-frontend-extensions-explorer';

export const frontendExtensionsExplorerWording = TranslationBlueprint.make({
  name: 'frontend-extensions-explorer-en',
  params: {
    resource: createTranslationMessages({
      ref: frontendExtensionsExplorerTranslationRef,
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

1. **Development / staging only** — Consider shipping this plugin enabled only in non-production environments to avoid exposing internal configuration structure to end users.
2. **No backend required** — Do not add a backend plugin; all data is read from the client-side runtime tree.
3. **Always up to date** — Because the plugin reads the live runtime tree, it automatically reflects any extension changes without rebuilding or reconfiguring it separately.
