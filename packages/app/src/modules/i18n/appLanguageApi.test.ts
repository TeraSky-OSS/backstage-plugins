import { ConfigAppLanguageApi } from './appLanguageApi';

describe('ConfigAppLanguageApi', () => {
  beforeEach(() => window.localStorage.clear());

  it('defaults to English and Hebrew, English first', () => {
    const api = ConfigAppLanguageApi.create({});
    expect(api.getAvailableLanguages().languages).toEqual(['en', 'he']);
    expect(api.getLanguage().language).toBe('en');
  });

  it('uses the configured languages and default', () => {
    const api = ConfigAppLanguageApi.create({
      availableLanguages: ['en', 'he'],
      defaultLanguage: 'he',
    });
    expect(api.getLanguage().language).toBe('he');
  });

  it('falls back to the first language for an unknown default', () => {
    const api = ConfigAppLanguageApi.create({
      availableLanguages: ['en'],
      defaultLanguage: 'he',
    });
    expect(api.getLanguage().language).toBe('en');
  });

  it('restores and saves the chosen language and notifies subscribers', () => {
    window.localStorage.setItem('language', 'he');
    const api = ConfigAppLanguageApi.create({});
    expect(api.getLanguage().language).toBe('he');

    const seen: string[] = [];
    const sub = api
      .language$()
      .subscribe(({ language }) => seen.push(language));
    api.setLanguage('en');
    sub.unsubscribe();
    api.setLanguage('he');

    expect(seen).toEqual(['he', 'en']);
    expect(window.localStorage.getItem('language')).toBe('he');
    expect(() => api.setLanguage('fr')).toThrow(/available languages/);
  });

  it('ignores languages from other tabs that this app does not offer', () => {
    const api = ConfigAppLanguageApi.create({ availableLanguages: ['en'] });
    const dispatch = () =>
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'language', newValue: 'he' }),
      );
    expect(dispatch).not.toThrow();
    expect(api.getLanguage().language).toBe('en');
  });
});
