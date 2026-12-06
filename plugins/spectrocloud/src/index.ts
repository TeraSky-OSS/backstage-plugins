/**
 * SpectroCloud frontend plugin
 *
 * @packageDocumentation
 */

export {
  default,
  spectroCloudPlugin,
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
} from './plugin';

export { spectroCloudApiRef } from './api';
export type { SpectroCloudApi } from './api';

export { isSpectroCloudCluster, isSpectroCloudClusterProfile } from './helpers';
