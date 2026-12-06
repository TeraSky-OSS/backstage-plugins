# Configuring the Terraform Scaffolder Plugin

This guide covers the configuration options available for the Terraform Scaffolder plugin.

## Module Sources Configuration

The plugin supports three different ways to configure module sources:

### 1. Configuration-based Modules

Configure modules directly in your `app-config.yaml`:

```yaml
terraformScaffolder:
  # Enable proxy support for private GitHub repositories
  useProxyForGitHub: true
  
  moduleReferences:
    - name: 'AWS ECR Module'
      url: 'https://github.com/terraform-aws-modules/terraform-aws-ecr'
      refs:
        - 'v3.1.0'
        - 'v3.0.0'
      description: 'AWS ECR Module'
    
    # Registry module reference
    - name: 'VPC Module'
      url: 'terraform-aws-modules/vpc/aws'  # Registry path format
      refs:
        - 'v6.0.1'
        - 'v6.0.0'
      description: 'AWS VPC Module'
```

#### Module Reference Options

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| name | string | Yes | Display name for the module |
| url | string | Yes | GitHub URL or registry path |
| refs | string[] | No | List of versions (tags/branches) |
| description | string | No | Module description for UI |

### 2. Catalog-based Modules

Define modules in your Backstage catalog using annotations:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: my-terraform-module
  annotations:
    terasky.backstage.io/terraform-module-url: 'https://github.com/org/module'
    terasky.backstage.io/terraform-module-name: 'My Module'
    terasky.backstage.io/terraform-module-ref: 'v1.0.0'
    terasky.backstage.io/terraform-module-description: 'Description of the module'
spec:
  type: terraform-module
  # ... other spec fields
```

### 3. Registry-based Modules

Configure Terraform Registry integration:

```yaml
terraformScaffolder:
  registryReferences:
    returnAllVersions: true  # Fetch all versions for each module
    namespaces:
      - terraform-aws-modules
      - vmware
```

## Private Repository Access

### GitHub Proxy Configuration

For private GitHub repositories, configure both the plugin and proxy settings:

1. Enable proxy in the plugin:
```yaml
terraformScaffolder:
  useProxyForGitHub: true
```

2. Configure the proxy endpoint:
```yaml
proxy:
  endpoints:
    '/github-raw':
      target: 'https://raw.githubusercontent.com'
      changeOrigin: true
      headers:
        Authorization: 'Token ${GITHUB_TOKEN}'
```

## Template Configuration

### Basic Field Usage

```yaml
parameters:
  - title: Infrastructure
    properties:
      infrastructure:
        title: Terraform Module
        type: string
        ui:field: TerraformModule
```

## Variable Handling

The plugin automatically handles different variable types:

### Simple Types
- string
- number
- boolean

### Complex Types
- list
- map
- object

### Sensitive Variables

Variables marked as sensitive in variables.tf are automatically handled:

```hcl
variable "password" {
  type      = string
  sensitive = true
}
```

These will be:
1. Masked in the UI
2. Treated securely in templates
3. Never logged or displayed

## Translations

Every string the `TerraformModule` field shows (the module and version labels, error messages and the field's validation message) comes from the `terraformScaffolderTranslationRef` translation ref, whose id is `terraform-scaffolder`. The plugin ships English only. To translate it, or to change some of the English wording, add a translation extension to your app:

```ts
// packages/app/src/translations/terraformScaffolder.ts
import { createTranslationResource } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { terraformScaffolderTranslationRef } from '@terasky/backstage-plugin-terraform-scaffolder';

export const terraformScaffolderTranslations = TranslationBlueprint.make({
  name: 'terraform-scaffolder-de',
  params: {
    resource: createTranslationResource({
      ref: terraformScaffolderTranslationRef,
      translations: {
        de: () => import('./terraformScaffolder-de'),
      },
    }),
  },
});
```

```ts
// packages/app/src/translations/terraformScaffolder-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { terraformScaffolderTranslationRef } from '@terasky/backstage-plugin-terraform-scaffolder';

export default createTranslationMessages({
  ref: terraformScaffolderTranslationRef,
  messages: {
    'form.moduleLabel': 'Terraform-Modul',
    'errors.loadModulesFailed': 'Modulreferenzen konnten nicht geladen werden',
  },
});
```

Then pass the extension to your app, for example with
`createFrontendModule({ pluginId: 'app', extensions: [terraformScaffolderTranslations] })`
in the app's `features`. Keys you leave out keep their English text. Variable names and descriptions come from the module's `variables.tf` and are shown as they are. The full
list of keys and their default messages is in
[`src/translation.ts`](https://github.com/TeraSky-OSS/backstage-plugins/blob/main/plugins/terraform-scaffolder/src/translation.ts).

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { terraformScaffolderTranslationRef } from '@terasky/backstage-plugin-terraform-scaffolder';

export const terraformScaffolderWording = TranslationBlueprint.make({
  name: 'terraform-scaffolder-en',
  params: {
    resource: createTranslationMessages({
      ref: terraformScaffolderTranslationRef,
      messages: {
        'form.moduleLabel': 'Your wording',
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

### Module Organization
- Use consistent naming conventions
- Provide clear descriptions
- Use semantic versioning for refs
- Group related modules together

### Security
- Use specific refs instead of 'main'
- Properly mark sensitive variables
- Use private repositories for sensitive modules
- Configure proxy settings for private repos

### Version Management
- Use semantic versioning for module versions
- Test modules before adding new versions
- Keep version lists up to date
- Document breaking changes between versions

### Maintenance
- Regular updates of module refs
- Version tracking
- Documentation updates
- Monitor module usage