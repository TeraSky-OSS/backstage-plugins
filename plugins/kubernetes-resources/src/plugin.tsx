import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import { kubernetesResourcesTranslationRef } from './translation';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { isKubernetesResourcesAvailable } from './components/isKubernetesResourcesAvailable';

/** @public */
export const kubernetesResourcesGraphCard = EntityContentBlueprint.make({
  name: 'kubernetes-resources.graph',
  params: {
    path: '/kubernetes-resources-graph',
    title: kubernetesResourcesTranslationRef('entityContent.graphTitle'),
    group: 'Kubernetes',
    filter: isKubernetesResourcesAvailable,
    loader: () =>
      import('./components/KubernetesResourceGraph').then(m => <m.default />),
  },
  disabled: false,
});

/** @public */
export const kubernetesResourcesContent = EntityContentBlueprint.make({
  name: 'kubernetes-resources.content',
  params: {
    path: '/kubernetes-resources',
    title: kubernetesResourcesTranslationRef('entityContent.tableTitle'),
    group: 'Kubernetes',
    filter: isKubernetesResourcesAvailable,
    loader: () =>
      import('./components/KubernetesResourcesPage').then(m => <m.default />),
  },
  disabled: false,
});

/** @public */
export const kubernetesResourcesPlugin = createFrontendPlugin({
  pluginId: 'kubernetes-resources',
  extensions: [kubernetesResourcesGraphCard, kubernetesResourcesContent],
});

export default kubernetesResourcesPlugin;
