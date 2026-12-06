import {
  ApiBlueprint,
  coreApis,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { Entity } from '@backstage/catalog-model';
import { isKubernetesAvailable } from '@backstage/plugin-kubernetes';
import { KyvernoApiClient, kyvernoApiRef } from './api/KyvernoApi';
import { kyvernoPolicyReportsTranslationRef } from './translation';

const isNonCrossplaneButKyvernoAvailable = (entity: Entity) => {
  return Boolean(
    entity.spec?.type !== 'crossplane-claim' &&
      entity.spec?.type !== 'crossplane-xr' &&
      isKubernetesAvailable(entity),
  );
};

const isCrossplaneAvailable = (entity: Entity) => {
  return Boolean(
    entity.spec?.type === 'crossplane-claim' ||
      entity.spec?.type === 'crossplane-xr',
  );
};

/** @public */
export const kyvernoOverviewCard = EntityCardBlueprint.make({
  name: 'kyverno.overview',
  params: {
    filter: isNonCrossplaneButKyvernoAvailable,
    loader: () =>
      import('./components/KyvernoOverviewCard').then(m => <m.default />),
  },
  disabled: false,
});

/** @public */
export const kyvernoCrossplaneOverviewCard = EntityCardBlueprint.make({
  name: 'kyverno.crossplane-overview',
  params: {
    filter: isCrossplaneAvailable,
    loader: () =>
      import('./components/KyvernoCrossplaneOverviewCard').then(m => (
        <m.default />
      )),
  },
  disabled: false,
});

/** @public */
export const kyvernoPolicyReportsContent = EntityContentBlueprint.make({
  name: 'kyverno.reports',
  params: {
    path: '/kyverno-policy-reports',
    title: kyvernoPolicyReportsTranslationRef('entityContent.title'),
    filter: isNonCrossplaneButKyvernoAvailable,
    loader: () =>
      import('./components/KyvernoPolicyReportsTable').then(m => <m.default />),
  },
  disabled: false,
});

/** @public */
export const kyvernoCrossplanePolicyReportsContent =
  EntityContentBlueprint.make({
    name: 'kyverno.crossplane-reports',
    params: {
      path: '/kyverno-crossplane-policy-reports',
      title: kyvernoPolicyReportsTranslationRef('entityContent.title'),
      filter: isCrossplaneAvailable,
      loader: () =>
        import('./components/KyvernoCrossplanePolicyReportsTable').then(m => (
          <m.default />
        )),
    },
    disabled: false,
  });

/** @public */
export const kyvernoApi = ApiBlueprint.make({
  name: 'kyvernoApi',
  params: defineParams =>
    defineParams({
      api: kyvernoApiRef,
      deps: {
        discoveryApi: coreApis.discovery,
        fetchApi: coreApis.fetch,
      },
      factory: ({ discoveryApi, fetchApi }) =>
        new KyvernoApiClient(discoveryApi, fetchApi),
    }),
});

/** @public */
export const kyvernoPolicyReportsPlugin = createFrontendPlugin({
  pluginId: 'kyverno-policy-reports',
  extensions: [
    kyvernoOverviewCard,
    kyvernoCrossplaneOverviewCard,
    kyvernoPolicyReportsContent,
    kyvernoCrossplanePolicyReportsContent,
    kyvernoApi,
  ],
});

export default kyvernoPolicyReportsPlugin;
