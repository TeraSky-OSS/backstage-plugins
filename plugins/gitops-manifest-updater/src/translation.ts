import {
  ApiHolder,
  coreApis,
  createTranslationRef,
} from '@backstage/frontend-plugin-api';

const validationMessages = {
  specRequired: 'Spec is required',
} as const;

/** @public */
export const gitopsManifestUpdaterTranslationRef = createTranslationRef({
  id: 'gitops-manifest-updater',
  messages: {
    form: {
      sourceFileUrlLabel: 'Source File URL',
      sourceFileUrlDescription:
        'The URL to the YAML file in your repository if not available in the entity annotations',
      showCrossplaneSettings: 'Show Crossplane Settings',
      fieldLabel: '{{label}}:',
      noneOption: 'None',
    },
    metadata: {
      editToggle: 'Edit Metadata (Labels & Annotations)',
      title: 'Metadata',
      apiVersion: 'API Version',
      kind: 'Kind',
      name: 'Name',
      labels: 'Labels',
      annotations: 'Annotations',
    },
    keyValueEditor: {
      key: 'Key',
      value: 'Value',
      remove: 'Remove',
      add: 'Add',
    },
    arrayEditor: {
      itemLabel: 'Item {{index}}',
      removeItem: 'Remove item {{index}}',
      addItem: 'Add Item',
    },
    errors: {
      entityNotFound: 'Entity not found',
      fetchEntityFailed: 'Failed to fetch entity: {{error}}',
      noScmIntegration: 'No matching SCM integration found for URL',
      invalidGithubUrl:
        'Invalid GitHub URL format: {{url}}. Expected format: https://github.com/owner/repo/blob/branch/path/to/file.yaml',
      githubTokenFailed: 'Failed to get GitHub authentication token',
      invalidGitlabUrl:
        'Invalid GitLab URL format: {{url}}. Expected format: https://gitlab.com/group/project/-/blob/branch/path/to/file.yaml',
      gitlabTokenFailed: 'Failed to get GitLab authentication token',
      invalidBitbucketCloudUrl:
        'Invalid Bitbucket Cloud URL format: {{url}}. Expected format: https://bitbucket.org/workspace/repo/src/branch/path/to/file.yaml',
      bitbucketTokenFailed: 'Failed to get Bitbucket authentication token',
      invalidBitbucketServerUrl:
        'Invalid Bitbucket Server URL format: {{url}}. Expected format: https://bitbucket.company.com/projects/PROJECT/repos/repo/browse/path/to/file.yaml?at=branch',
      bitbucketServerTokenFailed:
        'Failed to get Bitbucket Server authentication token',
      unsupportedScmType:
        'Unsupported SCM integration type: {{type}}. Supported types: github, gitlab, bitbucket, bitbucket-server',
      fetchManifestFailed: 'Failed to fetch manifest: {{status}} {{statusText}}',
      parseYamlFailed: 'Failed to parse YAML content: {{message}}',
      invalidYaml: 'Invalid YAML content: expected an object',
      noApiEntity: 'No matching API entity found',
      invalidCrdVersions:
        'Invalid CRD definition: missing or invalid versions array',
      noCrdVersion: 'No suitable CRD version found for {{version}}',
      invalidCrdSchema:
        'Invalid CRD schema: missing spec.properties in openAPIV3Schema',
      invalidOpenApiSpec:
        'Invalid OpenAPI spec: missing Resource schema in components.schemas',
    },
    validation: validationMessages,
  },
});

/**
 * Translates a field validation message. Field validators run outside React,
 * so they read the translation API from the scaffolder's API holder, falling
 * back to the English message when it is not available.
 *
 * @internal
 */
export function getValidationMessage(
  apiHolder: ApiHolder | undefined,
  key: keyof typeof validationMessages,
): string {
  const translationApi = apiHolder?.get(coreApis.translation);
  if (!translationApi) {
    return validationMessages[key];
  }
  return translationApi
    .getTranslation(gitopsManifestUpdaterTranslationRef)
    .t(`validation.${key}`);
}
