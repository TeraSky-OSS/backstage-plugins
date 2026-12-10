import { useEffect, useMemo, useState } from 'react';
import { coreApis, useApi } from '@backstage/frontend-plugin-api';

const RTL_LANGUAGES = new Set(['he', 'iw', 'ar', 'fa', 'ur', 'yi']);

/** Text direction of a language code such as `he` or `en-US`. */
export function languageDirection(language: string | undefined): 'rtl' | 'ltr' {
  const base = (language ?? '').toLowerCase().split(/[-_]/)[0];
  return RTL_LANGUAGES.has(base) ? 'rtl' : 'ltr';
}

/** The app's current language, updated when the user changes it. */
export function useAppLanguage(): string {
  const languageApi = useApi(coreApis.appLanguage);
  const initial = useMemo(() => languageApi.getLanguage(), [languageApi]);
  const observable = useMemo(() => languageApi.language$(), [languageApi]);
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const subscription = observable.subscribe(setValue);
    return () => subscription.unsubscribe();
  }, [observable]);
  return value.language;
}
