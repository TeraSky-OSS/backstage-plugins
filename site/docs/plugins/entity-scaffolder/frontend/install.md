# Installing the Entity Scaffolder Content Frontend Plugin

This guide will help you install and set up the Entity Scaffolder Content frontend plugin in your Backstage instance.

## Prerequisites

Before installing the plugin, ensure you have:

1. A working Backstage instance
2. The Scaffolder plugin installed and configured
3. Access to entity pages where you want to embed templates

## Installation Steps

### 1. Add the Package

Install the plugin package using yarn:

```bash
yarn --cwd packages/app add @terasky/backstage-plugin-entity-scaffolder-content
```

### 2. Add the Plugin to Your App

The plugin supports only the new frontend system. With feature discovery enabled (`app.packages: all`), installing the package is enough. Otherwise add it to your app's features:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import entityScaffolderContentPlugin from '@terasky/backstage-plugin-entity-scaffolder-content';

export default createApp({
  features: [
    // ...
    entityScaffolderContentPlugin,
  ],
});
```

This registers the built-in entity content extensions automatically:

- `entity-content:entity-scaffolder-content/entity-scaffolder-content`: an **EntityScaffolder** tab (`/scaffolder-content`) on `kubernetes-namespace` entities, listing templates labelled `forEntity: system`.
- `entity-content:entity-scaffolder-content/entity-scaffolder-content-crossplane`: a **Scaffolder Content** tab (`/crossplane-scaffolder-content`) on Crossplane entities, listing Day 2 templates labelled `target: component`.

**Field extensions are auto-discovered**: any extension registered via `FormFieldBlueprint` is picked up without additional configuration. To embed templates with your own filters and initial state, register your own entity content extension with the exported `EntityScaffolderContent` component; see [Entity Page Integration](./configure.md#entity-page-integration).

> **Breaking change:** the legacy frontend system is no longer supported. The `createPlugin`-based plugin and its `EntityScaffolderContent` routable extension were removed, so `EntityPage.tsx` routes no longer apply. `EntityScaffolderContent` (also exported as `EntityScaffolderContentComponent`) is now the plain React component, for use in your own `EntityContentBlueprint` extensions. Import from the main entry point; the `/alpha` entry point still re-exports everything for existing imports.

### Registering Form Decorators

Form decorators are registered the same way as other Backstage extensions:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { createScaffolderFormDecorator, FormDecoratorBlueprint } from '@backstage/plugin-scaffolder-react/alpha';
import { githubAuthApiRef } from '@backstage/frontend-plugin-api';

const githubTokenDecorator = createScaffolderFormDecorator({
  id: 'github-token',
  deps: {
    githubApi: githubAuthApiRef,
  },
  decorator: async ({ setSecrets, secrets }, { githubApi }) => {
    const token = await githubApi.getAccessToken(['repo']);
    setSecrets({ ...secrets, GITHUB_TOKEN: token });
  },
});

const githubTokenDecoratorExtension = FormDecoratorBlueprint.make({
  name: 'github-token',
  params: {
    decorator: githubTokenDecorator,
  },
});

export default createApp({
  features: [
    entityScaffolderContentPlugin,
    createFrontendModule({
      pluginId: 'scaffolder',
      extensions: [githubTokenDecoratorExtension],
    }),
  ],
});
```

The decorator will run automatically for any template that declares it in `spec.formDecorators`.

## Verification

After installation, verify that:

1. The plugin appears in your `package.json` dependencies
2. The templates tab appears on matching entity pages
3. Templates are properly filtered based on entity context
4. Template forms are pre-populated with entity data
5. After template submission, an inline task progress view (steps, logs, outputs) is displayed

## Troubleshooting

Common issues and solutions:

1. **Templates Tab Not Showing**
    - Ensure the plugin is included in your app's features (or discovered through `app.packages`)
    - Check that the entity matches the extension's filter (entity type `kubernetes-namespace` or `crossplane*` for the built-in tabs)
    - Check that the extension is not disabled in `app.extensions`

2. **Templates Not Filtered**
    - Review `templateGroupFilters` configuration
    - Check template metadata and labels
    - Verify entity type matching

3. **Form Pre-population Issues**
    - Check `buildInitialState` function signature — it now receives both `entity` and `template` as arguments
    - Verify entity data access
    - Review data transformation logic

4. **Field Extensions Not Rendering**
    - Ensure extensions are registered via `FormFieldBlueprint`
    - Or pass them explicitly via the `ScaffolderFieldExtensions` prop (see [Configuration Guide](./configure.md#field-extensions))

5. **Form Decorator Not Executing**
    - Ensure the template declares the decorator in `spec.formDecorators`
    - Verify the decorator is registered via `FormDecoratorBlueprint` with the matching `id`
    - Check the browser console for any API resolution errors

For configuration options and customisation, proceed to the [Configuration Guide](./configure.md).
