import { useEntity } from '@backstage/plugin-catalog-react';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { vcfAutomationTranslationRef } from '../translation';
import {
  InfoCard,
  StructuredMetadataTable,
  StatusOK,
  StatusError,
  StatusPending,
  Table,
  TableColumn,
} from '@backstage/core-components';
import { Card, CardBody, Flex, Grid, Text } from '@backstage/ui';

interface VMClass {
  name: string;
}

interface StorageClass {
  name: string;
  limit: string;
}

interface Zone {
  name: string;
  cpuLimit: string;
  cpuReservation: string;
  memoryLimit: string;
  memoryReservation: string;
}

interface Condition {
  type: string;
  status: string;
  lastTransitionTime: string;
  reason?: string;
  message?: string;
}

export const VCFAutomationCCINamespaceDetails = () => {
  const { entity } = useEntity();
  const { t } = useTranslationRef(vcfAutomationTranslationRef);

  const resourceProperties = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-resource-properties'];
  const supervisorNamespaceData = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-supervisor-namespace-data'];
  const namespaceEndpoint = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-cci-namespace-endpoint'];
  const namespacePhase = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-cci-namespace-phase'];
  const resourceState = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-resource-state'];
  const syncStatus = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-resource-sync-status'];
  const createdAt = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-resource-created-at'];
  const origin = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-resource-origin'];

  const isStandalone = origin === 'SUPERVISOR_NAMESPACE';
  
  // For standalone namespaces, use supervisor namespace data; for deployment-managed, use resource properties
  let namespaceData = null;
  if (isStandalone && supervisorNamespaceData) {
    try {
      namespaceData = JSON.parse(supervisorNamespaceData);
    } catch (e) {
      // Keep null if parsing fails
    }
  } else if (resourceProperties) {
    try {
      namespaceData = JSON.parse(resourceProperties);
    } catch (e) {
      // Keep null if parsing fails
    }
  }

  if (!namespaceData) {
    return (
      <InfoCard title={isStandalone ? t('cciNamespace.detailsTitleStandalone') : t('cciNamespace.detailsTitle')}>
        <Text>{t('cciNamespace.noData')}</Text>
      </InfoCard>
    );
  }

  const { status, metadata } = namespaceData;

  const renderStatusIcon = (conditionStatus: string) => {
    switch (conditionStatus.toLowerCase()) {
      case 'true':
        return <StatusOK />;
      case 'false':
        return <StatusError />;
      default:
        return <StatusPending />;
    }
  };

  const basicInfo = {
    [t('cciNamespace.namespaceName')]: namespaceData.name || t('common.unknown'),
    [t('cciNamespace.resourceId')]: namespaceData.id || t('common.unknown'),
    [t('cciNamespace.resourceLink')]: namespaceData.resourceLink || t('common.notAvailable'),
    [t('common.phase')]: namespacePhase || status?.phase || t('common.unknown'),
    [t('common.state')]: resourceState || t('common.unknown'),
    [t('common.syncStatus')]: syncStatus || t('common.unknown'),
    [t('common.createdAt')]: createdAt ? new Date(createdAt).toLocaleString() : t('common.unknown'),
    [t('cciNamespace.existingResource')]: namespaceData.existing ? t('common.yes') : t('common.no'),
  };

  const infrastructureInfo = {
    [t('cciNamespace.infrastructureId')]: metadata?.['infrastructure.cci.vmware.com/id'] || t('common.notAvailable'),
    [t('common.projectId')]: metadata?.['infrastructure.cci.vmware.com/project-id'] || t('common.notAvailable'),
    [t('cciNamespace.endpointUrl')]: namespaceEndpoint || status?.namespaceEndpointURL || t('common.notAvailable'),
  };

  const vmClassColumns: TableColumn<VMClass>[] = [
    { title: t('cciNamespace.vmClassNameColumn'), field: 'name' },
  ];

  const storageClassColumns: TableColumn<StorageClass>[] = [
    { title: t('cciNamespace.storageClassNameColumn'), field: 'name' },
    { title: t('cciNamespace.limitColumn'), field: 'limit' },
  ];

  const zoneColumns: TableColumn<Zone>[] = [
    { title: t('cciNamespace.zoneNameColumn'), field: 'name' },
    { title: t('cciNamespace.cpuLimit'), field: 'cpuLimit' },
    { title: t('cciNamespace.cpuReservation'), field: 'cpuReservation' },
    { title: t('cciNamespace.memoryLimit'), field: 'memoryLimit' },
    { title: t('cciNamespace.memoryReservation'), field: 'memoryReservation' },
  ];

  const conditionColumns: TableColumn<Condition>[] = [
    {
      title: t('common.status'),
      field: 'status',
      render: (rowData) => (
        <Flex align="center" gap="2">
          {renderStatusIcon(rowData.status)}
          <span>{rowData.status}</span>
        </Flex>
      ),
    },
    { title: t('common.type'), field: 'type' },
    { title: t('cciNamespace.lastTransitionColumn'), field: 'lastTransitionTime' },
    { title: t('cciNamespace.reasonColumn'), field: 'reason' },
    { title: t('cciNamespace.messageColumn'), field: 'message' },
  ];

  return (
    <Grid.Root columns="12" gap="5">
      <Grid.Item colSpan="12">
        <InfoCard title={t('common.basicInformation')}>
          <StructuredMetadataTable metadata={basicInfo} />
        </InfoCard>
      </Grid.Item>

      <Grid.Item colSpan="12">
        <InfoCard title={t('cciNamespace.infrastructureDetails')}>
          <StructuredMetadataTable metadata={infrastructureInfo} />
        </InfoCard>
      </Grid.Item>

      {status?.conditions && status.conditions.length > 0 && (
        <Grid.Item colSpan="12">
          <InfoCard title={t('cciNamespace.namespaceConditions')}>
            <Table
              columns={conditionColumns}
              data={status.conditions}
              options={{
                search: true,
                paging: false,
                padding: 'dense',
              }}
            />
          </InfoCard>
        </Grid.Item>
      )}

      {status?.vmClasses && status.vmClasses.length > 0 && (
        <Grid.Item colSpan={{ xs: '12', md: '6' }}>
          <InfoCard title={t('cciNamespace.availableVmClasses')}>
            <Table
              columns={vmClassColumns}
              data={status.vmClasses}
              options={{
                search: true,
                paging: status.vmClasses.length > 10,
                pageSize: 10,
                padding: 'dense',
              }}
            />
          </InfoCard>
        </Grid.Item>
      )}

      {status?.storageClasses && status.storageClasses.length > 0 && (
        <Grid.Item colSpan={{ xs: '12', md: '6' }}>
          <InfoCard title={t('cciNamespace.storageClasses')}>
            <Table
              columns={storageClassColumns}
              data={status.storageClasses}
              options={{
                search: true,
                paging: false,
                padding: 'dense',
              }}
            />
          </InfoCard>
        </Grid.Item>
      )}

      {status?.zones && status.zones.length > 0 && (
        <Grid.Item colSpan="12">
          <InfoCard title={t('cciNamespace.resourceZones')}>
            <Table
              columns={zoneColumns}
              data={status.zones}
              options={{
                search: true,
                paging: false,
                padding: 'dense',
              }}
            />
          </InfoCard>
        </Grid.Item>
      )}

      {status && (
        <Grid.Item colSpan="12">
          <InfoCard title={t('cciNamespace.statusSummary')}>
            <Grid.Root columns="12" gap="4">
              <Grid.Item colSpan={{ xs: '12', sm: '6', md: '3' }}>
                <Card>
                  <CardBody>
                    <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)', display: 'block' }}>
                      {t('common.phase')}
                    </Text>
                    <Text variant="title-large" weight="bold" style={{ display: 'block' }}>
                      {status.phase || t('common.unknown')}
                    </Text>
                  </CardBody>
                </Card>
              </Grid.Item>
              <Grid.Item colSpan={{ xs: '12', sm: '6', md: '3' }}>
                <Card>
                  <CardBody>
                    <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)', display: 'block' }}>
                      {t('cciNamespace.vmClasses')}
                    </Text>
                    <Text variant="title-large" weight="bold" style={{ display: 'block' }}>
                      {status.vmClasses?.length || 0}
                    </Text>
                  </CardBody>
                </Card>
              </Grid.Item>
              <Grid.Item colSpan={{ xs: '12', sm: '6', md: '3' }}>
                <Card>
                  <CardBody>
                    <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)', display: 'block' }}>
                      {t('cciNamespace.storageClasses')}
                    </Text>
                    <Text variant="title-large" weight="bold" style={{ display: 'block' }}>
                      {status.storageClasses?.length || 0}
                    </Text>
                  </CardBody>
                </Card>
              </Grid.Item>
              <Grid.Item colSpan={{ xs: '12', sm: '6', md: '3' }}>
                <Card>
                  <CardBody>
                    <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)', display: 'block' }}>
                      {t('cciNamespace.zones')}
                    </Text>
                    <Text variant="title-large" weight="bold" style={{ display: 'block' }}>
                      {status.zones?.length || 0}
                    </Text>
                  </CardBody>
                </Card>
              </Grid.Item>
            </Grid.Root>
          </InfoCard>
        </Grid.Item>
      )}
    </Grid.Root>
  );
};