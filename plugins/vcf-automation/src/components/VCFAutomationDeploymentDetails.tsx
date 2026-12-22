import { useEntity } from '@backstage/plugin-catalog-react';
import { useApi, useTranslationRef } from '@backstage/frontend-plugin-api';
import { vcfAutomationTranslationRef } from '../translation';
import { vcfAutomationApiRef } from '../api/VcfAutomationClient';
import {
  InfoCard,
  Progress,
  ResponseErrorPanel,
  Table,
  TableColumn,
  StructuredMetadataTable,
} from '@backstage/core-components';
import { Grid, Text, Link } from '@backstage/ui';
import useAsync from 'react-use/lib/useAsync';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  viewDeploymentHistoryPermission,
  viewDeploymentsUserEventsPermission,
} from '@terasky/backstage-plugin-vcf-automation-common';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Entity } from '@backstage/catalog-model';
import { useMemo } from 'react';

type DeploymentEvent = {
  id: string;
  name: string;
  status: string;
  requestedBy: string;
  createdAt: string;
  updatedAt: string;
  details: string;
  requestId: string;
  resourceIds: string[];
};

type DeploymentResource = {
  name: string;
  title: string;
  kind: string;
  type: string;
  namespace: string;
};

const getEntityType = (entity: Entity, fallback: string): string => {
  const type = entity.spec?.type;
  if (typeof type === 'string') {
    return type;
  }
  if (typeof type === 'object' && type !== null) {
    return JSON.stringify(type);
  }
  return String(type || fallback);
};

