import { createFormField } from '@backstage/plugin-scaffolder-react/alpha';
import type { ApiHolder } from '@backstage/frontend-plugin-api';
import { SpringInitializerForm } from './SpringInitializerForm';
import type { JsonObject } from '@backstage/types';
import { getValidationMessage } from '../translation';

interface FieldValidation {
  addError: (message: string) => void;
}

/** @internal */
export const validateSpringInitializer = (
  formData: JsonObject | undefined,
  validation: FieldValidation,
  context?: { apiHolder: ApiHolder },
) => {
  const apiHolder = context?.apiHolder;
  if (!formData) {
    validation.addError(getValidationMessage(apiHolder, 'configRequired'));
  }
  if (formData && !formData.groupId) {
    validation.addError(getValidationMessage(apiHolder, 'groupIdRequired'));
  }
  if (formData && !formData.artifactId) {
    validation.addError(
      getValidationMessage(apiHolder, 'artifactIdRequired'),
    );
  }
};

/** @public */
export const springInitializerField = createFormField({
  name: 'SpringInitializer',
  component: SpringInitializerForm,
  validation: validateSpringInitializer,
});
