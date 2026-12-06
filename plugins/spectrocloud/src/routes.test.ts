import {
  clusterDeploymentRouteRef,
  clusterViewerRouteRef,
  virtualClusterViewerRouteRef,
} from './routes';

describe('spectrocloud routes', () => {
  it('should define the page route refs', () => {
    expect(clusterDeploymentRouteRef).toBeDefined();
    expect(clusterViewerRouteRef).toBeDefined();
    expect(virtualClusterViewerRouteRef).toBeDefined();
  });

  it('should define distinct route refs', () => {
    expect(clusterDeploymentRouteRef).not.toBe(clusterViewerRouteRef);
    expect(clusterViewerRouteRef).not.toBe(virtualClusterViewerRouteRef);
  });
});
