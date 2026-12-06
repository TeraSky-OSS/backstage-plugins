import {
  createFrontendPlugin,
  ApiBlueprint,
  PageBlueprint,
  coreApis,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { Entity } from '@backstage/catalog-model';
// BUI-EXCEPTION: SiKubernetes (react-icons, Simple Icons brand-logo set) is
// not an MUI import. It is kept as a recognizable Kubernetes brand logo —
// @remixicon/react (RemixIcon) is a generic UI-icon set with no equivalent
// brand/logo icon, so swapping it would be a visual regression, not an
// improvement. See MUI_TO_BUI_MIGRATION.md's spectrocloud row.
import { SiKubernetes } from 'react-icons/si';
import { spectroCloudApiRef, SpectroCloudApiClient } from './api';
// eslint-disable-next-line @backstage/no-mixed-plugin-imports
import { spectroCloudAuthApiRef } from '@terasky/backstage-plugin-spectrocloud-auth';
import {
  clusterDeploymentRouteRef,
  clusterViewerRouteRef,
  virtualClusterViewerRouteRef,
} from './routes';
import { RiAddCircleFill } from '@remixicon/react';
import { isSpectroCloudCluster, isSpectroCloudClusterProfile } from './helpers';
import { spectroCloudTranslationRef } from './translation';

/**
 * Check if entity is a SpectroCloud cluster group
 */
const isSpectroCloudClusterGroup = (entity: Entity): boolean => {
  return entity.spec?.type === 'spectrocloud-cluster-group';
};

/**
 * Check if entity is a SpectroCloud virtual cluster
 */
const isSpectroCloudVirtualCluster = (entity: Entity): boolean => {
  return entity.spec?.type === 'spectrocloud-virtual-cluster';
};

/** @public */
export const spectroCloudApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: spectroCloudApiRef,
      deps: {
        discoveryApi: coreApis.discovery,
        fetchApi: coreApis.fetch,
        spectroCloudAuthApi: spectroCloudAuthApiRef,
      },
      factory: ({ discoveryApi, fetchApi, spectroCloudAuthApi }) =>
        new SpectroCloudApiClient({
          discoveryApi,
          fetchApi,
          spectroCloudAuthApi,
        }),
    }),
});

/** @public */
export const spectroCloudClusterCard = EntityCardBlueprint.make({
  name: 'spectrocloud.cluster-overview',
  params: {
    filter: isSpectroCloudCluster,
    loader: () =>
      import('./components/SpectroCloudClusterCard').then(m => (
        <m.SpectroCloudClusterCard />
      )),
  },
  disabled: false,
});

/** @public */
export const spectroCloudClusterProfileCard = EntityCardBlueprint.make({
  name: 'spectrocloud.cluster-profile-overview',
  params: {
    filter: isSpectroCloudClusterProfile,
    loader: () =>
      import('./components/SpectroCloudClusterProfileCard').then(m => (
        <m.SpectroCloudClusterProfileCard />
      )),
  },
  disabled: false,
});

/** @public */
export const spectroCloudClusterGroupCard = EntityCardBlueprint.make({
  name: 'spectrocloud.cluster-group-overview',
  params: {
    filter: isSpectroCloudClusterGroup,
    loader: () =>
      import('./components/SpectroCloudClusterGroupCard').then(m => (
        <m.SpectroCloudClusterGroupCard />
      )),
  },
  disabled: false,
});

/** @public */
export const spectroCloudVirtualClusterCard = EntityCardBlueprint.make({
  name: 'spectrocloud.virtual-cluster-overview',
  params: {
    filter: isSpectroCloudVirtualCluster,
    loader: () =>
      import('./components/SpectroCloudVirtualClusterCard').then(m => (
        <m.SpectroCloudVirtualClusterCard />
      )),
  },
  disabled: false,
});

/** @public */
export const spectroCloudKubernetesResourcesTab = EntityContentBlueprint.make({
  name: 'spectrocloud.kubernetes-resources',
  params: {
    filter: isSpectroCloudCluster,
    path: '/kubernetes-resources',
    title: spectroCloudTranslationRef(
      'entityContent.kubernetesResources.title',
    ),
    loader: () =>
      import('./components/KubernetesResources').then(m => (
        <m.KubernetesResourcesPage />
      )),
  },
  disabled: false,
});

/** @public */
export const spectroCloudClusterGroupSettingsTab = EntityContentBlueprint.make({
  name: 'spectrocloud.cluster-group-settings',
  params: {
    filter: isSpectroCloudClusterGroup,
    path: '/cluster-group-settings',
    title: spectroCloudTranslationRef(
      'entityContent.clusterGroupSettings.title',
    ),
    loader: () =>
      import('./components/ClusterGroupSettings').then(m => (
        <m.ClusterGroupSettingsTab />
      )),
  },
  disabled: false,
});

/** @public */
export const spectroCloudClusterDeploymentPage = PageBlueprint.make({
  name: 'spectrocloud.cluster-deployment',
  params: {
    title: spectroCloudTranslationRef('pages.clusterDeployment.title'),
    icon: <RiAddCircleFill />,
    path: '/spectrocloud/deploy',
    routeRef: clusterDeploymentRouteRef,
    loader: () =>
      import('./components/ClusterDeployment').then(m => (
        <m.ClusterDeploymentPage />
      )),
  },
  disabled: false,
});

/** @public */
export const spectroCloudClusterViewerPage = PageBlueprint.make({
  name: 'spectrocloud.cluster-viewer',
  params: {
    title: spectroCloudTranslationRef('pages.clusterViewer.title'),
    icon: <SiKubernetes />,
    path: '/spectrocloud/clusters',
    routeRef: clusterViewerRouteRef,
    loader: () =>
      import('./components/ClusterViewer').then(m => <m.ClusterViewerPage />),
  },
  disabled: false,
});

/** @public */
export const spectroCloudVirtualClusterViewerPage = PageBlueprint.make({
  name: 'spectrocloud.virtual-cluster-viewer',
  params: {
    title: spectroCloudTranslationRef('pages.virtualClusterViewer.title'),
    icon: <SiKubernetes />,
    path: '/spectrocloud/virtualclusters',
    routeRef: virtualClusterViewerRouteRef,
    loader: () =>
      import('./components/VirtualClusterViewer').then(m => (
        <m.VirtualClusterViewerPage />
      )),
  },
  disabled: false,
});

/** @public */
export const spectroCloudPlugin = createFrontendPlugin({
  pluginId: 'spectrocloud',
  extensions: [
    spectroCloudApi,
    spectroCloudClusterCard,
    spectroCloudClusterProfileCard,
    spectroCloudClusterGroupCard,
    spectroCloudVirtualClusterCard,
    spectroCloudKubernetesResourcesTab,
    spectroCloudClusterGroupSettingsTab,
    spectroCloudClusterDeploymentPage,
    spectroCloudClusterViewerPage,
    spectroCloudVirtualClusterViewerPage,
  ],
});

export default spectroCloudPlugin;
