import { createTranslationRef } from '@backstage/frontend-plugin-api';

/**
 * Translation ref for the global sign-in page module.
 *
 * This package is a module of the `app` plugin rather than a plugin of its
 * own, so the ref uses the id `global-signin-page`.
 *
 * @public
 */
export const globalSigninPageTranslationRef = createTranslationRef({
  id: 'global-signin-page',
  messages: {
    signInPage: {
      providerMessage: 'Sign in using {{provider}}',
    },
  },
});
