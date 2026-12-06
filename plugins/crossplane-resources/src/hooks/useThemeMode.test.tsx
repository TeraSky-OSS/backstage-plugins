import { renderHook } from '@testing-library/react';
import { act, ReactNode } from 'react';
import { coreApis } from '@backstage/frontend-plugin-api';
import { TestApiProvider } from '@backstage/frontend-test-utils';
import { useThemeMode } from './useThemeMode';

type Listener = (id: string | undefined) => void;

function makeAppThemeApi(initial: string | undefined) {
  let active = initial;
  const listeners = new Set<Listener>();
  return {
    getInstalledThemes: () => [
      { id: 'light', title: 'Light', variant: 'light' as const, Provider: () => null },
      { id: 'dark', title: 'Dark', variant: 'dark' as const, Provider: () => null },
    ],
    getActiveThemeId: () => active,
    setActiveThemeId: (id?: string) => {
      active = id;
      listeners.forEach(l => l(id));
    },
    activeThemeId$: () => ({
      subscribe: (l: Listener) => {
        listeners.add(l);
        return { unsubscribe: () => listeners.delete(l), closed: false };
      },
      [Symbol.observable]() {
        return this;
      },
    }),
  };
}

function wrapperFor(api: ReturnType<typeof makeAppThemeApi>) {
  return ({ children }: { children: ReactNode }) => (
    <TestApiProvider apis={[[coreApis.appTheme, api as any]]}>{children}</TestApiProvider>
  );
}

describe('useThemeMode', () => {
  it('returns the variant of the selected theme', () => {
    const api = makeAppThemeApi('dark');
    const { result } = renderHook(() => useThemeMode(), { wrapper: wrapperFor(api) });
    expect(result.current).toBe('dark');
  });

  it('follows theme changes', async () => {
    const api = makeAppThemeApi('light');
    const { result } = renderHook(() => useThemeMode(), { wrapper: wrapperFor(api) });
    expect(result.current).toBe('light');
    await act(async () => api.setActiveThemeId('dark'));
    expect(result.current).toBe('dark');
  });

  it('falls back to the system preference when no theme is selected', () => {
    const matchMedia = jest.fn().mockReturnValue({ matches: true });
    Object.defineProperty(window, 'matchMedia', { value: matchMedia, configurable: true });
    const api = makeAppThemeApi(undefined);
    const { result } = renderHook(() => useThemeMode(), { wrapper: wrapperFor(api) });
    expect(result.current).toBe('dark');
  });
});
