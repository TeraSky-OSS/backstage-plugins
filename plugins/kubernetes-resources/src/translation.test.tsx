import { screen } from '@testing-library/react';
import {
  TranslationRef,
  coreApis,
} from '@backstage/frontend-plugin-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import { kubernetesApiRef } from '@backstage/plugin-kubernetes-react';
import KubernetesResourcesPage from './components/KubernetesResourcesPage';
import * as entryPoint from './index';

jest.mock('@backstage/plugin-catalog-react', () => ({
  ...jest.requireActual('@backstage/plugin-catalog-react'),
  useEntity: () => ({
    entity: {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name: 'test' },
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

const config = { kubernetesResources: { enablePermissions: true } };
const apis = [[kubernetesApiRef, {}]] as const;

describe('kubernetesResourcesTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.kubernetesResourcesTranslationRef).toBeDefined();
    expect(entryPoint.kubernetesResourcesTranslationRef.id).toBe(
      'kubernetes-resources',
    );
  });

  it('renders the default English messages', async () => {
    await renderInTestApp(<KubernetesResourcesPage />, { apis, config });
    expect(
      await screen.findByText(
        'You do not have permission to view Kubernetes resources.',
      ),
    ).toBeInTheDocument();
  });

  it('lets a custom translation override a message', async () => {
    await renderInTestApp(<KubernetesResourcesPage />, {
      apis: [
        ...apis,
        [
          coreApis.translation,
          translationApiWithOverrides({
            'resourceTable.noPermission': 'Keine Berechtigung',
          }),
        ],
      ],
      config,
    });
    expect(await screen.findByText('Keine Berechtigung')).toBeInTheDocument();
  });
});
