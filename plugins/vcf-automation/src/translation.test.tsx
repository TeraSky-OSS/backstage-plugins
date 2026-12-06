import { render, screen } from '@testing-library/react';
import { TestApiProvider, mockApis } from '@backstage/frontend-test-utils';
import { TranslationApi } from '@backstage/frontend-plugin-api';
import * as entryPoint from './index';
import { vcfAutomationTranslationRef } from './translation';
import { vcfAutomationApiRef } from './api/VcfAutomationClient';
import { VCFAutomationGenericResourceOverview } from './components/VCFAutomationGenericResourceOverview';

jest.mock('@backstage/plugin-catalog-react', () => ({
  useEntity: () => ({
    entity: {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: { name: 'my-resource' },
      spec: {},
    },
  }),
}));

jest.mock('@backstage/core-components', () => ({
  InfoCard: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <h2>{title}</h2>
      {children}
    </div>
  ),
  Progress: () => <div role="progressbar" />,
  ResponseErrorPanel: ({ error }: { error: Error }) => <div>{error.message}</div>,
  StructuredMetadataTable: () => null,
}));

function translationApiWithOverrides(overrides: Record<string, string>) {
  const base = mockApis.translation();
  return mockApis.translation.mock({
    getTranslation: (ref => {
      const snapshot = base.getTranslation(ref);
      return {
        ready: true,
        t: ((key: string, options?: any) =>
          overrides[key] ?? snapshot.t(key as any, options)) as any,
      };
    }) as TranslationApi['getTranslation'],
    translation$: (ref => base.translation$(ref)) as TranslationApi['translation$'],
  });
}

describe('vcfAutomationTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.vcfAutomationTranslationRef).toBe(
      vcfAutomationTranslationRef,
    );
    expect(vcfAutomationTranslationRef.id).toBe('vcf-automation');
  });

  it('renders the default English messages', async () => {
    render(
      <TestApiProvider
        apis={[
          [vcfAutomationApiRef, {}],
          mockApis.translation(),
          mockApis.error(),
        ]}
      >
        <VCFAutomationGenericResourceOverview />
      </TestApiProvider>,
    );
    expect(
      await screen.findByText('No Resource Information'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('This entity is not associated with a VCF resource.'),
    ).toBeInTheDocument();
  });

  it('lets a custom translation override a message', async () => {
    render(
      <TestApiProvider
        apis={[
          [vcfAutomationApiRef, {}],
          translationApiWithOverrides({
            'common.noResourceInformation': 'Keine Ressourceninformationen',
          }),
          mockApis.error(),
        ]}
      >
        <VCFAutomationGenericResourceOverview />
      </TestApiProvider>,
    );
    expect(
      await screen.findByText('Keine Ressourceninformationen'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('No Resource Information'),
    ).not.toBeInTheDocument();
  });
});
