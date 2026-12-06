import { useState, useEffect, useCallback } from 'react';
import { useEntity, useRelatedEntities, EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  useApi,
  coreApis,
  useTranslationRef,
} from '@backstage/frontend-plugin-api';
import { Entity } from '@backstage/catalog-model';
import {
  InfoCard,
  StatusOK,
  StatusError,
  StatusWarning,
  StatusPending,
  Progress,
} from '@backstage/core-components';
import { Alert, Badge, Box, Button, Flex, Grid, Text, Tooltip, TooltipTrigger } from '@backstage/ui';
import { RiStackLine, RiRamLine, RiSpeedLine, RiDownloadCloud2Line } from '@remixicon/react';
import { saveAs } from 'file-saver';
import { spectroCloudApiRef } from '../api';
import {
  useCanDownloadKubeconfig,
} from './PermissionGuards';
import styles from './SpectroCloudVirtualClusterCard.module.css';
import { spectroCloudTranslationRef } from '../translation';

const getStatusComponent = (state: string) => {
  switch (state?.toLowerCase()) {
    case 'running':
    case 'healthy':
      return <StatusOK />;
    case 'error':
    case 'failed':
      return <StatusError />;
    case 'warning':
    case 'degraded':
      return <StatusWarning />;
    case 'pending':
    case 'provisioning':
      return <StatusPending />;
    default:
      return <StatusWarning />;
  }
};

