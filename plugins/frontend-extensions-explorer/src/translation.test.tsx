import { screen } from '@testing-library/react';
import { coreApis, TranslationApi } from '@backstage/frontend-plugin-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import {
  FrontendExtensionsExplorerPage,
  frontendExtensionsExplorerTranslationRef,
} from './index';

function translationWithOverrides(
  overrides: Record<string, string>,
): TranslationApi {
  const defaults = mockApis.translation();
  return {
    getTranslation: ref => {
      const snapshot = defaults.getTranslation(ref);
      if (!snapshot.ready) return snapshot;
      const t = ((key: string, ...rest: unknown[]) =>
        overrides[key] ??
        (snapshot.t as any)(key, ...rest)) as typeof snapshot.t;
      return { ...snapshot, t };
    },
    translation$: ref => defaults.translation$(ref),
  };
}

describe('frontendExtensionsExplorerTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(frontendExtensionsExplorerTranslationRef.id).toBe(
      'frontend-extensions-explorer',
    );
  });

  it('renders the page with the default English messages', async () => {
    await renderInTestApp(<FrontendExtensionsExplorerPage />);
    expect(
      await screen.findByText(
        'Inspect all New Frontend System extensions loaded in this app',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Collapse All')).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText('Search by extension ID or plugin…'),
    ).toBeInTheDocument();
  });

  it('lets a custom translation override a message', async () => {
    await renderInTestApp(<FrontendExtensionsExplorerPage />, {
      apis: [
        [
          coreApis.translation,
          translationWithOverrides({
            'actions.collapseAll': 'Alle einklappen',
          }),
        ],
      ],
    });
    expect(await screen.findByText('Alle einklappen')).toBeInTheDocument();
    expect(screen.queryByText('Collapse All')).not.toBeInTheDocument();
  });
});
