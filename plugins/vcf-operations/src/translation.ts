import { createTranslationRef } from '@backstage/frontend-plugin-api';

/**
 * Display names of the metrics the explorer offers, keyed by message key.
 * Kept separate so the metric definitions can refer to them by key.
 */
const metricLabels = {
  usagePercent: 'Usage (%)',
  usageMhz: 'Usage (MHz)',
  readyPercent: 'Ready (%)',
  coStopPercent: 'Co-Stop (%)',
  contentionPercent: 'Contention (%)',
  consumedKb: 'Consumed (KB)',
  balloonPercent: 'Balloon (%)',
  guestUsagePercent: 'Guest Usage (%)',
  guestDemandPercent: 'Guest Demand (%)',
  swappedKb: 'Swapped (KB)',
  utilizationKb: 'Utilization (KB)',
  snapshotSpaceGb: 'Snapshot Space (GB)',
  usageGb: 'Usage (GB)',
  readLatencyMs: 'Read Latency (ms)',
  writeLatencyMs: 'Write Latency (ms)',
  readThroughputKbps: 'Read Throughput (KBps)',
  droppedTxPackets: 'Dropped Tx (Packets)',
  dataReceiveRateKbps: 'Data Receive Rate (KBps)',
  dataTransmitRateKbps: 'Data Transmit Rate (KBps)',
  usageRateKbps: 'Usage Rate (KBps)',
  healthScore: 'Health Score',
  healthBadge: 'Health Badge',
  efficiencyBadge: 'Efficiency Badge',
  riskBadge: 'Risk Badge',
  complianceBadge: 'Compliance Badge',
  availability: 'Availability',
  totalAlerts: 'Total Alerts',
  criticalAlerts: 'Critical Alerts',
  warningAlerts: 'Warning Alerts',
  infoAlerts: 'Info Alerts',
  energyConsumedWh: 'Energy Consumed (Wh)',
  numberOfCpus: 'Number of CPUs',
  effectiveUsageMhz: 'Effective Usage (MHz)',
  effectiveConsumedKb: 'Effective Consumed (KB)',
  configurationStatus: 'Configuration Status',
  totalNumberOfPods: 'Total Number of Pods',
  numberOfRunningVms: 'Number of Running VMs',
  totalNumberOfVms: 'Total Number of VMs',
  immediateAlerts: 'Immediate Alerts',
  selfAlertCount: 'Self Alert Count',
  childAllMetrics: 'Child All Metrics',
  allMetrics: 'All Metrics',
  totalAlertCount: 'Total Alert Count',
  totalAlarms: 'Total Alarms',
  mtdAdditionalCost: 'MTD Additional Cost',
  mtdCpuCost: 'MTD CPU Cost',
  mtdMemoryCost: 'MTD Memory Cost',
  mtdStorageCost: 'MTD Storage Cost',
  mtdTotalCost: 'MTD Total Cost',
  totalAdditionalCost: 'Total Additional Cost',
  totalCpuCost: 'Total CPU Cost',
  totalMemoryCost: 'Total Memory Cost',
  storageCost: 'Storage Cost',
  cpuReservation: 'CPU Reservation',
  cpuUsageMhz: 'CPU Usage (MHz)',
  memoryReservation: 'Memory Reservation',
  memoryUsagePercent: 'Memory Usage (%)',
  totalDiskUsage: 'Total Disk Usage',
  additionalPrice: 'Additional Price',
  cpuPrice: 'CPU Price',
  memoryPrice: 'Memory Price',
  mtdAdditionalPrice: 'MTD Additional Price',
  mtdCpuPrice: 'MTD CPU Price',
  mtdMemoryPrice: 'MTD Memory Price',
  mtdStoragePrice: 'MTD Storage Price',
  mtdTotalPrice: 'MTD Total Price',
  storagePrice: 'Storage Price',
  totalPrice: 'Total Price',
  workloadBadge: 'Workload Badge',
  capacityRemainingPercent: 'Capacity Remaining (%)',
  cpuCapacityRemaining: 'CPU Capacity Remaining',
  cpuRecommendedSize: 'CPU Recommended Size',
  cpuTimeRemaining: 'CPU Time Remaining',
  memoryCapacityRemaining: 'Memory Capacity Remaining',
  memoryRecommendedSize: 'Memory Recommended Size',
  memoryTimeRemaining: 'Memory Time Remaining',
  overallTimeRemaining: 'Overall Time Remaining',
  capacityContentionPercent: 'Capacity Contention (%)',
  demandMhz: 'Demand (MHz)',
  dynamicEntitlement: 'Dynamic Entitlement',
  effectiveLimit: 'Effective Limit',
  estimatedEntitlement: 'Estimated Entitlement',
  reservationUsed: 'Reservation Used',
  cpuWorkload: 'CPU Workload',
  hostContentionPercent: 'Host Contention (%)',
  grantedKb: 'Granted (KB)',
  activeKb: 'Active (KB)',
  guestDemandKb: 'Guest Demand (KB)',
  sharedKb: 'Shared (KB)',
  swapInRateKbps: 'Swap In Rate (KBps)',
  swapOutRateKbps: 'Swap Out Rate (KBps)',
  guestProvisionedKb: 'Guest Provisioned (KB)',
  overheadKb: 'Overhead (KB)',
  memoryWorkload: 'Memory Workload',
  numberOfVmTemplates: 'Number of VM Templates',
  effectiveCpuUsageMhz: 'Effective CPU Usage (MHz)',
  memoryConsumedKb: 'Memory Consumed (KB)',
  cpuUsagePercent: 'CPU Usage (%)',
  networkUsageKbps: 'Network Usage (KBps)',
} as const;