export const SpectroCloudVirtualClusterCard = () => {
  const { t } = useTranslationRef(spectroCloudTranslationRef);
  const { entity } = useEntity();
  const configApi = useApi(coreApis.config);
  const spectroCloudApi = useApi(spectroCloudApiRef);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [downloading, setDownloading] = useState(false);
  const [clusterDetails, setClusterDetails] = useState<any>(null);

  const { allowed: canDownload } = useCanDownloadKubeconfig();

  const annotationPrefix = configApi.getOptionalConfig('spectrocloud')?.getOptionalString('annotationPrefix') ?? 'terasky.backstage.io';

  const annotations = entity.metadata.annotations || {};
  const clusterId = annotations[`${annotationPrefix}/cluster-id`];
  const scope = annotations[`${annotationPrefix}/scope`] || 'tenant';
  const projectId = annotations[`${annotationPrefix}/project-id`];
  const projectName = annotations[`${annotationPrefix}/project-name`];
  const state = annotations[`${annotationPrefix}/state`] || t('virtualClusterCard.unknown');
  const instanceName = annotations[`${annotationPrefix}/instance`];
  const hostClusterId = annotations[`${annotationPrefix}/host-cluster-id`];
  const clusterGroupId = annotations[`${annotationPrefix}/cluster-group-id`];

  // Get related entities (host cluster, cluster group, profiles) - MUST be before any conditional returns
  const { entities: dependsOnEntities } = useRelatedEntities(entity, {
    type: 'dependsOn',
    kind: 'resource',
  });

  // Find the system entity for the project - MUST be before any conditional returns
  const { entities: systemEntities } = useRelatedEntities(entity, {
    type: 'partOf',
    kind: 'system',
  });

  const hostCluster = dependsOnEntities?.find((e: Entity) =>
    e.metadata.annotations?.[`${annotationPrefix}/cluster-id`] === hostClusterId
  );

  const clusterGroup = dependsOnEntities?.find((e: Entity) =>
    e.spec?.type === 'spectrocloud-cluster-group' &&
    e.metadata.annotations?.[`${annotationPrefix}/cluster-group-id`] === clusterGroupId
  );

  const profiles = dependsOnEntities?.filter((e: Entity) =>
    e.spec?.type === 'spectrocloud-cluster-profile'
  ) || [];

  const projectSystem = systemEntities?.[0];

  // Fetch cluster details for metrics
  useEffect(() => {
    const fetchClusterDetails = async () => {
      if (!clusterId) return;

      setLoading(true);
      setError(undefined);

      try {
        const details = await spectroCloudApi.getVirtualClusterDetails(
          clusterId,
          projectId,
          instanceName
        );
        setClusterDetails(details);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('virtualClusterCard.errors.loadFailed'));
      } finally {
        setLoading(false);
      }
    };

    fetchClusterDetails();
  }, [clusterId, projectId, instanceName, spectroCloudApi, t]);

  const handleDownloadKubeconfig = useCallback(async () => {
    if (!clusterId) return;

    setDownloading(true);
    try {
      const kubeconfig = await spectroCloudApi.getVirtualClusterKubeconfig(
        clusterId,
        projectId,
        instanceName,
        true
      );

      const blob = new Blob([kubeconfig], { type: 'application/x-yaml' });
      saveAs(blob, `${entity.metadata.name}-kubeconfig.yaml`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('virtualClusterCard.errors.downloadFailed'));
    } finally {
      setDownloading(false);
    }
  }, [clusterId, projectId, instanceName, spectroCloudApi, entity.metadata.name, t]);

  // Extract metrics
  const cpuMetrics = clusterDetails?.status?.metrics?.cpu;
  const memoryMetrics = clusterDetails?.status?.metrics?.memory;

  const formatCpu = (value: number | undefined) => value
    ? t('virtualClusterCard.metrics.cpuCores', { value: (value / 1000).toFixed(2) })
    : t('virtualClusterCard.notAvailable');
  const formatMemory = (value: number | undefined) => value
    ? t('virtualClusterCard.metrics.memoryGib', { value: (value / (1024 * 1024)).toFixed(2) })
    : t('virtualClusterCard.notAvailable');

  // Calculate usage as percentage of LIMIT (not total)
  const cpuUsagePercent = cpuMetrics?.limit && cpuMetrics?.usage
    ? (cpuMetrics.usage / cpuMetrics.limit) * 100
    : 0;
  const memoryUsagePercent = memoryMetrics?.limit && memoryMetrics?.usage
    ? (memoryMetrics.usage / memoryMetrics.limit) * 100
    : 0;

  if (loading) {
    return (
      <InfoCard title={t('virtualClusterCard.title')}>
        <Progress />
      </InfoCard>
    );
  }

  return (
    <InfoCard title={t('virtualClusterCard.title')}>
      {error && (
        <Box mb="4">
          <Alert status="danger" description={error} />
        </Box>
      )}

      <Grid.Root columns="12" gap="4">
        {/* Basic Info Column */}
        <Grid.Item colSpan={{ xs: '12', md: '6' }}>
          <Box mb="2">
            <Text variant="body-small" weight="bold" color="secondary" style={{ display: 'block' }}>
              {t('virtualClusterCard.fields.status')}
            </Text>
            <Flex align="center" gap="2">
              {getStatusComponent(state)}
              <Text variant="body-small">{state}</Text>
            </Flex>
          </Box>

          <Box mb="2">
            <Text variant="body-small" weight="bold" color="secondary" style={{ display: 'block' }}>
              {t('virtualClusterCard.fields.type')}
            </Text>
            <Flex gap="2">
              <Badge className={styles.accentBadge}>{t('virtualClusterCard.badges.virtualCluster')}</Badge>
              <Badge>{t('virtualClusterCard.badges.nested')}</Badge>
            </Flex>
          </Box>

          <Box mb="2">
            <Text variant="body-small" weight="bold" color="secondary" style={{ display: 'block' }}>
              {t('virtualClusterCard.fields.scope')}
            </Text>
            <Badge className={scope === 'tenant' ? undefined : styles.accentBadge}>{scope}</Badge>
          </Box>

          {scope === 'project' && projectSystem && (
            <Box mb="2">
              <Text variant="body-small" weight="bold" color="secondary" style={{ display: 'block' }}>
                {t('virtualClusterCard.fields.project')}
              </Text>
              <EntityRefLink
                entityRef={projectSystem}
                title={projectName || projectSystem.metadata.title || projectSystem.metadata.name}
                className={styles.entityLink}
              />
            </Box>
          )}

          <hr className={styles.divider} />

          <Box mb="2">
            <Text variant="body-small" weight="bold" color="secondary" style={{ display: 'block' }}>
              {t('virtualClusterCard.fields.hostCluster')}
            </Text>
            {hostCluster ? (
              <EntityRefLink
                entityRef={hostCluster}
                title={hostCluster.metadata.title || hostCluster.metadata.name}
                className={styles.entityLink}
              />
            ) : (
              <Text variant="body-small" color="secondary">
                {t('virtualClusterCard.notFoundInCatalog')}
              </Text>
            )}
          </Box>

          <Box mb="2">
            <Text variant="body-small" weight="bold" color="secondary" style={{ display: 'block' }}>
              {t('virtualClusterCard.fields.clusterGroup')}
            </Text>
            {clusterGroup ? (
              <EntityRefLink
                entityRef={clusterGroup}
                title={clusterGroup.metadata.title || clusterGroup.metadata.name}
                className={styles.entityLink}
              />
            ) : (
              <Text variant="body-small" color="secondary">
                {t('virtualClusterCard.notFoundInCatalog')}
              </Text>
            )}
          </Box>

          {canDownload && (
            <Box mt="4">
              <Button
                variant="primary"
                iconStart={<RiDownloadCloud2Line />}
                onPress={handleDownloadKubeconfig}
                isDisabled={downloading}
                isPending={downloading}
                style={{ width: '100%' }}
              >
                {downloading ? t('virtualClusterCard.kubeconfig.downloading') : t('virtualClusterCard.kubeconfig.download')}
              </Button>
            </Box>
          )}
        </Grid.Item>

        {/* Metrics and Profiles Column */}
        <Grid.Item colSpan={{ xs: '12', md: '6' }}>
          {/* Resource Metrics */}
          <Box mb="4">
            <Text variant="title-small" weight="bold" style={{ display: 'block', marginBottom: 'var(--bui-space-2)' }}>
              {t('virtualClusterCard.metrics.title')}
            </Text>

            {/* CPU Metrics */}
            <Box mb="4">
              <Flex align="center" gap="2" mb="1">
                <RiSpeedLine size={16} />
                <Text variant="body-small" weight="bold" color="secondary">
                  {t('virtualClusterCard.metrics.cpu')}
                </Text>
              </Flex>
              <Grid.Root columns="12" gap="2">
                <Grid.Item colSpan="4">
                  <Text variant="body-x-small" color="secondary" style={{ display: 'block' }}>
                    {t('virtualClusterCard.metrics.request')}
                  </Text>
                  <Text variant="body-small">{formatCpu(cpuMetrics?.request)}</Text>
                </Grid.Item>
                <Grid.Item colSpan="4">
                  <Text variant="body-x-small" color="secondary" style={{ display: 'block' }}>
                    {t('virtualClusterCard.metrics.limit')}
                  </Text>
                  <Text variant="body-small">{formatCpu(cpuMetrics?.limit)}</Text>
                </Grid.Item>
                <Grid.Item colSpan="4">
                  <Text variant="body-x-small" color="secondary" style={{ display: 'block' }}>
                    {t('virtualClusterCard.metrics.usage')}
                  </Text>
                  <Text variant="body-small">{formatCpu(cpuMetrics?.usage)}</Text>
                </Grid.Item>
              </Grid.Root>
              {cpuUsagePercent > 0 && (
                <TooltipTrigger>
                  <Progress
                    variant="determinate"
                    value={Math.min(cpuUsagePercent, 100)}
                    className={styles.progressBar}
                    color={cpuUsagePercent > 80 ? 'secondary' : 'primary'}
                  />
                  <Tooltip>
                    {cpuUsagePercent > 100
                      ? t('virtualClusterCard.metrics.exceedingLimit', { percent: (cpuUsagePercent - 100).toFixed(1) })
                      : t('virtualClusterCard.metrics.percentOfLimit', { percent: cpuUsagePercent.toFixed(1) })}
                  </Tooltip>
                </TooltipTrigger>
              )}
              {cpuUsagePercent > 100 && (
                <Text variant="body-x-small" color="danger" style={{ display: 'block', marginTop: 'var(--bui-space-1)' }}>
                  ⚠️ {t('virtualClusterCard.metrics.exceedingLimit', { percent: (cpuUsagePercent - 100).toFixed(1) })}
                </Text>
              )}
            </Box>

            {/* Memory Metrics */}
            <Box>
              <Flex align="center" gap="2" mb="1">
                <RiRamLine size={16} />
                <Text variant="body-small" weight="bold" color="secondary">
                  {t('virtualClusterCard.metrics.memory')}
                </Text>
              </Flex>
              <Grid.Root columns="12" gap="2">
                <Grid.Item colSpan="4">
                  <Text variant="body-x-small" color="secondary" style={{ display: 'block' }}>
                    {t('virtualClusterCard.metrics.request')}
                  </Text>
                  <Text variant="body-small">{formatMemory(memoryMetrics?.request)}</Text>
                </Grid.Item>
                <Grid.Item colSpan="4">
                  <Text variant="body-x-small" color="secondary" style={{ display: 'block' }}>
                    {t('virtualClusterCard.metrics.limit')}
                  </Text>
                  <Text variant="body-small">{formatMemory(memoryMetrics?.limit)}</Text>
                </Grid.Item>
                <Grid.Item colSpan="4">
                  <Text variant="body-x-small" color="secondary" style={{ display: 'block' }}>
                    {t('virtualClusterCard.metrics.usage')}
                  </Text>
                  <Text variant="body-small">{formatMemory(memoryMetrics?.usage)}</Text>
                </Grid.Item>
              </Grid.Root>
              {memoryUsagePercent > 0 && (
                <TooltipTrigger>
                  <Progress
                    variant="determinate"
                    value={Math.min(memoryUsagePercent, 100)}
                    className={styles.progressBar}
                    color={memoryUsagePercent > 80 ? 'secondary' : 'primary'}
                  />
                  <Tooltip>
                    {memoryUsagePercent > 100
                      ? t('virtualClusterCard.metrics.exceedingLimit', { percent: (memoryUsagePercent - 100).toFixed(1) })
                      : t('virtualClusterCard.metrics.percentOfLimit', { percent: memoryUsagePercent.toFixed(1) })}
                  </Tooltip>
                </TooltipTrigger>
              )}
              {memoryUsagePercent > 100 && (
                <Text variant="body-x-small" color="danger" style={{ display: 'block', marginTop: 'var(--bui-space-1)' }}>
                  ⚠️ {t('virtualClusterCard.metrics.exceedingLimit', { percent: (memoryUsagePercent - 100).toFixed(1) })}
                </Text>
              )}
            </Box>
          </Box>

          <hr className={styles.divider} />

          {/* Cluster Profiles */}
          {profiles.length > 0 && (
            <Box mt="2">
              <Flex align="center" gap="2" mb="1">
                <RiStackLine size={16} />
                <Text variant="body-small" weight="bold" color="secondary">
                  {t('virtualClusterCard.clusterProfiles', { count: profiles.length })}
                </Text>
              </Flex>
              <Flex direction="column" gap="1">
                {profiles.map((profile: Entity) => (
                  <Flex key={profile.metadata.uid} align="center" gap="2">
                    <RiStackLine size={16} style={{ color: 'var(--bui-accent-fg)' }} />
                    <EntityRefLink
                      entityRef={profile}
                      title={profile.metadata.title || profile.metadata.name}
                      className={styles.entityLink}
                    />
                  </Flex>
                ))}
              </Flex>
            </Box>
          )}
        </Grid.Item>
      </Grid.Root>
    </InfoCard>
  );
};
