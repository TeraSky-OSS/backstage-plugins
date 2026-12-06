import { useEffect, useMemo, useState } from 'react';
import {
  useApi,
  coreApis,
  useTranslationRef,
  type TranslationFunction,
} from '@backstage/frontend-plugin-api';
import { Table, TableColumn } from '@backstage/core-components';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Box, Card, CardBody, Flex, Grid, Text } from '@backstage/ui';
import { scaleopsTranslationRef } from '../translation';
// import './ScaleOpsDashboard.css';

interface Workload {
  id: string;
  clusterName: string;
  namespace: string;
  workloadName: string;
  type: string;
  policyName: string;
  auto: boolean;
  overridden: boolean;
  shouldBinPack: boolean;
  rolloutPolicyValue: string;
  cpuRequests: number;
  memRequests: number;
  priorityClassName: string;
  replicas: number;
  hasGPU: boolean;
  hasHpa: boolean;
  cpuRecommended: number;
  memRecommended: number;
  isUnderProvisioned: boolean;
  isOverProvisioned: boolean;
  savingsAvailable: number;
  activeSavings: number;
  overallAvailableSavings: number;
  oomCountLast24h: number;
  oomLastTimestamp: string;
  workloadErrors: string | null;
  hpaStatusWarnings: string | null;
}

interface AggregatedWorkload {
  id: string;
  totalCost: number;
  hourlyCost: number;
  spotHours: number;
  spotPercent: number;
  onDemandHours: number;
  onDemandPercent: number;
  savingsAvailable: number;
}

interface NetworkUsage {
  Name: string;
  Namespace: string;
  WorkloadType: string;
  totalCost: { total: number; egress: number; ingress: number };
  intraAZCost: { total: number; egress: number; ingress: number };
  crossAZCost: { total: number; egress: number; ingress: number };
  replicas: number;
  totalTraffic: { total: number; egress: number; ingress: number };
  intraAZTraffic: { total: number; egress: number; ingress: number };
  crossAZTraffic: { total: number; egress: number; ingress: number };
}

type Translate = TranslationFunction<typeof scaleopsTranslationRef.T>;

const formatBytes = (t: Translate, bytes: number | undefined | null): string => {
  if (bytes === undefined || bytes === null) return t('common.notAvailable');
  if (bytes >= 1024 * 1024 * 1024) {
    return t('common.gib', { value: (bytes / 1024 / 1024 / 1024).toFixed(3) });
  } 
    return t('common.mib', { value: (bytes / 1024 / 1024).toFixed(3) });
  
};

const formatCost = (t: Translate, cost: number | undefined | null): string => {
  if (cost === undefined || cost === null) return t('common.notAvailable');
  return t('common.cost', { value: cost.toFixed(3) });
};

const formatCpu = (t: Translate, millicores: number | undefined | null): string => {
  if (millicores === undefined || millicores === null) return t('common.notAvailable');
  return (millicores / 1000).toFixed(3);
};

const yesNo = (t: Translate, value: boolean) =>
  value ? t('common.yes') : t('common.no');

const AutomationConfigCard = ({ workload }: { workload: Workload }) => {
  const { t } = useTranslationRef(scaleopsTranslationRef);
  return (
    <Card className="fixed-height-card">
      <CardBody>
        <Flex direction="column" gap="2">
          <Text variant="title-small" weight="bold">{t('automationCard.title')}</Text>
          <Text><strong>{t('automationCard.automated')}</strong> {yesNo(t, workload.auto)}</Text>
          <Text><strong>{t('automationCard.policyName')}</strong> {workload.policyName}</Text>
          <Text><strong>{t('automationCard.overridden')}</strong> {yesNo(t, workload.overridden)}</Text>
          <Text><strong>{t('automationCard.shouldBinPack')}</strong> {yesNo(t, workload.shouldBinPack)}</Text>
          <Text><strong>{t('automationCard.rolloutPolicyValue')}</strong> {workload.rolloutPolicyValue}</Text>
        </Flex>
      </CardBody>
    </Card>
  );
};

const PotentialSavingsCard = ({ workload }: { workload: Workload }) => {
  const { t } = useTranslationRef(scaleopsTranslationRef);
  return (
    <Card className="fixed-height-card">
      <CardBody>
        <Flex direction="column" gap="2">
          <Text variant="title-small" weight="bold">{t('savingsCard.title')}</Text>
          <Text><strong>{t('savingsCard.savingsAvailable')}</strong> {formatCost(t, workload.savingsAvailable)}</Text>
          <Text><strong>{t('savingsCard.activeSavings')}</strong> {formatCost(t, workload.activeSavings)}</Text>
          <Text><strong>{t('savingsCard.overallAvailableSavings')}</strong> {formatCost(t, workload.overallAvailableSavings)}</Text>
        </Flex>
      </CardBody>
    </Card>
  );
};

