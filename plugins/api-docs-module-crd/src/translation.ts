import { createTranslationRef } from '@backstage/frontend-plugin-api';

/**
 * Translation ref for the CRD API definition widget.
 *
 * This package is a module of the `api-docs` plugin, so the ref has its own
 * id, `api-docs-module-crd`, to stay separate from the api-docs plugin's own
 * messages.
 *
 * @public
 */
export const apiDocsModuleCrdTranslationRef = createTranslationRef({
  id: 'api-docs-module-crd',
  messages: {
    widget: {
      parseFailed: 'Failed to parse CRD definition',
      emptySchema: 'This CRD has an empty or unspecified schema.',
      copyExampleYaml: 'Copy Example YAML',
      copied: 'Copied!',
      copyFailed: 'Copy failed: clipboard unavailable',
      collapseAll: '- collapse all',
      expandAll: '+ expand all',
      selectVersion: 'Select Version',
      versionOptionStorage: '{{name}} (storage)',
      versionOptionServed: '{{name}} (served)',
      storageBadge: 'storage',
      servedBadge: 'served',
    },
    partLabel: {
      kind: 'Kind',
      group: 'Group',
      version: 'Version',
    },
    schema: {
      required: 'required',
      default: 'default: {{value}}',
      allowedValues: 'Allowed values:',
      copyLink: 'Copy link to this property',
      noDescription: '_No Description Provided._',
    },
  },
});
