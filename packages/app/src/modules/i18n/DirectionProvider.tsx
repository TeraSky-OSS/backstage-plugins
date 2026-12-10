import { ReactNode, useEffect, useMemo } from 'react';
import { create } from 'jss';
import rtl from 'jss-rtl';
import { jssPreset, StylesProvider } from '@material-ui/core/styles';
import createCache from '@emotion/cache';
import { CacheProvider } from '@emotion/react';
import rtlPlugin from 'stylis-plugin-rtl';
import { UnifiedTheme, UnifiedThemeProvider } from '@backstage/theme';
import { languageDirection, useAppLanguage } from './locale';

/** JSS with the RTL plugin, for Material UI v4 (core-components, sidebar). */
const rtlJss = create({ plugins: [...jssPreset().plugins, rtl()] });

/** Emotion cache that mirrors Material UI v5 styles. */
const rtlEmotionCache = createCache({
  key: 'rtl',
  prepend: true,
  stylisPlugins: [rtlPlugin],
});

/** Sets `<html dir lang>` to follow the selected app language. */
export function useDocumentDirection(): 'rtl' | 'ltr' {
  const language = useAppLanguage();
  const dir = languageDirection(language);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('dir', dir);
    root.setAttribute('lang', language);
  }, [dir, language]);
  return dir;
}

/**
 * Outer half of the RTL support: wraps the MUI theme provider so Material UI
 * v4 styles (the sidebar and other core-components) are generated mirrored.
 * Backstage UI and our CSS modules follow `dir` through logical properties.
 */
export const DirectionOuterProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const dir = useDocumentDirection();
  if (dir !== 'rtl') {
    return <>{children}</>;
  }
  return <StylesProvider jss={rtlJss}>{children}</StylesProvider>;
};

/**
 * Inner half: Material UI v5's `StyledEngineProvider` sets its own emotion
 * cache, so the RTL cache must sit inside the theme provider.
 */
export const DirectionInnerProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const language = useAppLanguage();
  const rtlActive = useMemo(
    () => languageDirection(language) === 'rtl',
    [language],
  );
  if (!rtlActive) {
    return <>{children}</>;
  }
  return <CacheProvider value={rtlEmotionCache}>{children}</CacheProvider>;
};

type SidebarPageProps = {
  isPinned: boolean;
  sidebarConfig: { drawerWidthOpen: number; drawerWidthClosed: number };
};

/**
 * core-components' `SidebarPage` reserves room for the sidebar with a
 * function-valued `paddingLeft`, which the JSS RTL plugin can't mirror. This
 * theme override moves that padding to the right side.
 */
function withRtlSidebarPage(v4: any) {
  const smUp = v4.breakpoints.up('sm');
  const existing = v4.overrides?.BackstageSidebarPage ?? {};
  return {
    ...v4,
    overrides: {
      ...v4.overrides,
      BackstageSidebarPage: {
        ...existing,
        root: {
          ...existing.root,
          [smUp]: {
            paddingLeft: () => 0,
            paddingRight: (props: SidebarPageProps) =>
              props.isPinned
                ? props.sidebarConfig.drawerWidthOpen
                : props.sidebarConfig.drawerWidthClosed,
          },
        },
      },
    },
  };
}

const rtlThemes = new WeakMap<UnifiedTheme, UnifiedTheme>();

/**
 * The theme with `direction: 'rtl'`. Material UI v4's `makeStyles` only lets
 * the JSS RTL plugin mirror a stylesheet when the theme direction is `rtl`,
 * so without this the sidebar stays on the left.
 */
export function rtlTheme(theme: UnifiedTheme): UnifiedTheme {
  let mirrored = rtlThemes.get(theme);
  if (!mirrored) {
    const v4 = theme.getTheme('v4');
    const v5 = theme.getTheme('v5');
    const byVersion: Record<string, ReturnType<UnifiedTheme['getTheme']>> = {
      v4: v4 && (withRtlSidebarPage({ ...v4, direction: 'rtl' }) as typeof v4),
      v5: v5 && ({ ...v5, direction: 'rtl' } as typeof v5),
    };
    mirrored = { getTheme: version => byVersion[version] };
    rtlThemes.set(theme, mirrored);
  }
  return mirrored;
}

/**
 * Theme provider that follows the app language: for right-to-left languages
 * it mirrors Material UI v4 (JSS RTL plugin plus an `rtl` theme) and v5
 * (emotion RTL cache). Backstage UI and our CSS modules follow `dir`.
 */
export const DirectionalThemeProvider = ({
  theme,
  children,
}: {
  theme: UnifiedTheme;
  children: ReactNode;
}) => {
  const dir = useDocumentDirection();
  const active = useMemo(
    () => (dir === 'rtl' ? rtlTheme(theme) : theme),
    [dir, theme],
  );
  const provider = (
    <UnifiedThemeProvider theme={active}>
      <DirectionInnerProvider>{children}</DirectionInnerProvider>
    </UnifiedThemeProvider>
  );
  // Remount on direction change so every stylesheet is generated again.
  return <DirectionOuterProvider key={dir}>{provider}</DirectionOuterProvider>;
};
