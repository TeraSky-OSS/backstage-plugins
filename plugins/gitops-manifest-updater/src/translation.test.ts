import { coreApis } from '@backstage/frontend-plugin-api';
import { validateGitOpsManifestUpdater } from './components/GitOpsManifestUpdaterField';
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

describe('gitopsManifestUpdaterTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.gitopsManifestUpdaterTranslationRef).toBeDefined();
    expect(entryPoint.gitopsManifestUpdaterTranslationRef.id).toBe('gitops-manifest-updater');
  });

  it('lets a custom translation override the validation message', () => {
    const addError = jest.fn();
    validateGitOpsManifestUpdater(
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

  it('falls back to the English validation message without a translation API', () => {
    const addError = jest.fn();
    validateGitOpsManifestUpdater(
      undefined as any,
      { addError } as any,
      { apiHolder: apiHolderWith(undefined) } as any,
    );
    expect(addError).toHaveBeenCalledWith('Spec is required');
  });
});
