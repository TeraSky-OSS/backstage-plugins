# Configuring the ScaleOps Frontend Plugin

This guide covers the frontend-specific configuration options for the ScaleOps plugin.

## Backend Configuration

**Important:** All authentication and API configuration is handled by the backend plugin. See the [Backend Configuration Guide](../backend/configure.md) for:
- ScaleOps authentication setup
- Dashboard link enablement
- API connectivity

The frontend plugin automatically uses the backend API at `/api/scaleops/api/*`.

## Entity Configuration

The frontend plugin displays data for entities with the required annotation.

### Required Annotation

Add to your `catalog-info.yaml`:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: my-service
  annotations:
    backstage.io/kubernetes-label-selector: 'app=my-service,env=prod'
spec:
  type: service
  lifecycle: production
```

### Label Selector Format

The `kubernetes-label-selector` annotation should contain Kubernetes labels in the format:

```yaml
# Single label
backstage.io/kubernetes-label-selector: 'app=my-service'

# Multiple labels (AND logic)
backstage.io/kubernetes-label-selector: 'app=my-service,env=prod,tier=backend'
```

## Component Placement

The plugin supports the new frontend system only (the legacy frontend system is no longer supported). It is configured automatically:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import scaleopsPlugin from '@terasky/backstage-plugin-scaleops-frontend';

export default createApp({
  features: [
    // ... other features
    scaleopsPlugin,
  ],
});
```

The plugin provides two extensions, both shown only for entities with the `backstage.io/kubernetes-label-selector` annotation (`isScaleopsAvailable`):

- `entity-content:scaleops/scaleops.dashboard` - the "ScaleOps Dashboard" tab at `/scaleops`
- `entity-card:scaleops/scaleops.overview` - the ScaleOps summary card on the entity overview page

No manual route configuration needed - the plugin automatically appears on entities with the correct annotation.

## Display Customization

### Tab Title

Customize the tab title (or path) in `app-config.yaml`:

```yaml
app:
  extensions:
    - entity-content:scaleops/scaleops.dashboard:
        config:
          title: Cost Optimization # Custom title
```

The summary card can be disabled the same way:

```yaml
app:
  extensions:
    - entity-card:scaleops/scaleops.overview: false
```

### Conditional Display

The `isScaleopsAvailable` function checks for the `kubernetes-label-selector` annotation. The tab only appears when this annotation is present.

## Translations

Every string the plugin shows (the entity tab title, table and column titles, card titles and labels, Yes/No and unit labels) comes from the `scaleopsTranslationRef` translation ref, whose id is `scaleops`. The plugin ships English only. To translate it, or to change some of the English wording, add a translation extension to your app:

```ts
// packages/app/src/translations/scaleops.ts
import { createTranslationResource } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { scaleopsTranslationRef } from '@terasky/backstage-plugin-scaleops-frontend';

export const scaleopsTranslations = TranslationBlueprint.make({
  name: 'scaleops-de',
  params: {
    resource: createTranslationResource({
      ref: scaleopsTranslationRef,
      translations: {
        de: () => import('./scaleops-de'),
      },
    }),
  },
});
```

```ts
// packages/app/src/translations/scaleops-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { scaleopsTranslationRef } from '@terasky/backstage-plugin-scaleops-frontend';

export default createTranslationMessages({
  ref: scaleopsTranslationRef,
  messages: {
    'entityContent.title': 'ScaleOps-Dashboard',
    'workloadsTable.title': 'ScaleOps-Workloads',
    'savingsCard.title': 'Mögliche Einsparungen',
  },
});
```

Then pass the extension to your app, for example with
`createFrontendModule({ pluginId: 'app', extensions: [scaleopsTranslations] })`
in the app's `features`. Keys you leave out keep their English text. Workload data returned by ScaleOps (cluster, workload and policy names, error text) is shown as it is. The full
list of keys and their default messages is in
[`src/translation.ts`](https://github.com/TeraSky-OSS/backstage-plugins/blob/main/plugins/scaleops-frontend/src/translation.ts).

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { scaleopsTranslationRef } from '@terasky/backstage-plugin-scaleops-frontend';

export const scaleopsWording = TranslationBlueprint.make({
  name: 'scaleops-en',
  params: {
    resource: createTranslationMessages({
      ref: scaleopsTranslationRef,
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

### Entity Annotations

1. **Label Accuracy**
   - Ensure labels match your Kubernetes workloads exactly
   - Use the same labels ScaleOps uses to track workloads
   - Test labels against your cluster

2. **Label Specificity**
   - Use specific labels to avoid matching unrelated workloads
   - Include environment labels when appropriate
   - Document label meanings in entity descriptions

### UI Integration

1. **Tab Placement**
   - Place near other operations/monitoring tabs
   - Use consistent naming across services
   - Consider your team's workflow

2. **Component Selection**
   - Use the dashboard tab for detailed analysis
   - Use the card for a quick overview
   - Disable either extension in `app-config.yaml` if you only want one

## Troubleshooting

### Tab Not Appearing

**Issue:** ScaleOps tab doesn't show on entity page

**Solutions:**
1. Verify `backstage.io/kubernetes-label-selector` annotation exists
2. Check annotation format is correct
3. Ensure `isScaleopsAvailable` condition is used
4. Check browser console for errors

### No Data Displayed

**Issue:** Tab appears but shows no data

**Solutions:**
1. Verify backend plugin is installed and configured
2. Check entity labels match ScaleOps workloads
3. Verify ScaleOps has data for those labels
4. Check browser console for API errors
5. Verify backend authentication is working

### Dashboard Links Not Working

**Issue:** "View Dashboard" links don't work

**Solution:**
- Enable dashboard links in backend configuration:
  ```yaml
  scaleops:
    linkToDashboard: true
  ```

For backend configuration issues, see the [Backend Configuration Guide](../backend/configure.md).
