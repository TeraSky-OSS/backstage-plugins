import { createFormField } from '@backstage/plugin-scaffolder-react/alpha';
import { TerraformModuleForm } from './TerraformModuleForm';
import { JsonObject } from '@backstage/types';
import { makeFieldSchema } from '@backstage/plugin-scaffolder-react';
import type { ApiHolder } from '@backstage/frontend-plugin-api';
import { getValidationMessage } from '../translation';

interface FieldValidation {
  addError: (message: string) => void;
}

/** @alpha */
export const TerraformModuleInputFieldSchema = makeFieldSchema({
  output: z => z.string(),
  uiOptions: z => z.object({}),
});

/** @internal */
export const validateTerraformModule = (
  formData: JsonObject | undefined,
  validation: FieldValidation,
  context?: { apiHolder: ApiHolder },
) => {
  if (!formData) {
    validation.addError(
      getValidationMessage(context?.apiHolder, 'specRequired'),
    );
    return;
  }
  if (!formData.module) {
    validation.addError(
      getValidationMessage(context?.apiHolder, 'moduleRequired'),
    );
  }
  if (!formData.variables) {
    validation.addError(
      getValidationMessage(context?.apiHolder, 'variablesRequired'),
    );
  }
};

export const terraformFormField = createFormField({
  name: 'TerraformModule',
  component: TerraformModuleForm,
  schema: TerraformModuleInputFieldSchema,
  validation: validateTerraformModule,
})