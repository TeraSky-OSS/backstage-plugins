import { useEffect } from 'react';
import { act, render } from '@testing-library/react';
import { makeStyles } from '@material-ui/core/styles';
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

describe('switching language', () => {
  afterEach(() => window.localStorage.clear());

  const useStyles = makeStyles({ box: { marginLeft: 8 } });
  const mounts = jest.fn();
  const Box = () => {
    const classes = useStyles();
    useEffect(() => mounts(), []);
    return <div className={classes.box}>content</div>;
  };
  const styleFor = (className: string) =>
    Array.from(document.querySelectorAll('style'))
      .map(style => style.textContent ?? '')
      .find(css => css.includes(`.${className}`)) ?? '';

  it('mirrors Material UI styles without remounting the app', () => {
    const api = ConfigAppLanguageApi.create({});
    const { container } = render(
      <TestApiProvider apis={[[appLanguageApiRef, api]]}>
        <DirectionalThemeProvider theme={theme}>
          <Box />
        </DirectionalThemeProvider>
      </TestApiProvider>,
    );
    const className = () => container.querySelector('div')!.className;
    expect(styleFor(className())).toContain('margin-left: 8px');

    act(() => api.setLanguage('he'));
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(styleFor(className())).toContain('margin-right: 8px');

    act(() => api.setLanguage('en'));
    expect(styleFor(className())).toContain('margin-left: 8px');
    expect(mounts).toHaveBeenCalledTimes(1);
  });
});
