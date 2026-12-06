import { Container, Text } from '@backstage/ui';
import { ClusterDeploymentWizard } from './ClusterDeploymentWizard';

// The page title ("Deploy Cluster") is rendered by the framework's page layout
// from the PageBlueprint params in plugin.tsx.
export const ClusterDeploymentPage = () => {
  return (
    <Container py="4">
      <Text
        as="p"
        color="secondary"
        style={{ marginBottom: 'var(--bui-space-4)' }}
      >
        Deploy a new Kubernetes cluster with Spectro Cloud
      </Text>
      <ClusterDeploymentWizard />
    </Container>
  );
};
