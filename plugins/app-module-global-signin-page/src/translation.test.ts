import { buildProviders } from './module';
import { globalSigninPageTranslationRef } from './translation';
import * as entryPoint from './index';

// Mimics the translation function: interpolates {{placeholders}} in either the
// default English message or an override.
const defaultMessages: Record<string, string> = {
  'signInPage.providerMessage': 'Sign in using {{provider}}',
};
const makeT =
  (overrides: Record<string, string> = {}) =>
  (key: string, options?: Record<string, string>) =>
    (overrides[key] ?? defaultMessages[key]).replace(
      /{{(\w+)}}/g,
      (_, name) => options?.[name] ?? '',
    );

const configValues: Record<string, unknown> = {
  'signinPage.providers.github.enabled': true,
  'signinPage.providers.gitlab.enabled': true,
  'signinPage.providers.gitlab.message': 'Use the company GitLab',
};
const config = {
  getOptionalBoolean: (key: string) => configValues[key],
  getOptionalString: (key: string) => configValues[key],
} as any;

describe('globalSigninPageTranslationRef', () => {
  it('is exported from the main entry point with its id', () => {
    expect(entryPoint.globalSigninPageTranslationRef).toBe(
      globalSigninPageTranslationRef,
    );
    expect(globalSigninPageTranslationRef.id).toBe('global-signin-page');
  });

  it('uses the English default message for providers', () => {
    const providers = buildProviders(config, makeT() as any);
    expect(providers[0]).toMatchObject({
      id: 'github-auth-provider',
      title: 'GitHub',
      message: 'Sign in using GitHub',
    });
  });

  it('lets a custom translation override the default message', () => {
    const providers = buildProviders(
      config,
      makeT({ 'signInPage.providerMessage': 'Anmelden mit {{provider}}' }) as any,
    );
    expect(providers[0].message).toBe('Anmelden mit GitHub');
    // A message set in config still wins over the translation.
    expect(providers[1].message).toBe('Use the company GitLab');
  });
});