export const VCFAutomationDeploymentDetails = () => {
  const { entity } = useEntity();
  const api = useApi(vcfAutomationApiRef);
  const catalogApi = useApi(catalogApiRef);
  const { t } = useTranslationRef(vcfAutomationTranslationRef);

  const eventColumns = useMemo<TableColumn<DeploymentEvent>[]>(
    () => [
      {
        title: t('deploymentDetails.operationColumn'),
        field: 'name',
      },
      {
        title: t('common.status'),
        field: 'status',
      },
      {
        title: t('deploymentDetails.userColumn'),
        field: 'requestedBy',
      },
      {
        title: t('deploymentDetails.createdColumn'),
        field: 'createdAt',
        render: (row: DeploymentEvent) => new Date(row.createdAt).toLocaleString(),
      },
      {
        title: t('common.lastUpdated'),
        field: 'updatedAt',
        render: (row: DeploymentEvent) => new Date(row.updatedAt).toLocaleString(),
      },
      {
        title: t('deploymentDetails.detailsColumn'),
        field: 'details',
      },
    ],
    [t],
  );

  const resourceColumns = useMemo<TableColumn<DeploymentResource>[]>(
    () => [
      {
        title: t('common.name'),
        field: 'title',
        render: (row: DeploymentResource) => (
          <Link href={`/catalog/${row.namespace}/${row.kind.toLowerCase()}/${row.name}`}>
            {row.title || row.name}
          </Link>
        ),
      },
      {
        title: t('common.type'),
        field: 'type',
      },
    ],
    [t],
  );
  const deploymentId = entity.metadata.name;
  const instanceName = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-instance'];

  const { allowed: hasViewPermission, loading: permissionLoading } = usePermission({
    permission: viewDeploymentHistoryPermission,
  });

  const { value: deploymentDetails, loading: detailsLoading, error: detailsError } = useAsync(async () => {
    if (!deploymentId || !hasViewPermission) {
      return undefined;
    }
    return await api.getDeploymentDetails(deploymentId, instanceName);
  }, [deploymentId, hasViewPermission, instanceName]);

  // The backend checks the user events permission on the events route.
  const { allowed: hasEventsPermission } = usePermission({
    permission: viewDeploymentsUserEventsPermission,
  });

  const { value: eventsResponse, loading: eventsLoading, error: eventsError } = useAsync(async () => {
    if (!deploymentId || !hasViewPermission || !hasEventsPermission) {
      return undefined;
    }
    const response = await api.getDeploymentEvents(deploymentId, instanceName);
    return response;
  }, [deploymentId, hasViewPermission, hasEventsPermission, instanceName]);

  const { value: resources, loading: resourcesLoading, error: resourcesError } = useAsync(async () => {
    if (!deploymentId) {
      return undefined;
    }

    // Get all components that belong to this system
    const components = await catalogApi.getEntities({
      filter: {
        kind: 'Component',
        'spec.system': deploymentId,
      },
    });

    // Get all resources that belong to this system
    const resourceEntities = await catalogApi.getEntities({
      filter: {
        kind: 'Resource',
        'spec.system': deploymentId,
      },
    });

    // Combine and format the results
    const allResources: DeploymentResource[] = [
      ...components.items.map((component: Entity) => ({
        name: component.metadata.name,
        title: component.metadata.title || component.metadata.name,
        kind: component.kind,
        type: getEntityType(component, t('common.notApplicable')),
        namespace: component.metadata.namespace || 'default',
      })),
      ...resourceEntities.items.map((resource: Entity) => ({
        name: resource.metadata.name,
        title: resource.metadata.title || resource.metadata.name,
        kind: resource.kind,
        type: getEntityType(resource, t('common.notApplicable')),
        namespace: resource.metadata.namespace || 'default',
      })),
    ];

    return allResources;
  }, [deploymentId, t]);

  if (!deploymentId) {
    return (
      <InfoCard title={t('deploymentOverview.title')}>
        <Text>{t('deploymentOverview.noDeploymentId')}</Text>
      </InfoCard>
    );
  }

  if (detailsLoading || eventsLoading || permissionLoading || resourcesLoading) {
    return (
      <InfoCard title={t('deploymentOverview.title')}>
        <Progress />
      </InfoCard>
    );
  }

  if (!hasViewPermission) {
    return (
      <InfoCard title={t('deploymentOverview.title')}>
        <Text>{t('deploymentDetails.noPermission')}</Text>
      </InfoCard>
    );
  }

  if (detailsError || eventsError || resourcesError) {
    return <ResponseErrorPanel error={detailsError ?? eventsError ?? resourcesError ?? new Error('Unknown error')} />;
  }

  const metadata: Record<string, any> = {
    [t('common.basicInformation')]: {
      [t('common.name')]: deploymentDetails?.name,
      [t('common.description')]: deploymentDetails?.description || t('common.noDescription'),
      [t('common.status')]: deploymentDetails?.status,
      [t('deploymentDetails.ownerType')]: deploymentDetails?.ownerType,
      [t('deploymentDetails.ownedBy')]: deploymentDetails?.ownedBy,
      [t('common.projectId')]: deploymentDetails?.projectId,
      [t('deploymentDetails.blueprintId')]: deploymentDetails?.blueprintId,
      [t('common.organizationId')]: deploymentDetails?.orgId,
    },
    [t('deploymentDetails.timingInformation')]: {
      [t('common.createdBy')]: deploymentDetails?.createdBy,
      [t('common.createdAt')]: deploymentDetails?.createdAt ? new Date(deploymentDetails.createdAt).toLocaleString() : '',
      [t('common.lastUpdatedBy')]: deploymentDetails?.lastUpdatedBy,
      [t('common.lastUpdatedAt')]: deploymentDetails?.lastUpdatedAt ? new Date(deploymentDetails.lastUpdatedAt).toLocaleString() : '',
      [t('deploymentDetails.leaseGracePeriod')]: deploymentDetails?.leaseGracePeriodDays,
    },
    [t('common.expenseInformation')]: deploymentDetails?.expense ? {
      [t('common.totalExpense')]: deploymentDetails.expense.totalExpense !== undefined ? `${deploymentDetails.expense.totalExpense} ${deploymentDetails.expense.unit || ''}` : t('common.notApplicable'),
      [t('common.computeExpense')]: deploymentDetails.expense.computeExpense !== undefined ? `${deploymentDetails.expense.computeExpense} ${deploymentDetails.expense.unit || ''}` : t('common.notApplicable'),
      [t('common.storageExpense')]: deploymentDetails.expense.storageExpense !== undefined ? `${deploymentDetails.expense.storageExpense} ${deploymentDetails.expense.unit || ''}` : t('common.notApplicable'),
      [t('common.additionalExpense')]: deploymentDetails.expense.additionalExpense !== undefined ? `${deploymentDetails.expense.additionalExpense} ${deploymentDetails.expense.unit || ''}` : t('common.notApplicable'),
      [t('common.lastUpdated')]: deploymentDetails.expense.lastUpdatedTime ? new Date(deploymentDetails.expense.lastUpdatedTime).toLocaleString() : t('common.notApplicable'),
    } : t('deploymentDetails.noExpenseInformation'),
    [t('deploymentDetails.inputParameters')]: deploymentDetails?.inputs || {},
  };

  return (
    <Grid.Root columns="12" gap="5">
      <Grid.Item colSpan="12">
        <InfoCard title={t('deploymentDetails.deploymentDetailsTitle')}>
          <StructuredMetadataTable metadata={metadata} />
        </InfoCard>
      </Grid.Item>
      <Grid.Item colSpan="12">
        <InfoCard title={t('deploymentDetails.deploymentResourcesTitle')}>
          {resources && resources.length > 0 ? (
            <Table
              columns={resourceColumns}
              data={resources}
              options={{
                search: true,
                paging: true,
                pageSize: 10,
                padding: 'dense',
              }}
            />
          ) : (
            <Text>{t('deploymentDetails.noResources')}</Text>
          )}
        </InfoCard>
      </Grid.Item>
      <Grid.Item colSpan="12">
        <InfoCard title={t('deploymentDetails.deploymentEventsTitle')}>
          {eventsResponse?.content && eventsResponse.content.length > 0 ? (
            <Table
              columns={eventColumns}
              data={eventsResponse.content}
              options={{
                search: true,
                paging: true,
                pageSize: eventsResponse.pageable?.pageSize || 10,
                padding: 'dense',
              }}
            />
          ) : (
            <Text>{t('deploymentDetails.noEvents')}</Text>
          )}
        </InfoCard>
      </Grid.Item>
    </Grid.Root>
  );
}; 