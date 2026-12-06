import {
  ApiBlueprint,
  coreApis,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint, EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { isCrossplaneAvailable } from './components/isCrossplaneAvailable';
import { isCrossplaneProviderEntity } from './components/isCrossplaneProviderEntity';
import { CrossplaneApiClient, crossplaneApiRef } from './api/CrossplaneApi';
import { crossplaneResourcesTranslationRef } from './translation';
/** @public */
export const crossplaneResourcesPlugin = createFrontendPlugin({
  pluginId: 'crossplane-resources',
  extensions: [
    // Main tabs
    EntityCardBlueprint.make({
      name: 'crossplane.overview',
      params: {
        filter: isCrossplaneAvailable,
        loader: () => import('./components/CrossplaneOverviewCardSelector').then(m => <m.default />),
      },
      disabled: false,
    }),
    EntityContentBlueprint.make({
      name: 'crossplane.table',
      params: {
        filter: isCrossplaneAvailable,
        path: '/crossplane-resources-table',
        title: crossplaneResourcesTranslationRef('entityContent.resourcesTable'),
        loader: () => import('./components/CrossplaneResourcesTableSelector').then(m => <m.default />),
      },
      disabled: false,
    }),
    EntityContentBlueprint.make({
      name: 'crossplane.graph',
      params: {
        filter: isCrossplaneAvailable,
        path: '/crossplane-resources-graph',
        title: crossplaneResourcesTranslationRef('entityContent.resourcesGraph'),
        loader: () => import('./components/CrossplaneResourceGraphSelector').then(m => <m.default />),
      },
      disabled: false,
    }),
    EntityCardBlueprint.make({
      name: 'crossplane.mrd-overview',
      params: {
        filter: isCrossplaneProviderEntity,
        loader: () => import('./components/CrossplaneMrdCard').then(m => <m.default />),
      },
      disabled: false,
    }),
    EntityContentBlueprint.make({
      name: 'crossplane.mrd',
      params: {
        filter: isCrossplaneProviderEntity,
        path: '/crossplane-mrd',
        title: crossplaneResourcesTranslationRef('entityContent.managedResourceDefinitions'),
        loader: () => import('./components/CrossplaneMrdContent').then(m => <m.default />),
      },
      disabled: false,
    }),
    ApiBlueprint.make({
      name: 'crossplaneApi',
      params: defineParams => defineParams({
        api: crossplaneApiRef,
        deps: {
          discoveryApi: coreApis.discovery,
          fetchApi: coreApis.fetch,
        },
        factory: ({ discoveryApi, fetchApi }) => new CrossplaneApiClient(discoveryApi, fetchApi),
      }),
    }),
  ],
});

export default crossplaneResourcesPlugin;