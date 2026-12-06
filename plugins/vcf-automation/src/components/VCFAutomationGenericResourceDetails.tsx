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

const formatValue = (value: any): any => {
  if (value === null) return 'null';
  if (typeof value === 'undefined') return 'undefined';
  if (typeof value === 'object') {
    if (Array.isArray(value)) {
      return value.map(formatValue);
    }
    const formattedObj: Record<string, any> = {};
    Object.entries(value).forEach(([key, val]) => {
      formattedObj[key] = formatValue(val);
    });
    return formattedObj;
  }
  if (typeof value === 'string' && value.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)) {
    return new Date(value).toLocaleString();
  }
  return value;
};

export const VCFAutomationGenericResourceDetails = () => {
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

  // Format all data for display
  const formattedData = formatValue(resourceData);

  return (
    <InfoCard title={t('genericResource.detailsTitle')}>
      <StructuredMetadataTable metadata={formattedData} />
    </InfoCard>
  );
}; 