import {
  ApiHolder,
  coreApis,
  createTranslationRef,
} from '@backstage/frontend-plugin-api';

const validationMessages = {
  configRequired: 'Spring configuration is required',
  groupIdRequired: 'Group ID is required',
  artifactIdRequired: 'Artifact ID is required',
} as const;

/** @public */
export const springInitializerTranslationRef = createTranslationRef({
  id: 'spring-initializer',
  messages: {
    form: {
      title: 'Spring Boot Project Configuration',
      noMetadata: 'No metadata available',
      readOnlyLabel: '{{label}} (Read-only)',
      projectMetadataTitle: 'Project Metadata',
    },
    fields: {
      projectType: 'Project Type',
      language: 'Language',
      bootVersion: 'Spring Boot Version',
      group: 'Group',
      groupDescription: 'e.g., com.example',
      artifact: 'Artifact',
      artifactDescription: 'e.g., demo',
      name: 'Name',
      nameDescription: 'Project name',
      description: 'Description',
      descriptionDescription: 'Project description',
      packageName: 'Package Name',
      packageNameDescription: 'e.g., com.example.demo',
      version: 'Version',
      versionDescription: 'Project version',
      packaging: 'Packaging',
      javaVersion: 'Java Version',
    },
    dependencies: {
      title: 'Dependencies',
      selectedTitle: 'Selected Dependencies ({{count}})',
      requiredTag: '{{name}} (Required)',
      categorySummary: '{{category}} ({{available}}/{{total}} available)',
      required: '(Required)',
      disallowed: '(Disallowed by policy)',
      incompatible: '(Incompatible: requires {{versionRange}})',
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
    .getTranslation(springInitializerTranslationRef)
    .t(`validation.${key}`);
}