/** Display names of the metric categories, keyed by message key. */
const metricCategories = {
  cpuMetrics: 'CPU Metrics',
  memoryMetrics: 'Memory Metrics',
  storageMetrics: 'Storage Metrics',
  networkMetrics: 'Network Metrics',
  systemHealth: 'System Health',
  alertsAndMonitoring: 'Alerts & Monitoring',
  powerAndEnvironment: 'Power & Environment',
  systemHealthAndCompliance: 'System Health & Compliance',
  hardwareConfiguration: 'Hardware Configuration',
  configurationAndStatus: 'Configuration & Status',
  podsAndVirtualMachines: 'Pods & Virtual Machines',
  systemAttributesAndAlerts: 'System Attributes & Alerts',
  costMetrics: 'Cost Metrics',
  resourceUsage: 'Resource Usage',
  meteringAndBilling: 'Metering & Billing',
  capacityAnalytics: 'Capacity Analytics',
  virtualMachineSummary: 'Virtual Machine Summary',
} as const;

/** A message key of a metric display name. */
export type MetricLabelKey = keyof typeof metricLabels;

/** A message key of a metric category display name. */
export type MetricCategoryKey = keyof typeof metricCategories;

/**
 * Translation messages for the VCF Operations plugin.
 *
 * @public
 */
