export {
  default,
  terraformScaffolderPlugin,
  terraformModuleExtension,
  terraformModuleApi,
} from './plugin';
export { TerraformModuleForm } from './components/TerraformModuleForm';
export type {
  TerraformModuleData,
  TerraformModuleReference,
  TerraformVariable,
} from './types';
export { terraformScaffolderApiRef } from './api/TerraformScaffolderApi';
export type { TerraformScaffolderApi } from './api/TerraformScaffolderApi';
export { TerraformScaffolderClient } from './api/TerraformScaffolderClient';
export { terraformScaffolderTranslationRef } from './translation';
