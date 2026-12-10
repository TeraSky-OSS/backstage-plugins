export interface Config {
  i18n?: {
    /**
     * Languages users can pick under Settings (`en`, `he`). Defaults to
     * English and Hebrew. With one language the picker is hidden.
     *
     * Use two-letter codes: translation files are
     * `translations/messages/<ref-id>.<code>.json`, and
     * `yarn translations:import` skips regional tags such as `pt-BR`.
     * @visibility frontend
     */
    availableLanguages?: string[];
    /**
     * Language for users who haven't picked one. Defaults to the first
     * available language.
     * @visibility frontend
     */
    defaultLanguage?: string;
  };
}
