import { useEntity } from '@backstage/plugin-catalog-react';
import { useApi, useTranslationRef } from '@backstage/frontend-plugin-api';
import { vcfAutomationTranslationRef } from '../translation';
import { vcfAutomationApiRef } from '../api/VcfAutomationClient';
import {
  InfoCard,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { Badge, Flex, Grid, Text } from '@backstage/ui';
import useAsync from 'react-use/lib/useAsync';
import { usePermission } from '@backstage/plugin-permission-react';
import { viewProjectDetailsPermission } from '@terasky/backstage-plugin-vcf-automation-common';

export const VCFAutomationProjectOverview = () => {
  const { entity } = useEntity();
  const api = useApi(vcfAutomationApiRef);
  const { t } = useTranslationRef(vcfAutomationTranslationRef);
  const projectId = entity.metadata.name;
  const instanceName = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-instance'];

  const { allowed: hasViewPermission, loading: permissionLoading } = usePermission({
    permission: viewProjectDetailsPermission,
  });

  const { value: project, loading, error } = useAsync(async () => {
    if (!projectId || !hasViewPermission) return undefined;
    return await api.getProjectDetails(projectId, instanceName);
  }, [projectId, hasViewPermission, instanceName]);

  if (!projectId) {
    return (
      <InfoCard title={t('projectOverview.title')}>
        <Text>{t('projectOverview.noProjectId')}</Text>
      </InfoCard>
    );
  }

  if (loading || permissionLoading) {
    return (
      <InfoCard title={t('projectOverview.title')}>
        <Progress />
      </InfoCard>
    );
  }

  if (!hasViewPermission) {
    return (
      <InfoCard title={t('projectOverview.title')}>
        <Text>{t('projectOverview.noPermission')}</Text>
      </InfoCard>
    );
  }

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }

  if (!project) {
    return (
      <InfoCard title={t('projectOverview.title')}>
        <Text>{t('projectOverview.noDetails')}</Text>
      </InfoCard>
    );
  }

  return (
    <InfoCard title={t('projectOverview.title')}>
      <Grid.Root columns="12" gap="5">
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.name')}</Text>
          <Text>{project.name}</Text>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.description')}</Text>
          <Text>{project.description || t('common.noDescription')}</Text>
        </Grid.Item>
        <Grid.Item colSpan="12">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.administrators')}</Text>
          <Flex gap="1" style={{ flexWrap: 'wrap' }}>
            {project.administrators && project.administrators.length > 0 ? (
              project.administrators.map((admin: any, index: number) => (
                <Badge key={admin.email ? `${admin.email}-${admin.type}` : `admin-${index}`}>
                  {admin.email ? `${admin.email} (${admin.type || t('projectOverview.defaultAdministratorType')})` : admin.toString()}
                </Badge>
              ))
            ) : (
              <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)' }}>
                {t('projectOverview.noAdministrators')}
              </Text>
            )}
          </Flex>
        </Grid.Item>
        {project.zones && project.zones.length > 0 && (
          <Grid.Item colSpan="12">
            <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('projectOverview.resourceAllocation')}</Text>
            {project.zones.map((zone: any) => (
              <Grid.Root columns="12" gap="5" key={zone.id}>
                <Grid.Item colSpan="12">
                  <Text variant="body-small">{t('projectOverview.zoneLabel', { zone: zone.zoneId })}</Text>
                </Grid.Item>
                <Grid.Item colSpan="4">
                  <Text variant="body-small" style={{ display: 'block' }}>{t('common.instances')}</Text>
                  <Text>
                    {zone.allocatedInstancesCount} / {zone.maxNumberInstances || t('projectOverview.unlimited')}
                  </Text>
                </Grid.Item>
                <Grid.Item colSpan="4">
                  <Text variant="body-small" style={{ display: 'block' }}>{t('common.memoryMb')}</Text>
                  <Text>
                    {zone.allocatedMemoryMB} / {zone.memoryLimitMB || t('projectOverview.unlimited')}
                  </Text>
                </Grid.Item>
                <Grid.Item colSpan="4">
                  <Text variant="body-small" style={{ display: 'block' }}>{t('common.cpu')}</Text>
                  <Text>
                    {zone.allocatedCpu} / {zone.cpuLimit || t('projectOverview.unlimited')}
                  </Text>
                </Grid.Item>
                <Grid.Item colSpan="4">
                  <Text variant="body-small" style={{ display: 'block' }}>{t('common.storageGb')}</Text>
                  <Text>
                    {zone.allocatedStorageGB} / {zone.storageLimitGB || t('projectOverview.unlimited')}
                  </Text>
                </Grid.Item>
              </Grid.Root>
            ))}
          </Grid.Item>
        )}
        {project.sharedResources !== undefined && (
          <Grid.Item colSpan="6">
            <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.sharedResources')}</Text>
            <Text>{project.sharedResources ? t('common.yes') : t('common.no')}</Text>
          </Grid.Item>
        )}
        {project.placementPolicy && (
          <Grid.Item colSpan="6">
            <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('projectOverview.placementPolicy')}</Text>
            <Text>{project.placementPolicy}</Text>
          </Grid.Item>
        )}
        {project.orgId && (
          <Grid.Item colSpan="6">
            <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.organizationId')}</Text>
            <Text>{project.orgId}</Text>
          </Grid.Item>
        )}
        {project.operationTimeout !== undefined && (
          <Grid.Item colSpan="6">
            <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.operationTimeout')}</Text>
            <Text>{t('projectOverview.operationTimeoutMinutes', { timeout: String(project.operationTimeout) })}</Text>
          </Grid.Item>
        )}
      </Grid.Root>
    </InfoCard>
  );
}; 