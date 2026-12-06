import { useEffect, useState } from 'react';
import { coreApis, useApi } from '@backstage/frontend-plugin-api';

/** The light or dark variant of the app's active theme. */
export type ThemeMode = 'light' | 'dark';

const prefersDark = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-color-scheme: dark)').matches;

/**
 * Returns whether the app's active theme is light or dark.
 *
 * Use this only where a library needs the mode as a JavaScript value (a graph
 * renderer's colors, an editor's theme name). For styling, prefer `--bui-*`
 * CSS custom properties, which switch with the theme on their own.
 *
 * When the user has not picked a theme, the app follows the operating
 * system's preference, and so does this hook.
 */
export function useThemeMode(): ThemeMode {
  const appTheme = useApi(coreApis.appTheme);

  const resolve = (themeId: string | undefined): ThemeMode => {
    const themes = appTheme.getInstalledThemes();
    const theme = themeId ? themes.find(t => t.id === themeId) : undefined;
    if (theme) return theme.variant;
    // Same fallback as Backstage's app theme provider: an installed theme of
    // the preferred variant, otherwise the first installed theme.
    const preferred: ThemeMode = prefersDark() ? 'dark' : 'light';
    const fallback = themes.find(t => t.variant === preferred) ?? themes[0];
    return fallback?.variant ?? preferred;
  };

  const [mode, setMode] = useState<ThemeMode>(() =>
    resolve(appTheme.getActiveThemeId()),
  );

  useEffect(() => {
    const subscription = appTheme
      .activeThemeId$()
      .subscribe(themeId => setMode(resolve(themeId)));
    // While no theme is picked, the app follows the OS preference as it changes.
    const media =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : undefined;
    const onSchemeChange = () => setMode(resolve(appTheme.getActiveThemeId()));
    media?.addEventListener?.('change', onSchemeChange);
    return () => {
      subscription.unsubscribe();
      media?.removeEventListener?.('change', onSchemeChange);
    };
    // resolve only reads appTheme, which is stable for the app's lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appTheme]);

  return mode;
}
