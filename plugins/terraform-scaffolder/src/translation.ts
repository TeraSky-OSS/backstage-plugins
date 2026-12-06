import {
  ApiHolder,
  coreApis,
  createTranslationRef,
} from '@backstage/frontend-plugin-api';

const validationMessages = {
  specRequired: 'Spec is required',
  moduleRequired: 'Module selection is required',
  variablesRequired: 'Module variables are required',
} as const;

/** @public */
export const terraformScaffolderTranslationRef = createTranslationRef({
  id: 'terraform-scaffolder',
  messages: {
    form: {
      moduleLabel: 'Terraform Module',
      versionLabel: 'Version',
    },
    errors: {
      loadModulesFailed: 'Failed to load module references',
      loadVariablesFailed: 'Failed to load module variables',
      fetchVersionsFailed: 'Failed to fetch module versions',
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
    .getTranslation(terraformScaffolderTranslationRef)
    .t(`validation.${key}`);
}
