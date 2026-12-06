import { createFormField } from '@backstage/plugin-scaffolder-react/alpha';
import type { ApiHolder } from '@backstage/frontend-plugin-api';
import { GitOpsManifestUpdaterForm } from './GitOpsManifestUpdaterForm/GitOpsManifestUpdaterForm';
import { GitOpsManifestUpdaterFieldSchema } from './GitOpsManifestUpdaterForm/GitOpsManifestUpdaterSchema';
import { JsonObject } from '@backstage/types';
import { getValidationMessage } from '../translation';

interface FieldValidation {
  addError: (message: string) => void;
}

/** @internal */
export const validateGitOpsManifestUpdater = (
  formData: JsonObject | undefined,
  validation: FieldValidation,
  context?: { apiHolder: ApiHolder },
) => {
  if (!formData) {
    validation.addError(
      getValidationMessage(context?.apiHolder, 'specRequired'),
    );
  }
};

/** @public */
export const gitopsManifestUpdaterField = createFormField({
  name: 'GitOpsManifestUpdater',
  component: GitOpsManifestUpdaterForm,
  schema: GitOpsManifestUpdaterFieldSchema,
  validation: validateGitOpsManifestUpdater,
});

