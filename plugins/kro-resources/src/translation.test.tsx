import { render, screen } from '@testing-library/react';
import { TestApiProvider, mockApis } from '@backstage/frontend-test-utils';
import { coreApis, TranslationApi } from '@backstage/frontend-plugin-api';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import KroOverviewCard from './components/KroOverviewCard';
import { kroApiRef } from './api/KroApi';
import { kroResourcesTranslationRef } from './translation';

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

describe('kroResourcesTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', async () => {
    const index = await import('./index');
    expect(index.kroResourcesTranslationRef).toBe(kroResourcesTranslationRef);
    expect(index.kroResourcesTranslationRef.id).toBe('kro-resources');
  });

  it('lets a custom translation override a string', () => {
    (usePermission as jest.Mock).mockReturnValue({ allowed: false, loading: false });

    render(
      <TestApiProvider
        apis={[
          [coreApis.config, { getOptionalBoolean: () => true, getOptionalString: () => undefined }],
          [kroApiRef, {}],
          [
            coreApis.translation,
            translationApiWithOverrides({ 'overviewCard.title': 'KRO-Übersicht' }),
          ],
          mockApis.error(),
        ]}
      >
        <EntityProvider
          entity={{
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Component',
            metadata: { name: 'test', annotations: {} },
          }}
        >
          <KroOverviewCard />
        </EntityProvider>
      </TestApiProvider>,
    );

    expect(screen.getByText('KRO-Übersicht')).toBeInTheDocument();
    // Strings that are not overridden keep their English default.
    expect(
      screen.getByText("You don't have permissions to view KRO resources"),
    ).toBeInTheDocument();
  });
});
