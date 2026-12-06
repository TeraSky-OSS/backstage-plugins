# Configuring VCF Operations Frontend Plugin

This guide covers how to configure and customize the VCF Operations Frontend plugin for your organization's needs.

## Frontend System

The plugin supports only the new frontend system (the legacy frontend system is no longer supported). Once added to your app's `features`, it is configured automatically with sensible defaults. The configuration options described below are still available and can be customized through the app configuration.

## Basic Configuration

The frontend plugin automatically inherits configuration from the backend plugin, but you can customize the user experience through various options.


## Translations

Every string the plugin shows (the tab title, controls, metric and category
names, hints, and error and "coming soon" messages) comes from the
`vcfOperationsTranslationRef` translation ref, whose id is `vcf-operations`.
The plugin ships English only. To translate it, or to change some of the
English wording, add a translation extension to your app:

```ts
// packages/app/src/translations/vcfOperations.ts
import { createTranslationResource } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { vcfOperationsTranslationRef } from '@terasky/backstage-plugin-vcf-operations';

export const vcfOperationsTranslations = TranslationBlueprint.make({
  name: 'vcf-operations-de',
  params: {
    resource: createTranslationResource({
      ref: vcfOperationsTranslationRef,
      translations: {
        de: () => import('./vcfOperations-de'),
      },
    }),
  },
});
```

```ts
// packages/app/src/translations/vcfOperations-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { vcfOperationsTranslationRef } from '@terasky/backstage-plugin-vcf-operations';

export default createTranslationMessages({
  ref: vcfOperationsTranslationRef,
  messages: {
    'entityContent.title': 'VCF Operations',
    'metricsPanel.title': 'Verfügbare Metriken',
    'metricsPanel.selectedCount': '{{selected}} von {{total}} ausgewählt',
    'metricLabels.cpuUsagePercent': 'CPU-Auslastung (%)',
  },
});
```

Then pass the extension to your app, for example with
`createFrontendModule({ pluginId: 'app', extensions: [vcfOperationsTranslations] })`
in the app's `features`. Keys you leave out keep their English text, and
`{{placeholders}}` must be kept in your messages. The full list of keys and
their default messages is in
[`src/translation.ts`](https://github.com/TeraSky-OSS/backstage-plugins/blob/main/plugins/vcf-operations/src/translation.ts).

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { vcfOperationsTranslationRef } from '@terasky/backstage-plugin-vcf-operations';

export const vcfOperationsWording = TranslationBlueprint.make({
  name: 'vcf-operations-en',
  params: {
    resource: createTranslationMessages({
      ref: vcfOperationsTranslationRef,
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

## Permission Configuration

### Basic Permission Control

Configure permissions in your `app-config.yaml`:

```yaml
permission:
  enabled: true
  rules:
    - allow: [vcf-operations.metrics.view]
      resourceType: entity
      conditions:
        anyOf:
          - rule: HAS_TAG
            params:
              tag: 'vcf-monitored'
```

### Role-Based Access Control

Configure different access levels:

```yaml
permission:
  enabled: true
  rules:
    # Infrastructure team - full access
    - allow: [vcf-operations.metrics.view]
      resourceType: entity
      conditions:
        allOf:
          - rule: HAS_ANNOTATION
            params:
              annotation: 'backstage.io/managed-by-location'
          - rule: IS_ENTITY_OWNER
            params:
              claims: ['group:infrastructure']

    # Developers - limited access to their resources
    - allow: [vcf-operations.metrics.view]
      resourceType: entity
      conditions:
        anyOf:
          - rule: IS_ENTITY_OWNER
          - rule: HAS_SPEC
            params:
              key: 'owner'
              value: 'user:$user'
```

### Environment-Based Permissions

Different permissions for different environments:

```yaml
permission:
  enabled: true
  rules:
    # Production - restricted access
    - allow: [vcf-operations.metrics.view]
      resourceType: entity
      conditions:
        allOf:
          - rule: HAS_TAG
            params:
              tag: 'environment:production'
          - rule: IS_ENTITY_OWNER
            params:
              claims: ['group:platform-team']

    # Development - open access
    - allow: [vcf-operations.metrics.view]
      resourceType: entity
      conditions:
        anyOf:
          - rule: HAS_TAG
            params:
              tag: 'environment:development'
```

## Entity Configuration

### Virtual Machine Configuration

Configure entity metadata for VM monitoring:

```yaml
# catalog-info.yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: web-server-vm
  title: Web Server (Standalone)
  tags:
    - kind:virtualmachine
    - standalone-resource
    - vcf-monitored
  annotations:
    backstage.io/managed-by-location: 'url:https://github.com/company/infrastructure'
  links:
    - url: https://vcfa.company.com/automation/#/machines/remote-console/vra/cluster/web-server
      title: Open Remote Console
spec:
  type: virtual-machine
  owner: team:infrastructure
  lifecycle: production
```

### Non-Standalone VM Configuration

For VMs managed through VCF Automation:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: app-server
  title: Application Server
  tags:
    - kind:virtualmachine
    - vcf-monitored
  links:
    - url: https://vcfa.company.com/automation/#/build-and-deploy/all-resources/deployments/abc123
      title: Open in VCF Automation
    - url: https://vcfa.company.com/automation/#/machines/remote-console/vra/cluster-01/app-server-vm
      title: Open Remote Console  # This link is used for resource discovery
spec:
  type: virtual-machine
  owner: team:development
```

### Supervisor Namespace Configuration

For CCI namespace monitoring:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: k8s-namespace
  title: Kubernetes Namespace
  tags:
    - vcf-monitored
  annotations:
    terasky.backstage.io/vcf-automation-cci-namespace-endpoint: 'https://vcfa.company.com/proxy/k8s/namespaces/urn:vcloud:namespace:abc123-def456'
spec:
  type: namespace
  owner: team:platform
```

### VCF Automation Project Configuration

For project-level monitoring:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Domain
metadata:
  name: web-services-project
  title: Web Services Project
  tags:
    - vcf-monitored
spec:
  type: vcf-automation-project
  owner: team:web-services
```

The VCF Operations Frontend plugin provides extensive configuration options to adapt to your organization's monitoring needs and user experience requirements.