import { useEffect, useState } from 'react';
import type { Key } from 'react';
import { Alert, Box, Combobox, Grid, NumberField, Text, TextField } from '@backstage/ui';
import { Progress } from '@backstage/core-components';
import { useApi, useTranslationRef } from '@backstage/frontend-plugin-api';
import { spectroCloudApiRef } from '../../../api';
import { ClusterDeploymentState } from '../types';
import { spectroCloudTranslationRef } from '../../../translation';

interface ClusterGroup {
  metadata: {
    uid: string;
    name: string;
    annotations?: Record<string, string>;
  };
  spec?: {
    clustersConfig?: {
      endpointType?: 'Ingress' | 'LoadBalancer';
    };
  };
  status?: {
    limitConfig?: {
      cpuMilliCore?: number;
      memoryMiB?: number;
      storageGiB?: number;
    };
  };
}

interface VirtualClusterInfrastructureConfigurationProps {
  state: ClusterDeploymentState;
  onChange: (updates: Partial<ClusterDeploymentState>) => void;
}

export const VirtualClusterInfrastructureConfiguration = ({
  state,
  onChange,
}: VirtualClusterInfrastructureConfigurationProps) => {
  const { t } = useTranslationRef(spectroCloudTranslationRef);
  const spectroCloudApi = useApi(spectroCloudApiRef);
  const [clusterGroups, setClusterGroups] = useState<ClusterGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message?: string }>();

  useEffect(() => {
    const fetchClusterGroups = async () => {
      try {
        setLoading(true);
        const result = await spectroCloudApi.getClusterGroups(state.projectUid);
        // The API returns { items: ClusterGroup[] } structure
        const groups = result.items || result || [];
        setClusterGroups(groups);
        setError(undefined);
      } catch (err) {
        setError({ message: err instanceof Error ? err.message : undefined });
      } finally {
        setLoading(false);
      }
    };

    if (state.projectUid) {
      fetchClusterGroups();
    }
  }, [spectroCloudApi, state.projectUid]);

  if (loading) {
    return (
      <Box display="flex" style={{ justifyContent: 'center', alignItems: 'center' }} minHeight="400px">
        <Progress />
      </Box>
    );
  }

  if (error) {
    return (
      <Box p="4">
        <Alert
          status="danger"
          description={error.message ?? t('virtualClusterInfrastructure.loadError')}
        />
      </Box>
    );
  }

  const selectedGroup = clusterGroups.find(
    g => g.metadata.uid === state.cloudConfig.clusterGroupUid
  );

  // Get resource quotas from state
  const cpuCores = state.cloudConfig.cpuCores || 4;
  const memoryGiB = state.cloudConfig.memoryGiB || 8;
  const storageGiB = state.cloudConfig.storageGiB || 20;

  // Get cluster name from state
  const clusterName = state.clusterName || '';

  return (
    <Box p="4">
      <Text variant="title-medium" weight="bold" as="div">
        {t('virtualClusterInfrastructure.title')}
      </Text>
      <Box mt="1" mb="4">
        <Text variant="body-small" color="secondary">
          {t('virtualClusterInfrastructure.description')}
        </Text>
      </Box>

      {/* Virtual Cluster Name */}
      <Box mb="4">
        <TextField
          label={t('virtualClusterInfrastructure.clusterNameLabel')}
          value={clusterName}
          onChange={value => onChange({ clusterName: value })}
          isRequired
          description={t('virtualClusterInfrastructure.clusterNameDescription')}
          isInvalid={clusterName !== '' && !/^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/.test(clusterName)}
        />
      </Box>

      {/* Cluster Group Selection */}
      <Box mb="4">
        <Combobox
          options={clusterGroups.map(g => ({
            id: g.metadata.uid,
            label: g.metadata.name,
            description:
              g.metadata.annotations?.['scope.name'] ||
              g.metadata.annotations?.projectName ||
              t('virtualClusterInfrastructure.projectScope'),
          }))}
          label={t('virtualClusterInfrastructure.clusterGroupLabel')}
          isRequired
          description={t('virtualClusterInfrastructure.clusterGroupsAvailable', {
            count: clusterGroups.length,
          })}
          value={state.cloudConfig.clusterGroupUid ?? null}
          onChange={(key: Key | null) => {
            if (key !== null) {
              const newValue = clusterGroups.find(g => g.metadata.uid === key);
              if (newValue) {
                onChange({
                  cloudConfig: {
                    ...state.cloudConfig,
                    clusterGroupUid: newValue.metadata.uid,
                    clusterGroupName: newValue.metadata.name,
                    endpointType:
                      newValue.spec?.clustersConfig?.endpointType || 'LoadBalancer',
                  },
                });
              }
            }
          }}
        />
      </Box>

      {/* Quotas Section */}
      <Box mt="8">
        <Box mb="2">
          <Text variant="title-small" weight="bold" as="div">
            {t('virtualClusterInfrastructure.resourceQuotas')}
          </Text>
        </Box>
        <Grid.Root columns="12" gap="6">
          <Grid.Item colSpan={{ initial: '12', sm: '4' }}>
            <NumberField
              label={t('virtualClusterInfrastructure.cpuLabel')}
              value={cpuCores}
              onChange={value =>
                onChange({
                  cloudConfig: {
                    ...state.cloudConfig,
                    cpuCores: value || 0,
                  },
                })
              }
              isRequired
              minValue={1}
              step={1}
              description={t('virtualClusterInfrastructure.cpuDescription')}
              isInvalid={cpuCores !== undefined && cpuCores <= 0}
            />
          </Grid.Item>
          <Grid.Item colSpan={{ initial: '12', sm: '4' }}>
            <NumberField
              label={t('virtualClusterInfrastructure.memoryLabel')}
              value={memoryGiB}
              onChange={value =>
                onChange({
                  cloudConfig: {
                    ...state.cloudConfig,
                    memoryGiB: value || 0,
                  },
                })
              }
              isRequired
              minValue={1}
              step={1}
              description={t('virtualClusterInfrastructure.memoryDescription')}
              isInvalid={memoryGiB !== undefined && memoryGiB <= 0}
            />
          </Grid.Item>
          <Grid.Item colSpan={{ initial: '12', sm: '4' }}>
            <NumberField
              label={t('virtualClusterInfrastructure.storageLabel')}
              value={storageGiB}
              onChange={value =>
                onChange({
                  cloudConfig: {
                    ...state.cloudConfig,
                    storageGiB: value || 0,
                  },
                })
              }
              isRequired
              minValue={1}
              step={1}
              description={t('virtualClusterInfrastructure.storageDescription')}
              isInvalid={storageGiB !== undefined && storageGiB <= 0}
            />
          </Grid.Item>
        </Grid.Root>

        {selectedGroup?.status?.limitConfig && (
          <Box mt="4">
            <Alert
              status="info"
              description={t('virtualClusterInfrastructure.clusterGroupLimits', {
                cpu: String(
                  selectedGroup.status.limitConfig.cpuMilliCore
                    ? Math.floor(selectedGroup.status.limitConfig.cpuMilliCore / 1000)
                    : t('virtualClusterInfrastructure.notAvailable'),
                ),
                memory: String(
                  selectedGroup.status.limitConfig.memoryMiB
                    ? Math.floor(selectedGroup.status.limitConfig.memoryMiB / 1024)
                    : t('virtualClusterInfrastructure.notAvailable'),
                ),
                storage: String(
                  selectedGroup.status.limitConfig.storageGiB ||
                    t('virtualClusterInfrastructure.notAvailable'),
                ),
              })}
            />
          </Box>
        )}
      </Box>
    </Box>
  );
};
