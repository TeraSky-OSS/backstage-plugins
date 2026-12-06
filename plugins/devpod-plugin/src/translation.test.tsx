import { screen } from '@testing-library/react';
import { TranslationRef, coreApis } from '@backstage/frontend-plugin-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import { DevpodComponent } from './components/DevpodComponent';
import { useDevpod } from './hooks/useDevpod';
import * as entryPoint from './index';

jest.mock('./hooks/useDevpod');

const mockUseDevpod = useDevpod as jest.MockedFunction<typeof useDevpod>;

// Wraps the default mock translation API, replacing the given messages.
const translationApiWithOverrides = (overrides: Record<string, string>) => {
  const base = mockApis.translation();
  return mockApis.translation.mock({
    getTranslation: (ref: TranslationRef<string, any>) => {
      const snapshot = base.getTranslation(ref);
      return {
        ready: true,
        t: ((key: string, options?: any) =>
          overrides[key] ?? snapshot.t(key, options)) as any,
      };
    },
    translation$: (ref: TranslationRef<string, any>) => base.translation$(ref),
  });
};

describe('devpodTranslationRef', () => {
  beforeEach(() => {
    mockUseDevpod.mockReturnValue({
      gitUrl: undefined,
      hasGitUrl: false,
      devpodUrl: '',
      selectedIde: 'vscode' as any,
      setSelectedIde: jest.fn(),
      componentName: 'test-component',
    });
  });

  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.devpodTranslationRef).toBeDefined();
    expect(entryPoint.devpodTranslationRef.id).toBe('devpod');
  });

  it('renders the default English messages', async () => {
    await renderInTestApp(<DevpodComponent />);
    expect(screen.getByText('Remote Development')).toBeInTheDocument();
  });

  it('lets a custom translation override a message', async () => {
    await renderInTestApp(<DevpodComponent />, {
      apis: [
        [
          coreApis.translation,
          translationApiWithOverrides({
            'devpodCard.noGitUrl': 'Keine Git-Quell-URL gefunden',
          }),
        ],
      ],
    });
    expect(
      screen.getByText('Keine Git-Quell-URL gefunden'),
    ).toBeInTheDocument();
  });
});