export const vcfOperationsTranslationRef = createTranslationRef({
  id: 'vcf-operations',
  messages: {
    entityContent: {
      title: 'VCF Operations',
    },
    explorer: {
      title: 'VCF Operations Metrics: {{name}}',
      resourceSummary: '{{adapterKind}} | {{resourceKind}} | ID: {{id}}',
      detectingResource: 'Detecting VCF Operations resource...',
      detectionFailed: 'Failed to detect VCF Operations resource',
      loadingMetrics: 'Loading metrics data...',
      metricsLoadAutomatically:
        'Metrics will load automatically when you select them.',
      selectMetricsHint:
        'Select metrics from the left panel to view their data.',
      chartResource: 'Resource: {{name}}',
      noDataForMetric: 'No data available for this metric',
    },
    instanceSelection: {
      title: 'Select a VCF Operations Instance',
      description:
        'Multiple VCF Operations instances are available. Please select one to view metrics:',
      noMatchNote:
        'Note: Could not automatically match VCF Automation instance "{{instance}}" to a VCF Operations instance. Check that the instance is listed in the relatedVCFAInstances configuration.',
    },
    accessDenied: {
      title: 'Access Denied',
      contactAdministrator:
        'Please contact your administrator to request access to VCF Operations metrics.',
    },
    controls: {
      instanceLabel: 'Instance',
      timeRangeLabel: 'Time Range',
      aggregationLabel: 'Aggregation',
      autoRefresh: 'Auto-refresh (30s)',
      refreshNow: 'Refresh Now',
      startTime: 'Start Time',
      endTime: 'End Time',
    },
    timeRanges: {
      lastHour: 'Last Hour',
      last6Hours: 'Last 6 Hours',
      last24Hours: 'Last 24 Hours',
      last7Days: 'Last 7 Days',
      last30Days: 'Last 30 Days',
      custom: 'Custom',
    },
    aggregations: {
      average: 'Average',
      minimum: 'Minimum',
      maximum: 'Maximum',
      sum: 'Sum',
      latest: 'Latest',
    },
    metricsPanel: {
      title: 'Available Metrics',
      selectedCount: '{{selected}} of {{total}} selected',
      selectAll: 'Select All',
      clearAll: 'Clear All',
      expandCategory: 'Expand category',
      collapseCategory: 'Collapse category',
      categoryTitle: '{{category}} ({{selected}}/{{total}})',
    },
    metricCategories,
    metricLabels,
    detection: {
      noNamespaceResource:
        'No VCF Operations resource found for namespace URN: {{urn}}. Make sure the namespace exists in VCF Operations and the URN matches exactly.',
      namespaceSearchError:
        'Error searching for namespace in VCF Operations: {{error}}',
      vmNameExtractionFailed:
        'Could not extract VM name from "Open Remote Console" link: {{url}}',
      remoteConsoleLinkMissing:
        'No "Open Remote Console" link found in entity metadata. Non-standalone VMs require this link to extract the VM name.',
      noVmResource:
        'No VCF Operations resource found with name: {{name}}. Make sure the VM exists in VCF Operations and the name matches exactly.',
      vmSearchError: 'Error searching for VM in VCF Operations: {{error}}',
      noSupervisorNamespaceResource:
        'No VCF Operations resource found for supervisor namespace: {{name}}. Make sure the namespace exists in VCF Operations and the name matches exactly.',
      supervisorNamespaceSearchError:
        'Error searching for supervisor namespace in VCF Operations: {{error}}',
      morefAnnotationMissing:
        'No moref ID annotation found. Cloud.vSphere.Machine components require the "terasky.backstage.io/vcf-automation-vm-moref-id" annotation.',
      noMoidResource:
        'No VCF Operations resource found with MOID: {{moid}}. Make sure the VM exists in VCF Operations and the MOID matches exactly.',
      moidSearchError:
        'Error searching for VM by MOID in VCF Operations: {{error}}',
      noClusterResource:
        'No VCF Operations resource found for cluster: {{name}}. Make sure the cluster exists in VCF Operations and the name matches exactly.',
      clusterSearchError:
        'Error searching for cluster in VCF Operations: {{error}}',
      noProjectResource:
        'No VCF Operations resource found for project: {{name}}. Make sure the project exists in VCF Operations and the name matches exactly.',
      projectSearchError:
        'Error searching for project in VCF Operations: {{error}}',
      noMapping:
        'No direct VCF Operations resource mapping found for this entity type ({{kind}}:{{type}}).',
      unexpectedError:
        'Unexpected error during resource detection: {{error}}',
    },
    notImplemented: {
      title: 'VCF Operations Metrics - Coming Soon',
      description:
        'Metrics support for {{entityType}} is currently being developed and will be available in an upcoming release.',
      descriptionWithKind:
        'Metrics support for {{entityType}} of kind {{entityKind}} is currently being developed and will be available in an upcoming release.',
      featureInDevelopment: 'Feature In Development',
      comingSoon: 'Coming Soon',
      deploymentReason:
        'Deployment metrics support is currently being developed and will be available in an upcoming release.',
      kindReason:
        'Support for {{kind}} resources is currently being developed and will be available in an upcoming release.',
    },
    metricChart: {
      noData: 'No data available',
    },
  },
});
