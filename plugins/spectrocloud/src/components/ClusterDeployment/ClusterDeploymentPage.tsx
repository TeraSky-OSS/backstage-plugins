import { Container, Text } from '@backstage/ui';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { ClusterDeploymentWizard } from './ClusterDeploymentWizard';
import { spectroCloudTranslationRef } from '../../translation';

// The page title ("Deploy Cluster") is rendered by the framework's page layout
// from the PageBlueprint params in plugin.tsx.
export const ClusterDeploymentPage = () => {
  const { t } = useTranslationRef(spectroCloudTranslationRef);
  return (
    <Container py="4">
      <Text
        as="p"
        color="secondary"
        style={{ marginBottom: 'var(--bui-space-4)' }}
      >
        {t('deploymentPage.subtitle')}
      </Text>
      <ClusterDeploymentWizard />
    </Container>
  );
};
