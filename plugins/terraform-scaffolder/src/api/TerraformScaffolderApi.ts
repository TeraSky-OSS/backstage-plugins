import { createApiRef } from '@backstage/frontend-plugin-api';
import { TerraformModuleReference, TerraformVariable } from '../types';

export interface TerraformScaffolderApi {
  getModuleReferences(): Promise<TerraformModuleReference[]>;
  getModuleVariables(moduleRef: TerraformModuleReference, selectedVersion?: string): Promise<TerraformVariable[]>;
  getModuleVersions(moduleRef: TerraformModuleReference): Promise<string[]>;
}

/** @public */
export const terraformScaffolderApiRef = createApiRef<TerraformScaffolderApi>().with({
  id: 'plugin.terraform-scaffolder.service',
});