const ResourceConfigCard = ({ workload }: { workload: Workload }) => {
  const { t } = useTranslationRef(scaleopsTranslationRef);
  return (
    <Card className="fixed-height-card">
      <CardBody>
        <Flex direction="column" gap="2">
          <Text variant="title-small" weight="bold">{t('resourceConfigCard.title')}</Text>
          <Text><strong>{t('resourceConfigCard.cpuRequests')}</strong> {formatCpu(t, workload.cpuRequests)}</Text>
          <Text><strong>{t('resourceConfigCard.memoryRequests')}</strong> {formatBytes(t, workload.memRequests)}</Text>
          <Text><strong>{t('resourceConfigCard.priorityClassName')}</strong> {workload.priorityClassName}</Text>
          <Text><strong>{t('resourceConfigCard.replicas')}</strong> {workload.replicas}</Text>
          <Text><strong>{t('resourceConfigCard.hasGpu')}</strong> {yesNo(t, workload.hasGPU)}</Text>
          <Text><strong>{t('resourceConfigCard.hasHpa')}</strong> {yesNo(t, workload.hasHpa)}</Text>
        </Flex>
      </CardBody>
    </Card>
  );
};

const ResourceRecommendationsCard = ({ workload }: { workload: Workload }) => {
  const { t } = useTranslationRef(scaleopsTranslationRef);
  return (
    <Card className="fixed-height-card">
      <CardBody>
        <Flex direction="column" gap="2">
          <Text variant="title-small" weight="bold">{t('recommendationsCard.title')}</Text>
          <Text><strong>{t('recommendationsCard.cpuRecommended')}</strong> {formatCpu(t, workload.cpuRecommended)}</Text>
          <Text><strong>{t('recommendationsCard.memoryRecommended')}</strong> {formatBytes(t, workload.memRecommended)}</Text>
          <Text><strong>{t('recommendationsCard.underProvisioned')}</strong> {yesNo(t, workload.isUnderProvisioned)}</Text>
          <Text><strong>{t('recommendationsCard.overProvisioned')}</strong> {yesNo(t, workload.isOverProvisioned)}</Text>
        </Flex>
      </CardBody>
    </Card>
  );
};

const CostAnalysisCard = ({ aggregatedWorkload }: { aggregatedWorkload: AggregatedWorkload }) => {
  const { t } = useTranslationRef(scaleopsTranslationRef);
  return (
    <Card className="fixed-height-card">
      <CardBody>
        <Flex direction="column" gap="2">
          <Text variant="title-small" weight="bold">{t('costAnalysisCard.title')}</Text>
          <Text><strong>{t('costAnalysisCard.totalCost')}</strong> {formatCost(t, aggregatedWorkload.totalCost)}</Text>
          <Text><strong>{t('costAnalysisCard.hourlyCost')}</strong> {formatCost(t, aggregatedWorkload.hourlyCost)}</Text>
          <Text><strong>{t('costAnalysisCard.spotHours')}</strong> {aggregatedWorkload.spotHours}</Text>
          <Text><strong>{t('costAnalysisCard.spotPercent')}</strong> {aggregatedWorkload.spotPercent}</Text>
          <Text><strong>{t('costAnalysisCard.onDemandHours')}</strong> {aggregatedWorkload.onDemandHours}</Text>
          <Text><strong>{t('costAnalysisCard.onDemandPercent')}</strong> {aggregatedWorkload.onDemandPercent}</Text>
          <Text><strong>{t('costAnalysisCard.savingsAvailable')}</strong> {formatCost(t, aggregatedWorkload.savingsAvailable)}</Text>
        </Flex>
      </CardBody>
    </Card>
  );
};

