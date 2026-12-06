import {
  ApiBlueprint,
  coreApis,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint, EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { isKroAvailable } from './components/isKroAvailable';
import { KroApiClient, kroApiRef } from './api/KroApi';
import { kroResourcesTranslationRef } from './translation';

/** @public */
export const kroResourcesPlugin = createFrontendPlugin({
  pluginId: 'kro-resources',
  extensions: [
    // API
    ApiBlueprint.make({
      name: 'kroResourcesApi',
      params: defineParams => defineParams({
        api: kroApiRef,
        deps: {
          discoveryApi: coreApis.discovery,
          fetchApi: coreApis.fetch,
        },
        factory: ({ discoveryApi, fetchApi }) => new KroApiClient(discoveryApi, fetchApi),
      }),
      disabled: false,
    }),
    // Main tabs
    EntityCardBlueprint.make({
      name: 'kro.overview',
      params: {
        filter: isKroAvailable,
        loader: () => import('./components/KroOverviewCard').then(m => <m.default />),
      },
      disabled: false,
    }),
    EntityContentBlueprint.make({
      name: 'kro.table',
      params: {
        filter: isKroAvailable,
        path: '/kro-resources-table',
        title: kroResourcesTranslationRef('entityContent.resourcesTable'),
        loader: () => import('./components/KroResourceTable').then(m => <m.default />),
      },
      disabled: false,
    }),
    EntityContentBlueprint.make({
      name: 'kro.graph',
      params: {
        filter: isKroAvailable,
        path: '/kro-resources-graph',
        title: kroResourcesTranslationRef('entityContent.resourcesGraph'),
        loader: () => import('./components/KroResourceGraph').then(m => <m.default />),
      },
      disabled: false,
    }),
  ],
});

export default kroResourcesPlugin;