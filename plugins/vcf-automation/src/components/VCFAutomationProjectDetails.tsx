import { useEntity, catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  InfoCard,
  Progress,
  ResponseErrorPanel,
  StructuredMetadataTable,
  Table,
} from '@backstage/core-components';
import { Grid, Link } from '@backstage/ui';
import useAsync from 'react-use/lib/useAsync';
import { useApi, useTranslationRef } from '@backstage/frontend-plugin-api';
import { vcfAutomationTranslationRef } from '../translation';
import { vcfAutomationApiRef } from '../api/VcfAutomationClient';
import { viewProjectDetailsPermission } from '@terasky/backstage-plugin-vcf-automation-common';
import { usePermission } from '@backstage/plugin-permission-react';
import { VcfProjectZone } from '../types';

type ProjectMember = {
  email: string;
  type: string;
};

type SystemDeployment = {
  name: string;
  title: string;
  owner: string;
  vmCount: number;
  resourceCount: number;
  entityRef: string;
};

export const VCFAutomationProjectDetails = () => {
  const { entity } = useEntity();
  const vcfAutomationApi = useApi(vcfAutomationApiRef);
  const catalogApi = useApi(catalogApiRef);
  const { t } = useTranslationRef(vcfAutomationTranslationRef);
  const projectId = entity.metadata.name;
  const instanceName = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-instance'];

  const { allowed } = usePermission({
    permission: viewProjectDetailsPermission,
  });

  const { value: projectData, loading: projectLoading, error: projectError } = useAsync(async () => {
    if (!projectId || !allowed) return undefined;
    return await vcfAutomationApi.getProjectDetails(projectId, instanceName);
  }, [projectId, allowed, instanceName]);

  const { value: systemsData, loading: systemsLoading } = useAsync(async () => {
    if (!projectId || !allowed) return undefined;

    // Get all systems that belong to this project's domain
    const systems = await catalogApi.getEntities({
      filter: {
        kind: 'System',
        'spec.domain': projectId,
      },
    });

    const deployments = await Promise.all(
      systems.items.map(async (system) => {
        // Get VMs belonging to this system
        const vms = await catalogApi.getEntities({
          filter: {
            kind: 'Component',
            'spec.type': 'Cloud.vSphere.Machine',
            'spec.system': system.metadata.name,
          },
        });

        // Get other resources belonging to this system
        const resources = await catalogApi.getEntities({
          filter: {
            kind: 'Resource',
            'spec.system': system.metadata.name,
          },
        });

        const owner = system.spec?.owner;
        return {
          name: system.metadata.name,
          title: system.metadata.title || system.metadata.name,
          owner: typeof owner === 'string' ? owner : t('common.notApplicable'),
          vmCount: vms.items.length,
          resourceCount: resources.items.length,
          entityRef: `/catalog/${system.metadata.namespace || 'default'}/system/${system.metadata.name}`,
        } as SystemDeployment;
      }),
    );

    return deployments;
  }, [projectId, allowed, t]);

  if (projectError) {
    return <ResponseErrorPanel error={projectError} />;
  }

  if (projectLoading || systemsLoading) {
    return <Progress />;
  }

  if (!projectId) {
    return <InfoCard title={t('projectDetails.noProjectIdTitle')}>{t('projectDetails.noProjectIdMessage')}</InfoCard>;
  }

  if (!allowed) {
    return <InfoCard title={t('common.permissionDenied')}>{t('projectOverview.noPermission')}</InfoCard>;
  }

  if (!projectData) {
    return <InfoCard title={t('common.noData')}>{t('projectOverview.noDetails')}</InfoCard>;
  }

  const renderMemberTable = (members: ProjectMember[], title: string) => (
    <Grid.Item colSpan={{ xs: '12', md: '6' }}>
      <InfoCard title={title}>
        <Table
          columns={[
            { title: t('projectDetails.emailColumn'), field: 'email' },
            { title: t('common.type'), field: 'type' },
          ]}
          data={members}
          options={{ search: false, paging: false }}
        />
      </InfoCard>
    </Grid.Item>
  );

  return (
    <Grid.Root columns="12" gap="5">
      <Grid.Item colSpan="12">
        <InfoCard title={t('projectDetails.projectOverviewTitle')}>
          <StructuredMetadataTable
            metadata={{
              [t('projectDetails.projectName')]: projectData.name,
              [t('common.projectId')]: projectData.id,
              [t('common.description')]: projectData.description,
              [t('common.organizationId')]: projectData.organizationId || projectData.orgId,
              [t('common.operationTimeout')]: t('projectDetails.operationTimeoutSeconds', { timeout: String(projectData.operationTimeout) }),
              [t('projectDetails.machineNamingTemplate')]: projectData.machineNamingTemplate || t('common.notApplicable'),
              [t('common.sharedResources')]: projectData.sharedResources ? t('common.yes') : t('common.no'),
            }}
          />
        </InfoCard>
      </Grid.Item>

      <Grid.Item colSpan="12">
        <InfoCard title={t('projectDetails.projectDeploymentsTitle')}>
          <Table
            columns={[
              { 
                title: t('common.name'),
                field: 'title',
                render: (row: SystemDeployment) => (
                  <Link href={row.entityRef}>{row.title}</Link>
                ),
              },
              { title: t('projectDetails.ownerColumn'), field: 'owner' },
              { 
                title: t('projectDetails.vmsColumn'),
                field: 'vmCount',
                align: 'right',
              },
              { 
                title: t('projectDetails.additionalResourcesColumn'),
                field: 'resourceCount',
                align: 'right',
              },
            ]}
            data={systemsData || []}
            options={{
              search: true,
              paging: true,
            }}
          />
        </InfoCard>
      </Grid.Item>

      <Grid.Item colSpan="12">
        <InfoCard title={t('projectDetails.projectMembersTitle')}>
          <Grid.Root columns="12" gap="5">
            {renderMemberTable(projectData.administrators || [], t('common.administrators'))}
            {renderMemberTable(projectData.members || [], t('projectDetails.members'))}
            {renderMemberTable(projectData.viewers || [], t('projectDetails.viewers'))}
            {renderMemberTable(projectData.supervisors || [], t('projectDetails.supervisors'))}
            {projectData.users && projectData.users.length > 0 && renderMemberTable(projectData.users, t('projectDetails.users'))}
            {projectData.auditors && projectData.auditors.length > 0 && renderMemberTable(projectData.auditors, t('projectDetails.auditors'))}
          </Grid.Root>
        </InfoCard>
      </Grid.Item>

      {projectData.zones && projectData.zones.length > 0 && (
        <Grid.Item colSpan="12">
          <InfoCard title={t('projectDetails.projectZonesTitle')}>
            <Table
              columns={[
                { title: t('projectDetails.zoneIdColumn'), field: 'zoneId' },
                { title: t('projectDetails.priorityColumn'), field: 'priority' },
                { 
                  title: t('common.instances'),
                  field: 'instances',
                  render: (row: VcfProjectZone) => `${row.allocatedInstancesCount}/${row.maxNumberInstances || '∞'}`,
                },
                { 
                  title: t('common.memoryMb'),
                  field: 'memory',
                  render: (row: VcfProjectZone) => `${row.allocatedMemoryMB}/${row.memoryLimitMB || '∞'}`,
                },
                { 
                  title: t('common.cpu'),
                  field: 'cpu',
                  render: (row: VcfProjectZone) => `${row.allocatedCpu}/${row.cpuLimit || '∞'}`,
                },
                { 
                  title: t('common.storageGb'),
                  field: 'storage',
                  render: (row: VcfProjectZone) => `${row.allocatedStorageGB}/${row.storageLimitGB || '∞'}`,
                },
              ]}
              data={projectData.zones}
              options={{
                search: true,
                paging: true,
              }}
            />
          </InfoCard>
        </Grid.Item>
      )}

      {projectData.constraints && Object.keys(projectData.constraints).length > 0 && (
        <Grid.Item colSpan="12">
          <InfoCard title={t('projectDetails.constraintsTitle')}>
            <StructuredMetadataTable
              metadata={projectData.constraints}
            />
          </InfoCard>
        </Grid.Item>
      )}

      {projectData.customProperties && Object.keys(projectData.customProperties).length > 0 && (
        <Grid.Item colSpan="12">
          <InfoCard title={t('projectDetails.customPropertiesTitle')}>
            <StructuredMetadataTable
              metadata={projectData.customProperties}
            />
          </InfoCard>
        </Grid.Item>
      )}

      {projectData.properties && Object.keys(projectData.properties).length > 0 && (
        <Grid.Item colSpan="12">
          <InfoCard title={t('projectDetails.propertiesTitle')}>
            <StructuredMetadataTable
              metadata={projectData.properties}
            />
          </InfoCard>
        </Grid.Item>
      )}

      {projectData.orgId && (
        <Grid.Item colSpan="12">
          <InfoCard title={t('projectDetails.organizationInformationTitle')}>
            <StructuredMetadataTable
              metadata={{
                [t('common.organizationId')]: projectData.orgId,
                [t('common.operationTimeout')]: projectData.operationTimeout ? t('projectDetails.operationTimeoutMinutes', { timeout: String(projectData.operationTimeout) }) : t('projectDetails.notConfigured'),
              }}
            />
          </InfoCard>
        </Grid.Item>
      )}
    </Grid.Root>
  );
}; 