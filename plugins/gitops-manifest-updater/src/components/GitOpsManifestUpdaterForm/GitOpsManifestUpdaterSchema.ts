import { makeFieldSchema } from '@backstage/plugin-scaffolder-react';

/** @public - Schema for the form field (createFormField) */
export const GitOpsManifestUpdaterFieldSchema = makeFieldSchema({
  output: z => z.object({}),
  uiOptions: z => z.object({}),
});

/** @public - Field schema with UI options type (makeFieldSchema) */
export const GitOpsManifestUpdaterSchema = {
  uiSchema: {
    'ui:field': 'GitOpsManifestUpdater',
  },
  schema: {
    type: 'object' as const,
    properties: {},
  },
  returnValue: {
    type: 'object' as const,
    properties: {},
    additionalProperties: true,
  },
}; 