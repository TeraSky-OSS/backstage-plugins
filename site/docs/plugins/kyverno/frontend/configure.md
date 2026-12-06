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

## Translations

Every string the plugin shows (the tab title, card and table headings, result labels, column titles, `aria-label`s and messages) comes from the
`kyvernoPolicyReportsTranslationRef` translation ref, whose id is `kyverno-policy-reports`.
The plugin ships English only. To translate it, or to change some of the
English wording, add a translation extension to your app:

```ts
// packages/app/src/translations/kyvernoPolicyReports.ts
import { createTranslationResource } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { kyvernoPolicyReportsTranslationRef } from '@terasky/backstage-plugin-kyverno-policy-reports';

export const kyvernoPolicyReportsTranslations = TranslationBlueprint.make({
  name: 'kyverno-policy-reports-de',
  params: {
    resource: createTranslationResource({
      ref: kyvernoPolicyReportsTranslationRef,
      translations: {
        de: () => import('./kyvernoPolicyReports-de'),
      },
    }),
  },
});
```

```ts
// packages/app/src/translations/kyvernoPolicyReports-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { kyvernoPolicyReportsTranslationRef } from '@terasky/backstage-plugin-kyverno-policy-reports';

export default createTranslationMessages({
  ref: kyvernoPolicyReportsTranslationRef,
  messages: {
    'entityContent.title': 'Kyverno-Richtlinienberichte',
    'overviewCard.title': 'Kyverno-Richtlinienübersicht',
    'reportsTable.clusterTitle': 'Cluster: {{clusterName}}',
    'policyPanel.downloadButton': 'YAML herunterladen',
  },
});
```

Then pass the extension to your app, for example with
`createFrontendModule({ pluginId: 'app', extensions: [kyvernoPolicyReportsTranslations] })`
in the app's `features`. Keys you leave out keep their English text, and
`{{placeholders}}` must be kept in your messages. Plural messages use
i18next's `_one` / `_other` suffixes. The full list of keys and their default
messages is in
[`src/translation.ts`](https://github.com/TeraSky-OSS/backstage-plugins/blob/main/plugins/kyverno-policy-reports/src/translation.ts).

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { kyvernoPolicyReportsTranslationRef } from '@terasky/backstage-plugin-kyverno-policy-reports';

export const kyvernoPolicyReportsWording = TranslationBlueprint.make({
  name: 'kyverno-policy-reports-en',
  params: {
    resource: createTranslationMessages({
      ref: kyvernoPolicyReportsTranslationRef,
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
