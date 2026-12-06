import { render, screen } from '@testing-library/react';
import { TestApiProvider, mockApis } from '@backstage/frontend-test-utils';
import { coreApis, TranslationApi } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import CrossplaneV1OverviewCard from './components/CrossplaneV1OverviewCard';
import { crossplaneApiRef } from './api/CrossplaneApi';
import { crossplaneResourcesTranslationRef } from './translation';

jest.mock('@backstage/plugin-catalog-react', () => ({
  useEntity: jest.fn(),
}));

jest.mock('@backstage/plugin-permission-react', () => ({
  usePermission: jest.fn(),
}));

// A translation API that returns the default (English) messages, except for
// the keys given in `overrides`, the way an app-provided translation would.
const translationApiWithOverrides = (
  overrides: Record<string, string>,
): TranslationApi => {
  const base = mockApis.translation();
  return {
    getTranslation: ref => {
      const snapshot = base.getTranslation(ref);
      const t = ((key: string, options?: any) =>
        overrides[key] ?? (snapshot.t as any)(key, options)) as typeof snapshot.t;
      return { ...snapshot, t };
    },
    translation$: ref => base.translation$(ref),
  };
};

describe('crossplaneResourcesTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', async () => {
    const index = await import('./index');
    expect(index.crossplaneResourcesTranslationRef).toBe(
      crossplaneResourcesTranslationRef,
    );
    expect(index.crossplaneResourcesTranslationRef.id).toBe(
      'crossplane-resources',
    );
  });

  it('lets a custom translation override a string', () => {
    (useEntity as jest.Mock).mockReturnValue({
      entity: { metadata: { name: 'test', annotations: {} } },
    });
    (usePermission as jest.Mock).mockReturnValue({ allowed: false, loading: false });

    render(
      <TestApiProvider
        apis={[
          [coreApis.config, { getOptionalBoolean: () => true, getOptionalString: () => undefined }],
          [crossplaneApiRef, {}],
          [
            coreApis.translation,
            translationApiWithOverrides({
              'overviewCard.title': 'Crossplane-Übersicht',
            }),
          ],
          mockApis.error(),
        ]}
      >
        <CrossplaneV1OverviewCard />
      </TestApiProvider>,
    );

    expect(screen.getByText('Crossplane-Übersicht')).toBeInTheDocument();
    // Strings that are not overridden keep their English default.
    expect(
      screen.getByText("You don't have permissions to view claim resources"),
    ).toBeInTheDocument();
  });
});
