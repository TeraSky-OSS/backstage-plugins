import { useEntity } from '@backstage/plugin-catalog-react';
import { useApi, useTranslationRef } from '@backstage/frontend-plugin-api';
import { vcfAutomationTranslationRef } from '../translation';
import { vcfAutomationApiRef } from '../api/VcfAutomationClient';
import {
  InfoCard,
  Progress,
  ResponseErrorPanel,
  StatusOK,
  StatusError,
  StatusPending,
} from '@backstage/core-components';
import { Flex, Grid, Text } from '@backstage/ui';
import useAsync from 'react-use/lib/useAsync';
import { usePermission } from '@backstage/plugin-permission-react';
import { showDeploymentResourcesDataPermission } from '@terasky/backstage-plugin-vcf-automation-common';

const statusTextColor = (state?: string): string => {
  switch (state?.toLowerCase() || 'unknown') {
    case 'success':
      return 'var(--bui-fg-positive)';
    case 'error':
      return 'var(--bui-fg-negative)';
    default:
      return 'var(--bui-fg-warning)';
  }
};

export const VCFAutomationVSphereVMOverview = () => {
  const { entity } = useEntity();
  const api = useApi(vcfAutomationApiRef);
  const { t } = useTranslationRef(vcfAutomationTranslationRef);
  const deploymentId = entity.spec?.system || '';
  const resourceId = entity.metadata.name;
  const instanceName = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-instance'];

  const { allowed: hasViewPermission, loading: permissionLoading } = usePermission({
    permission: showDeploymentResourcesDataPermission,
  });

  const { value: resource, loading, error } = useAsync(async () => {
    if (!resourceId || !deploymentId || !hasViewPermission) return undefined;
    return await api.getVSphereVMDetails(deploymentId as string, resourceId, instanceName);
  }, [resourceId, deploymentId, hasViewPermission, instanceName]);

  if (!resourceId || !deploymentId) {
    return (
      <InfoCard title={t('resourceOverview.title')}>
        <Text>{t('resourceOverview.noResourceOrDeploymentId')}</Text>
      </InfoCard>
    );
  }

  if (loading || permissionLoading) {
    return (
      <InfoCard title={t('resourceOverview.title')}>
        <Progress />
      </InfoCard>
    );
  }

  if (!hasViewPermission) {
    return (
      <InfoCard title={t('resourceOverview.title')}>
        <Text>{t('common.noResourceDetailsPermission')}</Text>
      </InfoCard>
    );
  }

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }

  if (!resource) {
    return (
      <InfoCard title={t('resourceOverview.title')}>
        <Text>{t('common.noResourceDetails')}</Text>
      </InfoCard>
    );
  }

  const getStatusComponent = (state: string) => {
    switch (state?.toUpperCase() || 'UNKNOWN') {
      case 'SUCCESS':
      case 'OK':
        return <StatusOK />;
      case 'ERROR':
      case 'FAILED':
        return <StatusError />;
      default:
        return <StatusPending />;
    }
  };

  return (
    <InfoCard title={t('resourceOverview.title')}>
      <Grid.Root columns="12" gap="5">
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.name')}</Text>
          <Text>{resource.name}</Text>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.type')}</Text>
          <Text>{resource.type}</Text>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.state')}</Text>
          <Flex align="center" gap="1">
            {getStatusComponent(resource.state)}
            <Text weight="bold" style={{ color: statusTextColor(resource.state) }}>
              {resource.state}
            </Text>
          </Flex>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.syncStatus')}</Text>
          <Flex align="center" gap="1">
            {getStatusComponent(resource.syncStatus)}
            <Text weight="bold" style={{ color: statusTextColor(resource.syncStatus) }}>
              {resource.syncStatus}
            </Text>
          </Flex>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.createdAt')}</Text>
          <Text>{new Date(resource.createdAt).toLocaleString()}</Text>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.region')}</Text>
          <Text>{resource.properties?.region || t('common.notApplicable')}</Text>
        </Grid.Item>
        <Grid.Item colSpan="12">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.resourceMetrics')}</Text>
          <Text>
            {t('common.resourceMetricsValue', {
              cpu: String(resource.properties?.cpuCount || t('common.notApplicable')),
              memory: String(resource.properties?.memoryGB || t('common.notApplicable')),
              storage: String(
                resource.properties?.storage?.disks?.[0]?.capacityGb ||
                  t('common.notApplicable'),
              ),
            })}
          </Text>
        </Grid.Item>
        <Grid.Item colSpan="12">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.expenseInformation')}</Text>
          <Text>
            {t('common.expenseValue', {
              total:
                resource.expense?.totalExpense?.toFixed(2) ||
                t('common.notApplicable'),
              compute:
                resource.expense?.computeExpense?.toFixed(2) ||
                t('common.notApplicable'),
              storage:
                resource.expense?.storageExpense?.toFixed(2) ||
                t('common.notApplicable'),
            })}
          </Text>
        </Grid.Item>
      </Grid.Root>
    </InfoCard>
  );
}; 