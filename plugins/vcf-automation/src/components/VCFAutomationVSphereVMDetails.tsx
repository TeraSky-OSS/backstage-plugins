import { useEntity } from '@backstage/plugin-catalog-react';
import {
  InfoCard,
  Progress,
  ResponseErrorPanel,
  StructuredMetadataTable,
} from '@backstage/core-components';
import { Grid } from '@backstage/ui';
import useAsync from 'react-use/lib/useAsync';
import { useApi, useTranslationRef } from '@backstage/frontend-plugin-api';
import { vcfAutomationTranslationRef } from '../translation';
import { vcfAutomationApiRef } from '../api/VcfAutomationClient';
import { showDeploymentResourcesDataPermission } from '@terasky/backstage-plugin-vcf-automation-common';
import { usePermission } from '@backstage/plugin-permission-react';

export const VCFAutomationVSphereVMDetails = () => {
  const { entity } = useEntity();
  const vcfAutomationApi = useApi(vcfAutomationApiRef);
  const { t } = useTranslationRef(vcfAutomationTranslationRef);
  const deploymentId = entity.spec?.system || '';
  const resourceId = entity.metadata.name;
  const instanceName = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-instance'];

  const { allowed } = usePermission({
    permission: showDeploymentResourcesDataPermission,
  });

  const { value, loading, error } = useAsync(async () => {
    if (!resourceId || !deploymentId || !allowed) return undefined;
    return await vcfAutomationApi.getVSphereVMDetails(deploymentId as string, resourceId, instanceName);
  }, [resourceId, deploymentId, allowed, instanceName]);

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }

  if (loading) {
    return <Progress />;
  }

  if (!resourceId || !deploymentId) {
    return <InfoCard title={t('vsphereVmDetails.noResourceIdTitle')}>{t('vsphereVmDetails.noResourceIdMessage')}</InfoCard>;
  }

  if (!allowed) {
    return <InfoCard title={t('common.permissionDenied')}>{t('common.noResourceDetailsPermission')}</InfoCard>;
  }

  if (!value) {
    return <InfoCard title={t('common.noData')}>{t('common.noResourceDetails')}</InfoCard>;
  }

  return (
    <Grid.Root columns="12" gap="5">
      <Grid.Item colSpan="12">
        <InfoCard title={t('vsphereVmDetails.resourceStatus')}>
          <StructuredMetadataTable
            metadata={{
              [t('common.name')]: value.name,
              [t('common.type')]: value.type,
              [t('common.state')]: value.state,
              [t('common.syncStatus')]: value.syncStatus,
              [t('common.createdAt')]: new Date(value.createdAt).toLocaleString(),
              [t('common.origin')]: value.origin,
              [t('vsphereVmDetails.dependsOn')]: value.dependsOn,
            }}
          />
        </InfoCard>
      </Grid.Item>

      <Grid.Item colSpan={{ xs: '12', md: '6' }}>
        <InfoCard title={t('vsphereVmDetails.vmProperties')}>
          <StructuredMetadataTable
            metadata={{
              [t('common.powerState')]: value.properties.powerState,
              [t('common.zone')]: value.properties.zone,
              [t('vsphereVmDetails.environment')]: value.properties.environmentName,
              [t('vsphereVmDetails.hostType')]: value.properties.computeHostType,
              [t('vsphereVmDetails.memoryGb')]: value.properties.memoryGB,
              [t('vsphereVmDetails.cpuCount')]: value.properties.cpuCount,
              [t('vsphereVmDetails.totalMemoryMb')]: value.properties.totalMemoryMB,
              [t('vsphereVmDetails.osType')]: value.properties.osType,
              [t('common.region')]: value.properties.region,
              [t('vsphereVmDetails.hostName')]: value.properties.hostName,
              [t('vsphereVmDetails.dataCenter')]: value.properties.datacenter,
              [t('vsphereVmDetails.datastore')]: value.properties.datastoreName,
            }}
          />
        </InfoCard>
      </Grid.Item>

      <Grid.Item colSpan={{ xs: '12', md: '6' }}>
        <InfoCard title={t('vsphereVmDetails.storageConfiguration')}>
          <StructuredMetadataTable
            metadata={{
              [t('vsphereVmDetails.primaryDisk')]: {
                [t('common.name')]: value.properties.storage?.disks[0]?.name || t('common.notApplicable'),
                [t('vsphereVmDetails.capacityGb')]: value.properties.storage?.disks[0]?.capacityGb || t('common.notApplicable'),
                [t('common.type')]: value.properties.storage?.disks[0]?.type || t('common.notApplicable'),
                [t('vsphereVmDetails.provisioning')]: value.properties.storage?.disks[0]?.provisioningType || t('common.notApplicable'),
              },
            }}
          />
        </InfoCard>
      </Grid.Item>

      <Grid.Item colSpan={{ xs: '12', md: '6' }}>
        <InfoCard title={t('vsphereVmDetails.networkConfiguration')}>
          <StructuredMetadataTable
            metadata={{
              [t('vsphereVmDetails.primaryNetwork')]: value.properties.networks?.[0] ? {
                [t('common.name')]: value.properties.networks[0].name,
                [t('vsphereVmDetails.address')]: value.properties.networks[0].address,
                [t('vsphereVmDetails.macAddress')]: value.properties.networks[0].mac_address,
                [t('vsphereVmDetails.assignment')]: value.properties.networks[0].assignment,
                [t('vsphereVmDetails.ipv6Addresses')]: value.properties.networks[0].ipv6Addresses || [],
              } : t('vsphereVmDetails.noNetworkConfiguration'),
            }}
          />
        </InfoCard>
      </Grid.Item>

      <Grid.Item colSpan={{ xs: '12', md: '6' }}>
        <InfoCard title={t('common.expenseInformation')}>
          <StructuredMetadataTable
            metadata={{
              [t('common.totalExpense')]: value.expense?.totalExpense !== undefined ? `$${value.expense.totalExpense.toFixed(2)}` : t('common.notApplicable'),
              [t('common.computeExpense')]: value.expense?.computeExpense !== undefined ? `$${value.expense.computeExpense.toFixed(2)}` : t('common.notApplicable'),
              [t('common.storageExpense')]: value.expense?.storageExpense !== undefined ? `$${value.expense.storageExpense.toFixed(2)}` : t('common.notApplicable'),
              [t('common.additionalExpense')]: value.expense?.additionalExpense !== undefined ? `$${value.expense.additionalExpense.toFixed(2)}` : t('common.notApplicable'),
              [t('vsphereVmDetails.currency')]: value.expense?.unit || t('common.notApplicable'),
              [t('common.lastUpdated')]: value.expense?.lastUpdatedTime ? new Date(value.expense.lastUpdatedTime).toLocaleString() : t('common.notApplicable'),
            }}
          />
        </InfoCard>
      </Grid.Item>
    </Grid.Root>
  );
}; 