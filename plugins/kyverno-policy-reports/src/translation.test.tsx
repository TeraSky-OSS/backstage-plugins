import { screen } from '@testing-library/react';
import { TranslationRef, coreApis } from '@backstage/frontend-plugin-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import KyvernoOverviewCard from './components/KyvernoOverviewCard';
import { kyvernoApiRef } from './api/KyvernoApi';
import * as entryPoint from './index';

jest.mock('@backstage/plugin-catalog-react', () => ({
  ...jest.requireActual('@backstage/plugin-catalog-react'),
  useEntity: () => ({
    entity: {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name: 'test', namespace: 'default' },
    },
  }),
}));

jest.mock('@backstage/plugin-permission-react', () => ({
  ...jest.requireActual('@backstage/plugin-permission-react'),
  usePermission: () => ({ loading: false, allowed: false }),
}));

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

// Permissions are enabled and usePermission is mocked to deny, so the card
// renders its "no permission" message without calling the Kyverno API.
const apis = [[kyvernoApiRef, {}]] as const;
const config = { kyverno: { enablePermissions: true } };

describe('kyvernoPolicyReportsTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.kyvernoPolicyReportsTranslationRef).toBeDefined();
    expect(entryPoint.kyvernoPolicyReportsTranslationRef.id).toBe(
      'kyverno-policy-reports',
    );
  });

  it('renders the default English messages', async () => {
    await renderInTestApp(<KyvernoOverviewCard />, { apis, config });
    expect(
      await screen.findByText('Kyverno Policy Overview'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "You don't have permissions to view Kyverno Policy Reports",
      ),
    ).toBeInTheDocument();
  });

  it('lets a custom translation override a message', async () => {
    await renderInTestApp(<KyvernoOverviewCard />, {
      config,
      apis: [
        ...apis,
        [
          coreApis.translation,
          translationApiWithOverrides({
            'overviewCard.title': 'Kyverno-Richtlinienübersicht',
          }),
        ],
      ],
    });
    expect(
      await screen.findByText('Kyverno-Richtlinienübersicht'),
    ).toBeInTheDocument();
  });
});
