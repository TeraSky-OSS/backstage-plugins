import { coreApis } from '@backstage/frontend-plugin-api';
import { validateTerraformModule } from './components/FormField';
import * as entryPoint from './index';

// A minimal translation API that returns the given overrides, falling back to
// the key so that a missing override is easy to spot.
const fakeTranslationApi = (overrides: Record<string, string>) => ({
  getTranslation: () => ({
    ready: true,
    t: (key: string) => overrides[key] ?? key,
  }),
});

const apiHolderWith = (translationApi: unknown) => ({
  get: (ref: { id: string }) =>
    ref.id === coreApis.translation.id ? translationApi : undefined,
});

describe('terraformScaffolderTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.terraformScaffolderTranslationRef).toBeDefined();
    expect(entryPoint.terraformScaffolderTranslationRef.id).toBe('terraform-scaffolder');
  });

  it('lets a custom translation override the validation message', () => {
    const addError = jest.fn();
    validateTerraformModule(
      undefined as any,
      { addError } as any,
      {
        apiHolder: apiHolderWith(
          fakeTranslationApi({ 'validation.specRequired': 'Spec fehlt' }),
        ),
      } as any,
    );
    expect(addError).toHaveBeenCalledWith('Spec fehlt');
  });

  it('requires a module and its variables', () => {
    const addError = jest.fn();
    validateTerraformModule({} as any, { addError } as any, { apiHolder: apiHolderWith(undefined) } as any);
    expect(addError.mock.calls).toEqual([
      ['Module selection is required'],
      ['Module variables are required'],
    ]);
  });

  it('accepts a selected module with its variables', () => {
    const addError = jest.fn();
    validateTerraformModule(
      { module: 'vpc', variables: {} } as any,
      { addError } as any,
      { apiHolder: apiHolderWith(undefined) } as any,
    );
    expect(addError).not.toHaveBeenCalled();
  });

  it('falls back to the English validation message without a translation API', () => {
    const addError = jest.fn();
    validateTerraformModule(
      undefined as any,
      { addError } as any,
      { apiHolder: apiHolderWith(undefined) } as any,
    );
    expect(addError).toHaveBeenCalledWith('Spec is required');
  });
});
