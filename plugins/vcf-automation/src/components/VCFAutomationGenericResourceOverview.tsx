import { useEntity } from '@backstage/plugin-catalog-react';
import {
  InfoCard,
  Progress,
  ResponseErrorPanel,
  StructuredMetadataTable,
} from '@backstage/core-components';
import useAsync from 'react-use/lib/useAsync';
import { useApi, useTranslationRef } from '@backstage/frontend-plugin-api';
import { vcfAutomationTranslationRef } from '../translation';
import { vcfAutomationApiRef } from '../api/VcfAutomationClient';

export const VCFAutomationGenericResourceOverview = () => {
  const { entity } = useEntity();
  const vcfAutomationApi = useApi(vcfAutomationApiRef);
  const { t } = useTranslationRef(vcfAutomationTranslationRef);
  const deploymentId = entity.spec?.system || '';
  const resourceId = entity.metadata.name;
  const instanceName = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-instance'];

  const { value: resourceData, loading, error } = useAsync(async () => {
    if (!deploymentId || !resourceId) return undefined;
    return await vcfAutomationApi.getGenericResourceDetails(deploymentId as string, resourceId as string, instanceName);
  }, [deploymentId, resourceId, instanceName]);

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }

  if (loading) {
    return <Progress />;
  }

  if (!deploymentId || !resourceId) {
    return (
      <InfoCard title={t('common.noResourceInformation')}>
        {t('common.notAssociatedWithResource')}
      </InfoCard>
    );
  }

  if (!resourceData) {
    return <InfoCard title={t('common.noData')}>{t('common.noResourceDetails')}</InfoCard>;
  }

  // Extract the overview fields if they exist
  const overviewData: Record<string, any> = {};
  
  if (resourceData.name) overviewData[t('common.name')] = resourceData.name;
  if (resourceData.type) overviewData[t('common.type')] = resourceData.type;
  if (resourceData.createdAt) overviewData[t('common.createdAt')] = new Date(resourceData.createdAt).toLocaleString();
  if (resourceData.syncStatus) overviewData[t('common.syncStatus')] = resourceData.syncStatus;
  if (resourceData.origin) overviewData[t('common.origin')] = resourceData.origin;
  if (resourceData.status) overviewData[t('common.status')] = resourceData.status;

  return (
    <InfoCard title={t('genericResource.overviewTitle')}>
      <StructuredMetadataTable metadata={overviewData} />
    </InfoCard>
  );
}; 