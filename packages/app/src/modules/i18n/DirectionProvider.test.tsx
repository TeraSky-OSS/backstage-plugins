import { render } from '@testing-library/react';
import { TestApiProvider } from '@backstage/frontend-test-utils';
import { appLanguageApiRef } from '@backstage/frontend-plugin-api';
import { createUnifiedTheme, palettes } from '@backstage/theme';
import { DirectionalThemeProvider, rtlTheme } from './DirectionProvider';
import { ConfigAppLanguageApi } from './appLanguageApi';

const theme = createUnifiedTheme({ palette: palettes.light });

describe('rtlTheme', () => {
  it('sets the rtl direction for Material UI v4 and v5', () => {
    const rtl = rtlTheme(theme);
    expect((rtl.getTheme('v4') as any).direction).toBe('rtl');
    expect((rtl.getTheme('v5') as any).direction).toBe('rtl');
    expect(rtlTheme(theme)).toBe(rtl);
  });

  it('moves the sidebar page padding to the right', () => {
    const v4 = rtlTheme(theme).getTheme('v4') as any;
    const smUp = v4.breakpoints.up('sm');
    const root = v4.overrides.BackstageSidebarPage.root[smUp];
    const sidebarConfig = { drawerWidthOpen: 224, drawerWidthClosed: 72 };
    expect(root.paddingLeft()).toBe(0);
    expect(root.paddingRight({ isPinned: true, sidebarConfig })).toBe(224);
    expect(root.paddingRight({ isPinned: false, sidebarConfig })).toBe(72);
  });
});

describe('DirectionalThemeProvider', () => {
  afterEach(() => window.localStorage.clear());

  it.each([
    ['en', 'ltr'],
    ['he', 'rtl'],
  ])('sets <html dir> for %s', (language, dir) => {
    window.localStorage.setItem('language', language);
    render(
      <TestApiProvider
        apis={[[appLanguageApiRef, ConfigAppLanguageApi.create({})]]}
      >
        <DirectionalThemeProvider theme={theme}>
          content
        </DirectionalThemeProvider>
      </TestApiProvider>,
    );
    expect(document.documentElement.getAttribute('dir')).toBe(dir);
    expect(document.documentElement.getAttribute('lang')).toBe(language);
  });
});
