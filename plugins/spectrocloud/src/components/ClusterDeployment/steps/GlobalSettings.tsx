// React import not needed for JSX in React 17+
import {
  Accordion,
  AccordionPanel,
  AccordionTrigger,
  Box,
  Checkbox,
  Flex,
  Grid,
  NumberField,
  Text,
  TextField,
} from '@backstage/ui';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { spectroCloudTranslationRef } from '../../../translation';

interface GlobalSettingsProps {
  policies: {
    scanPolicy?: {
      configurationScanning?: {
        deployAfter?: string;
        interval?: number;
        schedule?: string;
      };
      penetrationScanning?: {
        deployAfter?: string;
        interval?: number;
        schedule?: string;
      };
      conformanceScanning?: {
        deployAfter?: string;
        interval?: number;
        schedule?: string;
      };
    };
    backupPolicy?: {
      backupConfig?: {
        backupLocationName?: string;
        backupLocationUid?: string;
        backupName?: string;
        backupPrefix?: string;
        durationInHours?: number;
        includeAllDisks?: boolean;
        includeClusterResources?: boolean;
        locationType?: string;
        namespaces?: string[];
        schedule?: {
          scheduledRunTime?: string;
        };
      };
    };
  };
  onUpdate: (policies: any) => void;
}

export const GlobalSettings = ({ policies, onUpdate }: GlobalSettingsProps) => {
  const { t } = useTranslationRef(spectroCloudTranslationRef);
  const updateScanPolicy = (
    scanType: 'configurationScanning' | 'penetrationScanning' | 'conformanceScanning',
    field: string,
    value: any,
  ) => {
    onUpdate({
      ...policies,
      scanPolicy: {
        ...policies.scanPolicy,
        [scanType]: {
          ...policies.scanPolicy?.[scanType],
          [field]: value,
        },
      },
    });
  };

  const updateBackupPolicy = (field: string, value: any) => {
    onUpdate({
      ...policies,
      backupPolicy: {
        ...policies.backupPolicy,
        backupConfig: {
          ...policies.backupPolicy?.backupConfig,
          [field]: value,
        },
      },
    });
  };

  return (
    <Box p="4">
      <Text variant="title-medium" weight="bold" as="div">
        {t('globalSettings.title')}
      </Text>
      <Box mt="1" mb="4">
        <Text variant="body-small" color="secondary">
          {t('globalSettings.description')}
        </Text>
      </Box>

      {/* Scanning Policies */}
      <Box mb="4">
        <Accordion>
          <AccordionTrigger>{t('globalSettings.scanningPolicies')}</AccordionTrigger>
          <AccordionPanel>
            <Flex direction="column" gap="6">
              {/* Configuration Scanning */}
              <Box>
                <Box mb="2">
                  <Text variant="body-medium" weight="bold" as="div">
                    {t('globalSettings.configurationScanning')}
                  </Text>
                </Box>
                <Grid.Root columns="12" gap="4">
                  <Grid.Item colSpan={{ initial: '12', md: '6' }}>
                    <NumberField
                      label={t('globalSettings.scanIntervalLabel')}
                      value={policies.scanPolicy?.configurationScanning?.interval}
                      onChange={value =>
                        updateScanPolicy('configurationScanning', 'interval', value)
                      }
                      minValue={1}
                    />
                  </Grid.Item>
                  <Grid.Item colSpan={{ initial: '12', md: '6' }}>
                    <TextField
                      label={t('globalSettings.deployAfterLabel')}
                      value={policies.scanPolicy?.configurationScanning?.deployAfter || ''}
                      onChange={value =>
                        updateScanPolicy('configurationScanning', 'deployAfter', value)
                      }
                      placeholder={t('globalSettings.deployAfterPlaceholder')}
                    />
                  </Grid.Item>
                </Grid.Root>
              </Box>

              {/* Penetration Scanning */}
              <Box>
                <Box mb="2">
                  <Text variant="body-medium" weight="bold" as="div">
                    {t('globalSettings.penetrationScanning')}
                  </Text>
                </Box>
                <Grid.Root columns="12" gap="4">
                  <Grid.Item colSpan={{ initial: '12', md: '6' }}>
                    <NumberField
                      label={t('globalSettings.scanIntervalLabel')}
                      value={policies.scanPolicy?.penetrationScanning?.interval}
                      onChange={value =>
                        updateScanPolicy('penetrationScanning', 'interval', value)
                      }
                      minValue={1}
                    />
                  </Grid.Item>
                  <Grid.Item colSpan={{ initial: '12', md: '6' }}>
                    <TextField
                      label={t('globalSettings.deployAfterLabel')}
                      value={policies.scanPolicy?.penetrationScanning?.deployAfter || ''}
                      onChange={value =>
                        updateScanPolicy('penetrationScanning', 'deployAfter', value)
                      }
                      placeholder={t('globalSettings.deployAfterPlaceholder')}
                    />
                  </Grid.Item>
                </Grid.Root>
              </Box>

              {/* Conformance Scanning */}
              <Box>
                <Box mb="2">
                  <Text variant="body-medium" weight="bold" as="div">
                    {t('globalSettings.conformanceScanning')}
                  </Text>
                </Box>
                <Grid.Root columns="12" gap="4">
                  <Grid.Item colSpan={{ initial: '12', md: '6' }}>
                    <NumberField
                      label={t('globalSettings.scanIntervalLabel')}
                      value={policies.scanPolicy?.conformanceScanning?.interval}
                      onChange={value =>
                        updateScanPolicy('conformanceScanning', 'interval', value)
                      }
                      minValue={1}
                    />
                  </Grid.Item>
                  <Grid.Item colSpan={{ initial: '12', md: '6' }}>
                    <TextField
                      label={t('globalSettings.deployAfterLabel')}
                      value={policies.scanPolicy?.conformanceScanning?.deployAfter || ''}
                      onChange={value =>
                        updateScanPolicy('conformanceScanning', 'deployAfter', value)
                      }
                      placeholder={t('globalSettings.deployAfterPlaceholder')}
                    />
                  </Grid.Item>
                </Grid.Root>
              </Box>
            </Flex>
          </AccordionPanel>
        </Accordion>
      </Box>

      {/* Backup Policy */}
      <Box mb="4">
        <Accordion>
          <AccordionTrigger>{t('globalSettings.backupPolicy')}</AccordionTrigger>
          <AccordionPanel>
            <Grid.Root columns="12" gap="4">
              <Grid.Item colSpan={{ initial: '12', md: '6' }}>
                <TextField
                  label={t('globalSettings.backupNameLabel')}
                  value={policies.backupPolicy?.backupConfig?.backupName || ''}
                  onChange={value => updateBackupPolicy('backupName', value)}
                />
              </Grid.Item>
              <Grid.Item colSpan={{ initial: '12', md: '6' }}>
                <TextField
                  label={t('globalSettings.backupPrefixLabel')}
                  value={policies.backupPolicy?.backupConfig?.backupPrefix || ''}
                  onChange={value => updateBackupPolicy('backupPrefix', value)}
                />
              </Grid.Item>
              <Grid.Item colSpan={{ initial: '12', md: '6' }}>
                <NumberField
                  label={t('globalSettings.durationLabel')}
                  value={policies.backupPolicy?.backupConfig?.durationInHours}
                  onChange={value => updateBackupPolicy('durationInHours', value)}
                  minValue={1}
                />
              </Grid.Item>
              <Grid.Item colSpan={{ initial: '12', md: '6' }}>
                <TextField
                  label={t('globalSettings.locationTypeLabel')}
                  value={policies.backupPolicy?.backupConfig?.locationType || ''}
                  onChange={value => updateBackupPolicy('locationType', value)}
                  placeholder={t('globalSettings.locationTypePlaceholder')}
                />
              </Grid.Item>
              <Grid.Item colSpan="12">
                <Checkbox
                  isSelected={policies.backupPolicy?.backupConfig?.includeAllDisks || false}
                  onChange={isSelected => updateBackupPolicy('includeAllDisks', isSelected)}
                >
                  {t('globalSettings.includeAllDisks')}
                </Checkbox>
              </Grid.Item>
              <Grid.Item colSpan="12">
                <Checkbox
                  isSelected={
                    policies.backupPolicy?.backupConfig?.includeClusterResources || false
                  }
                  onChange={isSelected =>
                    updateBackupPolicy('includeClusterResources', isSelected)
                  }
                >
                  {t('globalSettings.includeClusterResources')}
                </Checkbox>
              </Grid.Item>
            </Grid.Root>
          </AccordionPanel>
        </Accordion>
      </Box>
    </Box>
  );
};
