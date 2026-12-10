export interface Config {
  i18n?: {
    /**
     * Languages users can pick under Settings (`en`, `he`). Defaults to
     * English and Hebrew. With one language the picker is hidden.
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