const ResourceErrorsCard = ({ workload }: { workload: Workload }) => {
  const { t } = useTranslationRef(scaleopsTranslationRef);
  return (
    <Card className="fixed-height-card">
      <CardBody>
        <Flex direction="column" gap="2">
          <Text variant="title-small" weight="bold">{t('errorsCard.title')}</Text>
          <Text><strong>{t('errorsCard.oomCountLast24h')}</strong> {workload.oomCountLast24h}</Text>
          <Text><strong>{t('errorsCard.oomLastTimestamp')}</strong> {workload.oomLastTimestamp}</Text>
          <Text><strong>{t('errorsCard.workloadErrors')}</strong> {workload.workloadErrors}</Text>
          <Text><strong>{t('errorsCard.hpaStatusWarnings')}</strong> {workload.hpaStatusWarnings}</Text>
        </Flex>
      </CardBody>
    </Card>
  );
};


const NetworkUsageTable = ({ networkUsage }: { networkUsage: NetworkUsage[] }) => {
  const { t } = useTranslationRef(scaleopsTranslationRef);
  const networkColumns: TableColumn<NetworkUsage>[] = useMemo(
    () => [
      { title: t('networkTable.name'), field: 'Name' },
      { title: t('networkTable.namespace'), field: 'Namespace' },
      { title: t('networkTable.workloadType'), field: 'WorkloadType' },
      { title: t('networkTable.totalCost'), field: 'totalCost.total', render: rowData => formatCost(t, rowData.totalCost.total) },
      { title: t('networkTable.egressCost'), field: 'totalCost.egress', render: rowData => formatCost(t, rowData.totalCost.egress) },
      { title: t('networkTable.ingressCost'), field: 'totalCost.ingress', render: rowData => formatCost(t, rowData.totalCost.ingress) },
      { title: t('networkTable.totalTraffic'), field: 'totalTraffic.total', render: rowData => formatBytes(t, rowData.totalTraffic.total) },
      { title: t('networkTable.egressTraffic'), field: 'totalTraffic.egress', render: rowData => formatBytes(t, rowData.totalTraffic.egress) },
      { title: t('networkTable.ingressTraffic'), field: 'totalTraffic.ingress', render: rowData => formatBytes(t, rowData.totalTraffic.ingress) },
    ],
    [t],
  );
  return (
    <Table
      title={t('networkTable.title')}
      options={{ search: false, paging: false }}
      columns={networkColumns}
      data={networkUsage}
    />
  );
};

