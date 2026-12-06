// React import not needed for JSX in React 17+
import { Box, Card, Grid, Text } from '@backstage/ui';
import { RiCloudLine } from '@remixicon/react';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { CloudType } from '../types';
import styles from './CloudTypeSelection.module.css';
import { spectroCloudTranslationRef } from '../../../translation';

interface CloudTypeSelectionProps {
  selectedCloudType?: CloudType;
  onSelect: (cloudType: CloudType) => void;
}

// Supported cloud types for deployment
const CLOUD_TYPES: CloudType[] = ['vsphere', 'virtual'];

export const CloudTypeSelection = ({
  selectedCloudType,
  onSelect,
}: CloudTypeSelectionProps) => {
  const { t } = useTranslationRef(spectroCloudTranslationRef);
  return (
    <Box p="4">
      <Text variant="title-medium" weight="bold" as="div">
        {t('cloudTypeSelection.title')}
      </Text>
      <Box mt="1" mb="4">
        <Text variant="body-small" color="secondary">
          {t('cloudTypeSelection.description')}
        </Text>
      </Box>

      <Grid.Root columns="12" gap="6">
        {CLOUD_TYPES.map(cloudType => (
          <Grid.Item colSpan={{ initial: '12', sm: '6', md: '4' }} key={cloudType}>
            <Card
              onPress={() => onSelect(cloudType)}
              label={t(`cloudTypeSelection.cloudTypes.${cloudType}.label` as const)}
              className={`${styles.card} ${
                selectedCloudType === cloudType ? styles.selectedCard : ''
              }`}
            >
              <Box className={styles.cardContent}>
                <RiCloudLine size={64} className={styles.icon} />
                <Text variant="title-small" weight="bold" as="div">
                  {t(`cloudTypeSelection.cloudTypes.${cloudType}.label` as const)}
                </Text>
                <Text variant="body-small" color="secondary" as="div">
                  {t(`cloudTypeSelection.cloudTypes.${cloudType}.description` as const)}
                </Text>
              </Box>
            </Card>
          </Grid.Item>
        ))}
      </Grid.Root>
    </Box>
  );
};
