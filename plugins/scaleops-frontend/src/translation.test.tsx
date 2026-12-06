import { screen } from '@testing-library/react';
import { TranslationRef, coreApis } from '@backstage/frontend-plugin-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import { ScaleopsCard } from './components/ScaleopsCard';
import * as entryPoint from './index';

jest.mock('@backstage/plugin-catalog-react', () => ({
  ...jest.requireActual('@backstage/plugin-catalog-react'),
  useEntity: () => ({
    entity: {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name: 'test', annotations: {} },
    },
  }),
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

describe('scaleopsTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.scaleopsTranslationRef).toBeDefined();
    expect(entryPoint.scaleopsTranslationRef.id).toBe('scaleops');
  });

  it('renders the default English messages', async () => {
    await renderInTestApp(<ScaleopsCard />);
    expect(await screen.findByText('Scaleops Workloads')).toBeInTheDocument();
    expect(screen.getByText('Cluster Name')).toBeInTheDocument();
  });

  it('lets a custom translation override a message', async () => {
    await renderInTestApp(<ScaleopsCard />, {
      apis: [
        [
          coreApis.translation,
          translationApiWithOverrides({
            'workloadsTable.title': 'ScaleOps-Workloads',
            'workloadsTable.clusterName': 'Clustername',
          }),
        ],
      ],
    });
    expect(await screen.findByText('ScaleOps-Workloads')).toBeInTheDocument();
    expect(screen.getByText('Clustername')).toBeInTheDocument();
  });
});