export const ScaleOpsDashboard = () => {
  const configApi = useApi(coreApis.config);
  const identityApi = useApi(coreApis.identity);
  const { t } = useTranslationRef(scaleopsTranslationRef);
  const { entity } = useEntity();
  const [workloads, setWorkloads] = useState<Workload[]>([]);
  const [selectedWorkload, setSelectedWorkload] = useState<Workload | null>(null);
  const [aggregatedWorkload, setAggregatedWorkload] = useState<AggregatedWorkload | null>(null);
  const [networkUsage, setNetworkUsage] = useState<NetworkUsage[]>([]);
  const [networkCostEnabled, setNetworkCostEnabled] = useState(false);

  const linkToDashboard = configApi.getOptionalBoolean('scaleops.linkToDashboard');
  const baseUrl = configApi.getOptionalString('scaleops.baseUrl');

  const columns: TableColumn<Workload>[] = [
    { title: t('workloadsTable.clusterName'), field: 'clusterName' },
    { title: t('workloadsTable.namespace'), field: 'namespace' },
    { title: t('workloadsTable.workloadName'), field: 'workloadName' },
    { title: t('workloadsTable.type'), field: 'type' },
    ...(linkToDashboard ? [{
      title: t('workloadsTable.dashboardLink'),
      field: 'dashboardLink',
      render: (rowData: Workload) => {
        const labelSelector = entity.metadata.annotations?.['backstage.io/kubernetes-label-selector'];
        const labelsQuery = labelSelector ? labelSelector.split(',').map((label: string) => `labels=${encodeURIComponent(label)}`).join('&') : '';
        const dashboardUrl = `${baseUrl}/cost-report/compute?searchTerms=${rowData.workloadName}&selectedTable=Workloads&groupByCluster=0&groupByNamespace=0&logicalLabel=AND&${labelsQuery}`;
        return <a href={dashboardUrl} target="_blank" rel="noopener noreferrer">{t('workloadsTable.viewDashboard')}</a>;
      }
    }] : [])
  ];

  // Note: Authentication is now handled by the backend plugin
  // No need for frontend authentication logic

  useEffect(() => {
    const fetchWorkloads = async () => {
      const labelSelector = entity.metadata.annotations?.['backstage.io/kubernetes-label-selector'];
      if (!labelSelector) return;
    
      const token = await identityApi.getCredentials(); 
      
      if (!token.token) {
        // eslint-disable-next-line no-console
        console.error('No Backstage token available');
        return;
      }
      
      const backendUrl = configApi.getString('backend.baseUrl');
      const baseURL = `${backendUrl}/api/scaleops`;

      const response = await fetch(`${baseURL}/api/api/v1/dashboard/byNamespace?multiCluster=true&logicalLabel=AND`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json', 
          'Authorization': `Bearer ${token.token}` 
        },
        body: JSON.stringify({ label: labelSelector.split(',') }),
      });

      if (!response.ok) {
        // eslint-disable-next-line no-console
        console.error(`ScaleOps workloads request failed: ${response.status} ${response.statusText}`);
        return;
      }

      const data = await response.json();
      if (!data.workloads || !Array.isArray(data.workloads) || data.workloads.length === 0) {
        setWorkloads([]);
        return;
      }
      const workloadsData = data.workloads.map((w: any) => ({
        id: w.id,
        clusterName: w.clusterName ?? 'N/A',
        namespace: w.namespace ?? 'N/A',
        workloadName: w.workloadName ?? 'N/A',
        type: w.type ?? 'N/A',
        policyName: w.policyName ?? 'N/A',
        auto: w.auto ?? 'N/A',
        overridden: w.overridden ?? false,
        shouldBinPack: w.shouldBinPack ?? false,
        rolloutPolicyValue: w.rollingStrategyDetails?.rolloutPolicyValue ?? 'N/A',
        cpuRequests: w.cpuRequests ?? 0,
        memRequests: w.memRequests ?? 0,
        priorityClassName: w.priorityClassName ?? 'N/A',
        replicas: w.replicas ?? 0,
        hasGPU: w.hasGPU ?? false,
        hasHpa: w.hasHpa ?? false,
        cpuRecommended: w.cpuRecommended ?? 0,
        memRecommended: w.memRecommended ?? 0,
        isUnderProvisioned: w.isUnderProvisioned ?? false,
        isOverProvisioned: w.isOverProvisioned ?? false,
        savingsAvailable: w.savingsAvailable ?? 0,
        activeSavings: w.activeSavings ?? 0,
        overallAvailableSavings: w.overallAvailableSavings ?? 0,
        oomCountLast24h: w.oomCountLast24h ?? 0,
        oomLastTimestamp: w.oomLastTimestamp ?? 'N/A',
        workloadErrors: w.workloadErrors ?? 'N/A',
        hpaStatusWarnings: w.hpaStatusWarnings ?? 'N/A',
      }));

      setWorkloads(workloadsData);
      setSelectedWorkload(workloadsData[0]);
    };

    fetchWorkloads();
  }, [configApi, entity, identityApi]);

  useEffect(() => {
    if (!selectedWorkload) return;

    const fetchAggregatedWorkload = async () => {
      const labelSelector = entity.metadata.annotations?.['backstage.io/kubernetes-label-selector'];
      if (!labelSelector) return;

      const token = await identityApi.getCredentials(); 
      
      if (!token.token) {
        // eslint-disable-next-line no-console
        console.error('No Backstage token available');
        return;
      }

      const backendUrl = configApi.getString('backend.baseUrl');
      const baseURL = `${backendUrl}/api/scaleops`;

      const response = await fetch(`${baseURL}/api/detailedCostReport/getWorkloads?multiCluster=true&range=7d`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json', 
          'X-Scaleops-Cluster': selectedWorkload.clusterName, 
          Authorization: `Bearer ${token.token}` 
        },
        body: JSON.stringify({
          clusterFilters: [selectedWorkload.clusterName],
          namespaces: [selectedWorkload.namespace],
          workloadTypes: [selectedWorkload.type],
          labels: labelSelector.split(','),
        }),
      });

      if (!response.ok) {
        // eslint-disable-next-line no-console
        console.error(`ScaleOps cost report request failed: ${response.status} ${response.statusText}`);
        return;
      }

      const data = await response.json();
      const aggregatedWorkloadData = data.aggregatedWorkloads.find((w: any) => w.id.toLowerCase() === selectedWorkload.id.toLowerCase());
      setAggregatedWorkload(aggregatedWorkloadData);
    };

    fetchAggregatedWorkload();
  }, [selectedWorkload, configApi, entity, identityApi]);

  useEffect(() => {
    const checkNetworkCostEnabled = async () => {
      const token = await identityApi.getCredentials(); 
      
      if (!token.token) {
        // eslint-disable-next-line no-console
        console.error('No Backstage token available');
        return;
      }

      const backendUrl = configApi.getString('backend.baseUrl');
      const baseURL = `${backendUrl}/api/scaleops`;

      const response = await fetch(`${baseURL}/api/api/v1/networkCost/networkCostEnabled?multiCluster=true`, {
        method: 'GET',
        headers: { 
          'Content-Type': 'application/json', 
          Authorization: `Bearer ${token.token}` 
        },
      });

      if (!response.ok) {
        // eslint-disable-next-line no-console
        console.error(`ScaleOps network cost check failed: ${response.status} ${response.statusText}`);
        return;
      }

      const data = await response.json();
      if (selectedWorkload && data.networkCostEnabled[selectedWorkload.clusterName]) {
        setNetworkCostEnabled(true);
      } else {
        setNetworkCostEnabled(false);
      }
    };

    checkNetworkCostEnabled();
  }, [selectedWorkload, configApi, identityApi]);

  useEffect(() => {
    if (!selectedWorkload || !networkCostEnabled) return;

    const fetchNetworkUsage = async () => {
      const token = await identityApi.getCredentials(); 
      
      if (!token.token) {
        // eslint-disable-next-line no-console
        console.error('No Backstage token available');
        return;
      }

      const backendUrl = configApi.getString('backend.baseUrl');
      const baseURL = `${backendUrl}/api/scaleops`;

      const now = Date.now();
      const from = now - 24 * 60 * 60 * 1000; // 24 hours ago
      const to = now;
      const response = await fetch(`${baseURL}/api/api/v1/workload-network?name=${selectedWorkload.workloadName}&namespace=${selectedWorkload.namespace}&workloadType=${selectedWorkload.type}&from=${from}&to=${to}`, {
        method: 'GET',
        headers: { 
          'Content-Type': 'application/json', 
          'X-Scaleops-Cluster': selectedWorkload.clusterName, 
          Authorization: `Bearer ${token.token}` 
        },
      });

      if (!response.ok) {
        // eslint-disable-next-line no-console
        console.error(`ScaleOps network usage request failed: ${response.status} ${response.statusText}`);
        return;
      }

      const data = await response.json();
      setNetworkUsage(data.destinations);
    };

    fetchNetworkUsage();
  }, [selectedWorkload, networkCostEnabled, configApi, identityApi]);

  return (
    <>
      <Table
        title={t('workloadsTable.title')}
        options={{
          search: false,
          paging: false,
          rowStyle: (rowData: Workload) => ({
            backgroundColor: selectedWorkload && selectedWorkload.id === rowData.id ? 'var(--bui-bg-neutral-2)' : 'var(--bui-bg-app)',
            color: 'var(--bui-fg-primary)',
          }),
          headerStyle: {
            backgroundColor: 'var(--bui-bg-app)',
            color: 'var(--bui-fg-primary)',
          },
        }}
        columns={columns}
        data={workloads}
        onRowClick={(_, rowData) => rowData && setSelectedWorkload(rowData)}
      />
      <Box mt="5">
        {selectedWorkload && (
          <Grid.Root columns="12" gap="5">
            <Grid.Item colSpan={{ xs: '12', md: '6' }}>
              <AutomationConfigCard workload={selectedWorkload} />
            </Grid.Item>
            <Grid.Item colSpan={{ xs: '12', md: '6' }}>
              <ResourceConfigCard workload={selectedWorkload} />
            </Grid.Item>
            <Grid.Item colSpan={{ xs: '12', md: '6' }}>
              <ResourceRecommendationsCard workload={selectedWorkload} />
            </Grid.Item>
            <Grid.Item colSpan={{ xs: '12', md: '6' }}>
              <PotentialSavingsCard workload={selectedWorkload} />
            </Grid.Item>
            <Grid.Item colSpan={{ xs: '12', md: '6' }}>
              <ResourceErrorsCard workload={selectedWorkload} />
            </Grid.Item>
            {aggregatedWorkload && (
              <Grid.Item colSpan={{ xs: '12', md: '6' }}>
                <CostAnalysisCard aggregatedWorkload={aggregatedWorkload} />
              </Grid.Item>
            )}
            {networkCostEnabled && networkUsage.length > 0 && (
              <Grid.Item colSpan="12">
                <NetworkUsageTable networkUsage={networkUsage} />
              </Grid.Item>
            )}
          </Grid.Root>
        )}
      </Box>
    </>
  );
};