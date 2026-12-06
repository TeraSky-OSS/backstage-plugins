import { useEntity } from '@backstage/plugin-catalog-react';
import { useApi, useTranslationRef } from '@backstage/frontend-plugin-api';
import { vcfAutomationTranslationRef } from '../translation';
import { vcfAutomationApiRef } from '../api/VcfAutomationClient';
import {
  InfoCard,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { Grid, Text } from '@backstage/ui';
import useAsync from 'react-use/lib/useAsync';
import { usePermission } from '@backstage/plugin-permission-react';
import { viewDeploymentHistoryPermission } from '@terasky/backstage-plugin-vcf-automation-common';

export const VCFAutomationDeploymentOverview = () => {
  const { entity } = useEntity();
  const api = useApi(vcfAutomationApiRef);
  const { t } = useTranslationRef(vcfAutomationTranslationRef);
  const deploymentId = entity.metadata.name;
  const instanceName = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-instance'];

  const { allowed: hasViewPermission, loading: permissionLoading } = usePermission({
    permission: viewDeploymentHistoryPermission,
  });

  const { value: deploymentDetails, loading, error } = useAsync(async () => {
    if (!deploymentId || !hasViewPermission) {
      return undefined;
    }
    return await api.getDeploymentDetails(deploymentId, instanceName);
  }, [deploymentId, hasViewPermission, instanceName]);

  if (!deploymentId) {
    return (
      <InfoCard title={t('deploymentOverview.title')}>
        <Text>{t('deploymentOverview.noDeploymentId')}</Text>
      </InfoCard>
    );
  }

  if (loading || permissionLoading) {
    return (
      <InfoCard title={t('deploymentOverview.title')}>
        <Progress />
      </InfoCard>
    );
  }

  if (!hasViewPermission) {
    return (
      <InfoCard title={t('deploymentOverview.title')}>
        <Text>{t('deploymentOverview.noPermission')}</Text>
      </InfoCard>
    );
  }

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }

  if (!deploymentDetails) {
    return (
      <InfoCard title={t('deploymentOverview.title')}>
        <Text>{t('deploymentOverview.noDetails')}</Text>
      </InfoCard>
    );
  }

  return (
    <InfoCard title={t('deploymentOverview.title')}>
      <Grid.Root columns="12" gap="5">
        <Grid.Item colSpan="12">
          <Text variant="title-small" weight="bold">{t('deploymentOverview.deploymentInformation')}</Text>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.name')}</Text>
          <Text>{deploymentDetails.name}</Text>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.status')}</Text>
          <Text>{deploymentDetails.status}</Text>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.createdBy')}</Text>
          <Text>{deploymentDetails.createdBy}</Text>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.createdAt')}</Text>
          <Text>
            {new Date(deploymentDetails.createdAt).toLocaleString()}
          </Text>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.lastUpdatedBy')}</Text>
          <Text>{deploymentDetails.lastUpdatedBy}</Text>
        </Grid.Item>
        <Grid.Item colSpan="6">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('common.lastUpdatedAt')}</Text>
          <Text>
            {new Date(deploymentDetails.lastUpdatedAt).toLocaleString()}
          </Text>
        </Grid.Item>
        <Grid.Item colSpan="12">
          <Text variant="title-small" weight="bold">{t('deploymentOverview.expenses')}</Text>
        </Grid.Item>
        <Grid.Item colSpan="3">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('deploymentOverview.total')}</Text>
          <Text>
            {deploymentDetails.expense?.totalExpense || t('common.notApplicable')} {deploymentDetails.expense?.unit || ''}
          </Text>
        </Grid.Item>
        <Grid.Item colSpan="3">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('deploymentOverview.compute')}</Text>
          <Text>
            {deploymentDetails.expense?.computeExpense || t('common.notApplicable')} {deploymentDetails.expense?.unit || ''}
          </Text>
        </Grid.Item>
        <Grid.Item colSpan="3">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('deploymentOverview.storage')}</Text>
          <Text>
            {deploymentDetails.expense?.storageExpense || t('common.notApplicable')} {deploymentDetails.expense?.unit || ''}
          </Text>
        </Grid.Item>
        <Grid.Item colSpan="3">
          <Text variant="body-small" weight="bold" style={{ display: 'block' }}>{t('deploymentOverview.additional')}</Text>
          <Text>
            {deploymentDetails.expense?.additionalExpense || t('common.notApplicable')} {deploymentDetails.expense?.unit || ''}
          </Text>
        </Grid.Item>
      </Grid.Root>
    </InfoCard>
  );
}; 