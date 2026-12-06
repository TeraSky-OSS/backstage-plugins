import {
  ApiBlueprint,
  coreApis,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { FormFieldBlueprint } from '@backstage/plugin-scaffolder-react/alpha';
import { TerraformScaffolderClient } from './api/TerraformScaffolderClient';
import { terraformScaffolderApiRef } from './api/TerraformScaffolderApi';
import { catalogApiRef } from '@backstage/plugin-catalog-react';

/** @public */
export const terraformModuleExtension = FormFieldBlueprint.make({
  name: 'TerraformModule',
  params: {
    field: () =>
      import('./components/FormField').then(m => m.terraformFormField),
  },
});

/** @public */
export const terraformModuleApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: terraformScaffolderApiRef,
      deps: {
        configApi: coreApis.config,
        catalogApi: catalogApiRef,
        identityApi: coreApis.identity,
      },
      factory: ({ configApi, catalogApi, identityApi }) =>
        new TerraformScaffolderClient({ configApi, catalogApi, identityApi }),
    }),
});

/** @public */
export const terraformScaffolderPlugin = createFrontendPlugin({
  pluginId: 'terraform-scaffolder',
  extensions: [terraformModuleApi, terraformModuleExtension],
});

export default terraformScaffolderPlugin;
