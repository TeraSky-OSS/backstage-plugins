import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import pluginTranslations from '../../translations/resources';
import { appLanguageApi } from './appLanguageApi';

export { appTranslationRef } from './translation';
export { languageDirection, useAppLanguage } from './locale';

/**
 * Translations for the app's plugins, one `translation:app/<ref id>`
 * extension per translation ref. Messages live in
 * `packages/app/translations/messages/<ref-id>.<lang>.json`; the wiring in
 * `src/translations/resources.ts` is generated from them with
 * `yarn translations:import`.
 */
const pluginTranslationExtensions = pluginTranslations.map(resource =>
  TranslationBlueprint.make({
    name: resource.id.replace(/[^a-zA-Z0-9-]/g, '-'),
    params: { resource },
  }),
);

/** The app language API (from `i18n.*` config) and the plugin translations. */
export const i18nModule = createFrontendModule({
  pluginId: 'app',
  extensions: [appLanguageApi, ...pluginTranslationExtensions],
});
