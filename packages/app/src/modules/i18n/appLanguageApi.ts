import {
  ApiBlueprint,
  AppLanguageApi,
  appLanguageApiRef,
  coreApis,
} from '@backstage/frontend-plugin-api';
import type { Observable, Observer, Subscription } from '@backstage/types';

/** Same key as Backstage's own language selector, so saved choices carry over. */
const STORAGE_KEY = 'language';
const DEFAULT_LANGUAGES = ['en', 'he'];

type LanguageState = { language: string };

/**
 * App language API that reads the languages from top-level `i18n.*` config
 * instead of `app.extensions`. Config files replace lists instead of merging
 * them, so a local or deployment config with its own `app.extensions` would
 * otherwise drop the language setting and hide the picker.
 */
export class ConfigAppLanguageApi implements AppLanguageApi {
  readonly #languages: string[];
  #language: string;
  readonly #observers = new Set<Observer<LanguageState>>();

  static create(options: {
    availableLanguages?: string[];
    defaultLanguage?: string;
  }): ConfigAppLanguageApi {
    const languages = Array.from(
      new Set(
        options.availableLanguages?.length
          ? options.availableLanguages
          : DEFAULT_LANGUAGES,
      ),
    );
    const fallback = languages.includes(options.defaultLanguage ?? '')
      ? options.defaultLanguage!
      : languages[0];
    const stored = readStoredLanguage();
    return new ConfigAppLanguageApi(
      languages,
      stored && languages.includes(stored) ? stored : fallback,
    );
  }

  private constructor(languages: string[], language: string) {
    this.#languages = languages;
    this.#language = language;
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', event => {
        // Another tab may offer languages this one doesn't; ignore those,
        // as startup does for a stored language.
        if (
          event.key === STORAGE_KEY &&
          event.newValue &&
          this.#languages.includes(event.newValue)
        ) {
          this.#apply(event.newValue, false);
        }
      });
    }
  }

  getAvailableLanguages(): { languages: string[] } {
    return { languages: this.#languages.slice() };
  }

  getLanguage(): { language: string } {
    return { language: this.#language };
  }

  setLanguage(language?: string): void {
    this.#apply(language ?? this.#languages[0], true);
  }

  language$(): Observable<LanguageState> {
    const subscribe = (
      observerOrNext?:
        | Observer<LanguageState>
        | ((value: LanguageState) => void),
    ): Subscription => {
      const observer: Observer<LanguageState> =
        typeof observerOrNext === 'function'
          ? { next: observerOrNext }
          : observerOrNext ?? {};
      this.#observers.add(observer);
      observer.next?.({ language: this.#language });
      let closed = false;
      return {
        unsubscribe: () => {
          closed = true;
          this.#observers.delete(observer);
        },
        get closed() {
          return closed;
        },
      };
    };
    const observable = {
      subscribe,
      [Symbol.observable]() {
        return observable;
      },
    } as Observable<LanguageState>;
    return observable;
  }

  #apply(language: string, persist: boolean) {
    if (!this.#languages.includes(language)) {
      throw new Error(
        `Failed to change language to '${language}', available languages are '${this.#languages.join(
          "', '",
        )}'`,
      );
    }
    if (persist) {
      try {
        window.localStorage?.setItem(STORAGE_KEY, language);
      } catch {
        // Storage unavailable (private mode); the choice lasts for this tab.
      }
    }
    if (language === this.#language) {
      return;
    }
    this.#language = language;
    for (const observer of this.#observers) {
      observer.next?.({ language });
    }
  }
}

function readStoredLanguage(): string | undefined {
  try {
    return window.localStorage?.getItem(STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Replaces `api:app/app-language`. Languages come from `i18n.availableLanguages`
 * and `i18n.defaultLanguage` (defaults: English and Hebrew, English first).
 */
export const appLanguageApi = ApiBlueprint.make({
  name: 'app-language',
  params: defineParams =>
    defineParams({
      api: appLanguageApiRef,
      deps: { configApi: coreApis.config },
      factory: ({ configApi }) =>
        ConfigAppLanguageApi.create({
          availableLanguages: configApi.getOptionalStringArray(
            'i18n.availableLanguages',
          ),
          defaultLanguage: configApi.getOptionalString('i18n.defaultLanguage'),
        }),
    }),
});
