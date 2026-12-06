import { useState, useEffect, useCallback } from 'react';
import {
  Alert,
  Box,
  Button,
  ButtonIcon,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Flex,
  Select,
  Text,
} from '@backstage/ui';
import { Progress } from '@backstage/core-components';
import { RiArrowDownSLine, RiArrowRightSLine } from '@remixicon/react';
import {
  TranslationFunction,
  useApi,
  useTranslationRef,
} from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { vcfOperationsApiRef, MetricData, Resource, VcfOperationsApiError, VcfOperationsInstance } from '../api/VcfOperationsClient';
import { MetricChart } from './MetricChart';
import { NotImplementedMessage } from './NotImplementedMessage';
import styles from './VCFOperationsExplorer.module.css';
import {
  MetricCategoryKey,
  MetricLabelKey,
  vcfOperationsTranslationRef,
} from '../translation';

type VcfOperationsT = TranslationFunction<typeof vcfOperationsTranslationRef.T>;

interface MetricSelection {
  key: string;
  /** Message key of the metric's display name. */
  label: MetricLabelKey;
}

interface MetricCategory {
  /** Message key of the category's display name. */
  name: MetricCategoryKey;
  metrics: MetricSelection[];
}

// Virtual Machine Metrics (kind:virtualmachine)
const VM_METRIC_CATEGORIES: MetricCategory[] = [
  {
    name: 'cpuMetrics',
    metrics: [
      { key: 'cpu|usage_average', label: 'usagePercent' },
      { key: 'cpu|usagemhz_average', label: 'usageMhz' },
      { key: 'cpu|readyPct', label: 'readyPercent' },
      { key: 'cpu|costopPct', label: 'coStopPercent' },
      { key: 'cpu|capacity_contentionPct', label: 'contentionPercent' },
    ],
  },
  {
    name: 'memoryMetrics',
    metrics: [
      { key: 'mem|consumed_average', label: 'consumedKb' },
      { key: 'mem|balloonPct', label: 'balloonPercent' },
      { key: 'mem|host_contentionPct', label: 'contentionPercent' },
      { key: 'mem|guest_usage', label: 'guestUsagePercent' },
      { key: 'mem|guest_demand', label: 'guestDemandPercent' },
      { key: 'mem|swapped_average', label: 'swappedKb' },
      { key: 'mem|usage_average', label: 'usagePercent' },
      { key: 'mem|vmMemoryDemand', label: 'utilizationKb' },
    ],
  },
  {
    name: 'storageMetrics',
    metrics: [
      { key: 'diskspace|snapshot', label: 'snapshotSpaceGb' },
      { key: 'diskspace|usageWithoutOverhead', label: 'usageGb' },
      { key: 'storage|totalReadLatency_average', label: 'readLatencyMs' },
      { key: 'storage|totalWriteLatency_average', label: 'writeLatencyMs' },
      { key: 'virtualDisk|read_average', label: 'readThroughputKbps' },
    ],
  },
  {
    name: 'networkMetrics',
    metrics: [
      { key: 'net|droppedTx_summation', label: 'droppedTxPackets' },
      { key: 'net|received_average', label: 'dataReceiveRateKbps' },
      { key: 'net|transmitted_average', label: 'dataTransmitRateKbps' },
      { key: 'net|usage_average', label: 'usageRateKbps' },
    ],
  },
  {
    name: 'systemHealth',
    metrics: [
      { key: 'System Attributes|health', label: 'healthScore' },
      { key: 'badge|health', label: 'healthBadge' },
      { key: 'badge|efficiency', label: 'efficiencyBadge' },
      { key: 'badge|risk', label: 'riskBadge' },
      { key: 'badge|compliance', label: 'complianceBadge' },
      { key: 'System Attributes|availability', label: 'availability' },
    ],
  },
  {
    name: 'alertsAndMonitoring',
    metrics: [
      { key: 'System Attributes|total_alert_count', label: 'totalAlerts' },
      { key: 'System Attributes|alert_count_critical', label: 'criticalAlerts' },
      { key: 'System Attributes|alert_count_warning', label: 'warningAlerts' },
      { key: 'System Attributes|alert_count_info', label: 'infoAlerts' },
    ],
  },
  {
    name: 'powerAndEnvironment',
    metrics: [
      { key: 'power|energy_summation_sum', label: 'energyConsumedWh' },
    ],
  },
];

// Supervisor Namespace Metrics (kind:supervisornamespace)
const SUPERVISOR_NAMESPACE_METRIC_CATEGORIES: MetricCategory[] = [
  {
    name: 'systemHealthAndCompliance',
    metrics: [
      { key: 'badge|compliance', label: 'complianceBadge' },
      { key: 'badge|efficiency', label: 'efficiencyBadge' },
      { key: 'badge|health', label: 'healthBadge' },
      { key: 'badge|risk', label: 'riskBadge' },
      { key: 'System Attributes|health', label: 'healthScore' },
      { key: 'System Attributes|availability', label: 'availability' },
    ],
  },
  {
    name: 'hardwareConfiguration',
    metrics: [
      { key: 'config|hardware|num_Cpu', label: 'numberOfCpus' },
    ],
  },
  {
    name: 'cpuMetrics',
    metrics: [
      { key: 'cpu|effective_usagemhz_average', label: 'effectiveUsageMhz' },
      { key: 'cpu|usagemhz_average', label: 'usageMhz' },
    ],
  },
  {
    name: 'memoryMetrics',
    metrics: [
      { key: 'mem|consumed_average', label: 'consumedKb' },
      { key: 'mem|effective_consumed_average', label: 'effectiveConsumedKb' },
    ],
  },
  {
    name: 'configurationAndStatus',
    metrics: [
      { key: 'summary|configStatus', label: 'configurationStatus' },
    ],
  },
  {
    name: 'podsAndVirtualMachines',
    metrics: [
      { key: 'summary|total_number_pods', label: 'totalNumberOfPods' },
      { key: 'summary|number_running_vms', label: 'numberOfRunningVms' },
      { key: 'summary|total_number_vms', label: 'totalNumberOfVms' },
    ],
  },
  {
    name: 'systemAttributesAndAlerts',
    metrics: [
      { key: 'System Attributes|alert_count_critical', label: 'criticalAlerts' },
      { key: 'System Attributes|alert_count_immediate', label: 'immediateAlerts' },
      { key: 'System Attributes|alert_count_info', label: 'infoAlerts' },
      { key: 'System Attributes|alert_count_warning', label: 'warningAlerts' },
      { key: 'System Attributes|self_alert_count', label: 'selfAlertCount' },
      { key: 'System Attributes|child_all_metrics', label: 'childAllMetrics' },
      { key: 'System Attributes|all_metrics', label: 'allMetrics' },
      { key: 'System Attributes|total_alert_count', label: 'totalAlertCount' },
      { key: 'System Attributes|total_alarms', label: 'totalAlarms' },
    ],
  },
];

// VCF Automation Project Metrics (entityType === 'vcf-automation-project')
const PROJECT_METRIC_CATEGORIES: MetricCategory[] = [
  {
    name: 'systemHealthAndCompliance',
    metrics: [
      { key: 'badge|compliance', label: 'complianceBadge' },
      { key: 'badge|efficiency', label: 'efficiencyBadge' },
      { key: 'badge|health', label: 'healthBadge' },
      { key: 'badge|risk', label: 'riskBadge' },
      { key: 'System Attributes|health', label: 'healthScore' },
      { key: 'System Attributes|availability', label: 'availability' },
    ],
  },
  {
    name: 'costMetrics',
    metrics: [
      { key: 'cost|aggregatedMtdAdditionalCost', label: 'mtdAdditionalCost' },
      { key: 'cost|aggregatedMtdCpuCost', label: 'mtdCpuCost' },
      { key: 'cost|aggregatedMtdMemoryCost', label: 'mtdMemoryCost' },
      { key: 'cost|aggregatedMtdStorageCost', label: 'mtdStorageCost' },
      { key: 'cost|aggregatedMtdTotalCost', label: 'mtdTotalCost' },
      { key: 'cost|totalAdditionalCost', label: 'totalAdditionalCost' },
      { key: 'cost|totalCpuCost', label: 'totalCpuCost' },
      { key: 'cost|totalMemoryCost', label: 'totalMemoryCost' },
      { key: 'cost|storageCost', label: 'storageCost' },
    ],
  },
  {
    name: 'resourceUsage',
    metrics: [
      { key: 'cpu|reservation', label: 'cpuReservation' },
      { key: 'cpu|usagemhz_average', label: 'cpuUsageMhz' },
      { key: 'mem|reservation', label: 'memoryReservation' },
      { key: 'mem|usage_average', label: 'memoryUsagePercent' },
      { key: 'diskspace|total_usage', label: 'totalDiskUsage' },
    ],
  },
  {
    name: 'systemAttributesAndAlerts',
    metrics: [
      { key: 'System Attributes|alert_count_immediate', label: 'immediateAlerts' },
      { key: 'System Attributes|alert_count_info', label: 'infoAlerts' },
      { key: 'System Attributes|alert_count_warning', label: 'warningAlerts' },
      { key: 'System Attributes|child_all_metrics', label: 'childAllMetrics' },
      { key: 'System Attributes|self_alert_count', label: 'selfAlertCount' },
      { key: 'System Attributes|all_metrics', label: 'allMetrics' },
      { key: 'System Attributes|total_alert_count', label: 'totalAlertCount' },
      { key: 'System Attributes|total_alarms', label: 'totalAlarms' },
    ],
  },
  {
    name: 'meteringAndBilling',
    metrics: [
      { key: 'summary|metering|additional', label: 'additionalPrice' },
      { key: 'summary|metering|cpu', label: 'cpuPrice' },
      { key: 'summary|metering|memory', label: 'memoryPrice' },
      { key: 'summary|metering|additionalMtd', label: 'mtdAdditionalPrice' },
      { key: 'summary|metering|cpuMtd', label: 'mtdCpuPrice' },
      { key: 'summary|metering|memoryMtd', label: 'mtdMemoryPrice' },
      { key: 'summary|metering|storageMtd', label: 'mtdStoragePrice' },
      { key: 'summary|metering|valueMtd', label: 'mtdTotalPrice' },
      { key: 'summary|metering|storage', label: 'storagePrice' },
      { key: 'summary|metering|value', label: 'totalPrice' },
    ],
  },
];

// Cluster Metrics (kind:cluster)
const CLUSTER_METRIC_CATEGORIES: MetricCategory[] = [
  {
    name: 'systemHealthAndCompliance',
    metrics: [
      { key: 'badge|compliance', label: 'complianceBadge' },
      { key: 'badge|efficiency', label: 'efficiencyBadge' },
      { key: 'badge|health', label: 'healthBadge' },
      { key: 'badge|risk', label: 'riskBadge' },
      { key: 'badge|workload', label: 'workloadBadge' },
    ],
  },
  {
    name: 'capacityAnalytics',
    metrics: [
      { key: 'OnlineCapacityAnalytics|capacityRemainingPercentage', label: 'capacityRemainingPercent' },
      { key: 'OnlineCapacityAnalytics|cpu|capacityRemaining', label: 'cpuCapacityRemaining' },
      { key: 'OnlineCapacityAnalytics|cpu|recommendedSize', label: 'cpuRecommendedSize' },
      { key: 'OnlineCapacityAnalytics|cpu|timeRemaining', label: 'cpuTimeRemaining' },
      { key: 'OnlineCapacityAnalytics|mem|capacityRemaining', label: 'memoryCapacityRemaining' },
      { key: 'OnlineCapacityAnalytics|mem|recommendedSize', label: 'memoryRecommendedSize' },
      { key: 'OnlineCapacityAnalytics|mem|timeRemaining', label: 'memoryTimeRemaining' },
      { key: 'OnlineCapacityAnalytics|timeRemaining', label: 'overallTimeRemaining' },
    ],
  },
  {
    name: 'cpuMetrics',
    metrics: [
      { key: 'cpu|capacity_contentionPct', label: 'capacityContentionPercent' },
      { key: 'cpu|demandmhz', label: 'demandMhz' },
      { key: 'cpu|dynamic_entitlement', label: 'dynamicEntitlement' },
      { key: 'cpu|effective_limit', label: 'effectiveLimit' },
      { key: 'cpu|estimated_entitlement', label: 'estimatedEntitlement' },
      { key: 'cpu|reservation_used', label: 'reservationUsed' },
      { key: 'cpu|usagemhz_average', label: 'usageMhz' },
      { key: 'cpu|workload', label: 'cpuWorkload' },
    ],
  },
  {
    name: 'memoryMetrics',
    metrics: [
      { key: 'mem|consumed_average', label: 'consumedKb' },
      { key: 'mem|host_contentionPct', label: 'hostContentionPercent' },
      { key: 'mem|dynamic_entitlement', label: 'dynamicEntitlement' },
      { key: 'mem|effective_limit', label: 'effectiveLimit' },
      { key: 'mem|granted_average', label: 'grantedKb' },
      { key: 'mem|active_average', label: 'activeKb' },
      { key: 'mem|guest_demand', label: 'guestDemandKb' },
      { key: 'mem|guest_usage', label: 'guestUsagePercent' },
      { key: 'mem|reservation_used', label: 'reservationUsed' },
      { key: 'mem|shared_average', label: 'sharedKb' },
      { key: 'mem|swapinRate_average', label: 'swapInRateKbps' },
      { key: 'mem|swapoutRate_average', label: 'swapOutRateKbps' },
      { key: 'mem|guest_provisioned', label: 'guestProvisionedKb' },
      { key: 'mem|usage_average', label: 'usagePercent' },
      { key: 'mem|overhead_average', label: 'overheadKb' },
      { key: 'mem|workload', label: 'memoryWorkload' },
    ],
  },
  {
    name: 'virtualMachineSummary',
    metrics: [
      { key: 'summary|number_running_vms', label: 'numberOfRunningVms' },
      { key: 'summary|number_vm_templates', label: 'numberOfVmTemplates' },
      { key: 'summary|total_number_vms', label: 'totalNumberOfVms' },
    ],
  },
];

// Helper function to get metric categories based on resource kind
const getMetricCategoriesForKind = (entityType?: string, tags?: string[]): MetricCategory[] => {
  if (entityType === 'CCI.Supervisor.Namespace') {
    return SUPERVISOR_NAMESPACE_METRIC_CATEGORIES;
  }
  if (entityType === 'vcf-automation-project') {
    return PROJECT_METRIC_CATEGORIES;
  }
  if (tags?.includes('kind:cluster')) {
    return CLUSTER_METRIC_CATEGORIES;
  }
  // VM metrics for Cloud.vSphere.Machine, kind:virtualmachine, and other resource types
  if (entityType === 'Cloud.vSphere.Machine' || tags?.includes('kind:virtualmachine')) {
    return VM_METRIC_CATEGORIES;
  }
  // Default to VM metrics for other resource types
  return VM_METRIC_CATEGORIES;
};

// Helper function to get all metrics for a given set of categories
const getAllMetricsFromCategories = (categories: MetricCategory[]): MetricSelection[] => {
  return categories.flatMap(category => category.metrics);
};

const TIME_RANGES = [
  { label: 'lastHour', hours: 1 },
  { label: 'last6Hours', hours: 6 },
  { label: 'last24Hours', hours: 24 },
  { label: 'last7Days', hours: 168 },
  { label: 'last30Days', hours: 720 },
  { label: 'custom', hours: -1 },
] as const;

interface ResourceDetectionResult {
  found: boolean;
  resource?: Resource;
  /** Builds the error message, translated at render time. */
  error?: (t: VcfOperationsT) => string;
  permissionError?: boolean;
  notImplemented?: {
    entityType: string;
    entityKind?: string;
    /** Builds the reason, translated at render time. */
    reason: (t: VcfOperationsT) => string;
  };
}

// Helper function to check if an error is a permission error
const isPermissionError = (error: unknown): boolean => {
  return error instanceof VcfOperationsApiError && error.status === 403;
};

// Helper function to extract error message from any error type
const getErrorMessage = (error: unknown): string => {
  if (error instanceof VcfOperationsApiError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
};

export const VCFOperationsExplorer = () => {
  const vcfOperationsApi = useApi(vcfOperationsApiRef);
  const { entity } = useEntity();
  const { t } = useTranslationRef(vcfOperationsTranslationRef);

  // Get entity type and tags to determine resource kind
  const entityType = entity.spec?.type as string;
  const entityTags = entity.metadata.tags || [];
  
  // Get appropriate metric categories based on resource kind
  const currentMetricCategories = getMetricCategoriesForKind(entityType, entityTags);
  const allMetrics = getAllMetricsFromCategories(currentMetricCategories);

  // Default selected metrics based on resource kind
  const getDefaultMetrics = (resourceType?: string, tags?: string[]): MetricSelection[] => {
    if (resourceType === 'CCI.Supervisor.Namespace') {
      return [
        { key: 'badge|health', label: 'healthBadge' },
        { key: 'badge|compliance', label: 'complianceBadge' },
        { key: 'cpu|effective_usagemhz_average', label: 'effectiveCpuUsageMhz' },
        { key: 'mem|consumed_average', label: 'memoryConsumedKb' },
      ];
    }
    if (resourceType === 'vcf-automation-project') {
      return [
        { key: 'badge|health', label: 'healthBadge' },
        { key: 'badge|compliance', label: 'complianceBadge' },
        { key: 'cost|aggregatedMtdTotalCost', label: 'mtdTotalCost' },
        { key: 'cpu|usagemhz_average', label: 'cpuUsageMhz' },
        { key: 'mem|usage_average', label: 'memoryUsagePercent' },
      ];
    }
    if (tags?.includes('kind:cluster')) {
      return [
        { key: 'mem|usage_average', label: 'memoryUsagePercent' },
        { key: 'cpu|usagemhz_average', label: 'cpuUsageMhz' },
        { key: 'OnlineCapacityAnalytics|timeRemaining', label: 'overallTimeRemaining' },
        { key: 'badge|compliance', label: 'complianceBadge' },
        { key: 'badge|efficiency', label: 'efficiencyBadge' },
        { key: 'badge|health', label: 'healthBadge' },
        { key: 'badge|risk', label: 'riskBadge' },
        { key: 'badge|workload', label: 'workloadBadge' },
      ];
    }
    // Default for Cloud.vSphere.Machine, kind:virtualmachine, and other resources
    return [
      { key: 'cpu|usage_average', label: 'cpuUsagePercent' },
      { key: 'mem|usage_average', label: 'memoryUsagePercent' },
      { key: 'net|usage_average', label: 'networkUsageKbps' },
    ];
  };

  const [selectedMetrics, setSelectedMetrics] = useState<MetricSelection[]>(getDefaultMetrics(entityType, entityTags));
  const [timeRange, setTimeRange] = useState(24); // Default to 24 hours
  const [customStartTime, setCustomStartTime] = useState('');
  const [customEndTime, setCustomEndTime] = useState('');
  const [rollUpType, setRollUpType] = useState('AVERAGE');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metricsData, setMetricsData] = useState<MetricData[]>([]);
  const [instances, setInstances] = useState<VcfOperationsInstance[]>([]);
  const [selectedInstance, setSelectedInstance] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [resourceDetection, setResourceDetection] = useState<ResourceDetectionResult>({ found: false });
  const [detectingResource, setDetectingResource] = useState(true);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());

  // Load instances
  useEffect(() => {
    const loadInstances = async () => {
      try {
        const instancesList = await vcfOperationsApi.getInstances();
        setInstances(instancesList);
        
        // Auto-select instance based on entity's VCF Automation instance
        const vcfaInstanceName = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-instance'];
        
        if (instancesList.length === 1) {
          // Only one instance available, select it
          setSelectedInstance(instancesList[0].name);
        } else if (vcfaInstanceName && instancesList.length > 1) {
          // Multiple instances available, find the matching one based on relatedVCFAInstances
          const matchedInstance = instancesList.find(instance => 
            instance.relatedVCFAInstances?.includes(vcfaInstanceName)
          );
          
          if (matchedInstance) {
            setSelectedInstance(matchedInstance.name);
          }
          // If no match found, user will need to manually select
        }
      } catch (err) {
        // Check if this is a permission error
        if (isPermissionError(err)) {
          setResourceDetection({
            found: false,
            permissionError: true,
            error: () => getErrorMessage(err),
          });
          setDetectingResource(false);
        }
        // Other errors are handled silently for instances loading
      }
    };

    loadInstances();
  }, [vcfOperationsApi, entity]);

  // Extract URN from CCI namespace endpoint URL
  const extractUrnFromEndpoint = (endpoint: string): string | null => {
    const match = endpoint.match(/urn:vcloud:namespace:[a-f0-9-]+/);
    return match ? match[0] : null;
  };

  // Detect appropriate VCF Operations resource
  useEffect(() => {
    const detectResource = async () => {
      setDetectingResource(true);
      setError(null);

      try {
        const entityKind = entity.kind;
        const detectedEntityType = entity.spec?.type as string;
        const entityTitle = entity.metadata.title || entity.metadata.name;
        const tags = entity.metadata.tags || [];

        // Check for supervisor namespace components
        const cciNamespaceEndpoint = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-cci-namespace-endpoint'];
        if (cciNamespaceEndpoint) {
          const urn = extractUrnFromEndpoint(cciNamespaceEndpoint);
          if (urn) {
            try {
              const resource = await vcfOperationsApi.findResourceByProperty(
                'summary|vcfa_ns_uuid',
                urn,
                selectedInstance || undefined,
              );
              
              if (resource) {
                setResourceDetection({ found: true, resource });
                return;
              }
              setResourceDetection({
                found: false,
                error: tr => tr('detection.noNamespaceResource', { urn }),
              });
              return;
            } catch (err) {
              setResourceDetection({
                found: false,
                error: tr => tr('detection.namespaceSearchError', { error: getErrorMessage(err) }),
                permissionError: isPermissionError(err),
              });
              return;
            }
          }
        }

        // Check for supervisor resources with kind:virtualmachine tag
        if (tags.includes('kind:virtualmachine')) {
          let resourceName = entityTitle;
          
          if (tags.includes('standalone-resource')) {
            // Handle standalone VMs - remove " (Standalone)" suffix
            resourceName = entityTitle.replace(' (Standalone)', '');
          } else {
            // Handle non-standalone VMs - extract name from "Open Remote Console" link
            const links = entity.metadata.links || [];
            const remoteConsoleLink = links.find(link => link.title === 'Open Remote Console');
            
            if (remoteConsoleLink && remoteConsoleLink.url) {
              // Extract last segment from URL (after final /)
              const urlSegments = remoteConsoleLink.url.split('/');
              const lastSegment = urlSegments[urlSegments.length - 1];
              
              if (lastSegment) {
                resourceName = lastSegment;
              } else {
                setResourceDetection({
                  found: false,
                  error: tr => tr('detection.vmNameExtractionFailed', { url: remoteConsoleLink.url }),
                });
                return;
              }
            } else {
              setResourceDetection({
                found: false,
                error: tr => tr('detection.remoteConsoleLinkMissing'),
              });
              return;
            }
          }
          
          try {
            const resource = await vcfOperationsApi.findResourceByName(
              resourceName,
              selectedInstance || undefined,
              'vm',
            );
            
            if (resource) {
              setResourceDetection({ found: true, resource });
              return;
            }
            setResourceDetection({
              found: false,
              error: tr => tr('detection.noVmResource', { name: resourceName }),
            });
            return;
          } catch (err) {
            setResourceDetection({
              found: false,
              error: tr => tr('detection.vmSearchError', { error: getErrorMessage(err) }),
              permissionError: isPermissionError(err),
            });
            return;
          }
        }

        // Check for supervisor namespace components with spec.type === 'CCI.Supervisor.Namespace'
        if (detectedEntityType === 'CCI.Supervisor.Namespace') {
          // For supervisor namespaces, try to find by title/name first
          try {
            const resource = await vcfOperationsApi.findResourceByName(
              entityTitle,
              selectedInstance || undefined,
              'supervisor-namespace',
            );
            
            if (resource) {
              setResourceDetection({ found: true, resource });
              return;
            }
            setResourceDetection({
              found: false,
              error: tr => tr('detection.noSupervisorNamespaceResource', { name: entityTitle }),
            });
            return;
          } catch (err) {
            setResourceDetection({
              found: false,
              error: tr => tr('detection.supervisorNamespaceSearchError', { error: getErrorMessage(err) }),
              permissionError: isPermissionError(err),
            });
            return;
          }
        }

        // Check for Cloud.vSphere.Machine components
        if (detectedEntityType === 'Cloud.vSphere.Machine') {
          const morefAnnotation = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-vm-moref-id'];
          
          if (!morefAnnotation) {
            setResourceDetection({
              found: false,
              error: tr => tr('detection.morefAnnotationMissing'),
            });
            return;
          }
          
          // Transform the moref value by stripping everything before and including the ":"
          // e.g., "VirtualMachine:vm-174990" -> "vm-174990"
          const moid = morefAnnotation.includes(':') 
            ? morefAnnotation.substring(morefAnnotation.indexOf(':') + 1)
            : morefAnnotation;
          
          try {
            const resource = await vcfOperationsApi.findResourceByProperty(
              'summary|MOID',
              moid,
              selectedInstance || undefined,
            );
            
            if (resource) {
              setResourceDetection({ found: true, resource });
              return;
            }
            setResourceDetection({
              found: false,
              error: tr => tr('detection.noMoidResource', { moid }),
            });
            return;
          } catch (err) {
            setResourceDetection({
              found: false,
              error: tr => tr('detection.moidSearchError', { error: getErrorMessage(err) }),
              permissionError: isPermissionError(err),
            });
            return;
          }
        }

        // Check for cluster components with kind:cluster tag
        if (tags.includes('kind:cluster')) {
          let clusterName = entityTitle;
          
          // Handle standalone clusters - remove " (Standalone)" suffix
          if (tags.includes('standalone-resource')) {
            clusterName = entityTitle.replace(' (Standalone)', '');
          }
          
          try {
            const resource = await vcfOperationsApi.findResourceByName(
              clusterName,
              selectedInstance || undefined,
              'cluster',
            );
            
            if (resource) {
              setResourceDetection({ found: true, resource });
              return;
            }
            setResourceDetection({
              found: false,
              error: tr => tr('detection.noClusterResource', { name: clusterName }),
            });
            return;
          } catch (err) {
            setResourceDetection({
              found: false,
              error: tr => tr('detection.clusterSearchError', { error: getErrorMessage(err) }),
              permissionError: isPermissionError(err),
            });
            return;
          }
        }

        // Check for VCF Automation project domains
        if (entityKind.toLowerCase() === 'domain' && detectedEntityType === 'vcf-automation-project') {
          try {
            const resource = await vcfOperationsApi.findResourceByName(
              entityTitle,
              selectedInstance || undefined,
              'project',
            );
            
            if (resource) {
              setResourceDetection({ found: true, resource });
              return;
            }
            setResourceDetection({
              found: false,
              error: tr => tr('detection.noProjectResource', { name: entityTitle }),
            });
            return;
          } catch (err) {
            setResourceDetection({
              found: false,
              error: tr => tr('detection.projectSearchError', { error: getErrorMessage(err) }),
              permissionError: isPermissionError(err),
            });
            return;
          }
        }

        // Check for deployment systems - not implemented
        if (entityKind.toLowerCase() === 'system' && detectedEntityType === 'deployment') {
          setResourceDetection({
            found: false,
            notImplemented: {
              entityType: 'Deployment',
              reason: tr => tr('notImplemented.deploymentReason'),
            },
          });
          return;
        }

        // Check for other kinds
        const otherKinds = tags.filter(tag => tag.startsWith('kind:') && !['kind:virtualmachine', 'kind:cluster'].includes(tag));
        if (otherKinds.length > 0) {
          setResourceDetection({
            found: false,
            notImplemented: {
              entityType: otherKinds[0].replace('kind:', ''),
              reason: tr => tr('notImplemented.kindReason', { kind: otherKinds[0].replace('kind:', '') }),
            },
          });
          return;
        }

        // Default: No specific mapping found
        setResourceDetection({
          found: false,
          error: tr => tr('detection.noMapping', { kind: entityKind, type: detectedEntityType }),
        });

      } catch (err) {
        setResourceDetection({
          found: false,
          error: tr => tr('detection.unexpectedError', { error: getErrorMessage(err) }),
          permissionError: isPermissionError(err),
        });
      } finally {
        setDetectingResource(false);
      }
    };

    if (selectedInstance || instances.length === 1) {
      detectResource();
    }
  }, [entity, selectedInstance, instances, vcfOperationsApi]);

  const getTimeRangeParams = useCallback(() => {
    const now = Date.now();
    let begin: number;
    let end: number = now;

    if (timeRange === -1 && customStartTime && customEndTime) {
      begin = new Date(customStartTime).getTime();
      end = new Date(customEndTime).getTime();
    } else {
      begin = now - (timeRange * 60 * 60 * 1000);
    }

    // Ensure valid time range (begin < end)
    if (begin >= end) {
      begin = end - (60 * 60 * 1000); // 1 hour before end
    }
    
    // Debug logging for troubleshooting
    if (process.env.NODE_ENV === 'development') {
      // eslint-disable-next-line no-console
      console.log('Time range params:', {
        now: new Date(now).toISOString(),
        begin: new Date(begin).toISOString(),
        end: new Date(end).toISOString(),
        timeRange,
        customStartTime,
        customEndTime,
      });
    }

    return { begin, end };
  }, [timeRange, customStartTime, customEndTime]);

  const fetchMetrics = useCallback(async () => {
    if (!resourceDetection.found || !resourceDetection.resource || selectedMetrics.length === 0) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { begin, end } = getTimeRangeParams();
      const statKeys = selectedMetrics.map(metric => metric.key);

      const data = await vcfOperationsApi.getResourceMetrics(
        resourceDetection.resource.identifier,
        statKeys,
        begin,
        end,
        rollUpType,
        selectedInstance || undefined,
      );

      setMetricsData(data.values || []);
    } catch (err) {
      setError(getErrorMessage(err));
      setMetricsData([]);
    } finally {
      setLoading(false);
    }
  }, [resourceDetection, selectedMetrics, getTimeRangeParams, rollUpType, selectedInstance, vcfOperationsApi]);

  // Auto-refresh effect
  useEffect(() => {
    if (!autoRefresh || !resourceDetection.found) return undefined;

    const interval = setInterval(fetchMetrics, 30000); // Refresh every 30 seconds
    return () => clearInterval(interval);
  }, [autoRefresh, fetchMetrics, resourceDetection.found]);

  // Automatic loading effect - load metrics whenever selections change
  useEffect(() => {
    if (resourceDetection.found && selectedMetrics.length > 0 && selectedInstance) {
      fetchMetrics();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMetrics, timeRange, rollUpType, selectedInstance, resourceDetection.found]);

  const handleMetricToggle = (metric: MetricSelection) => {
    setSelectedMetrics(prev => {
      const isSelected = prev.some(m => m.key === metric.key);
      if (isSelected) {
        return prev.filter(m => m.key !== metric.key);
      }
      return [...prev, metric];
    });
  };

  const handleSelectAll = () => {
    setSelectedMetrics([...allMetrics]);
  };

  const handleDeselectAll = () => {
    setSelectedMetrics([]);
  };

  const handleManualRefresh = () => {
    if (resourceDetection.found && selectedMetrics.length > 0 && selectedInstance) {
      fetchMetrics();
    }
  };

  const handleCategoryToggle = (category: MetricCategory) => {
    const categoryMetricKeys = category.metrics.map(m => m.key);
    const areAllCategorySelected = categoryMetricKeys.every(key => 
      selectedMetrics.some(m => m.key === key)
    );

    setSelectedMetrics(prev => {
      if (areAllCategorySelected) {
        // Deselect all metrics in this category
        return prev.filter(metric => !categoryMetricKeys.includes(metric.key));
      } 
        // Select all metrics in this category (add any that aren't already selected)
        const newMetrics = category.metrics.filter(metric => 
          !prev.some(selected => selected.key === metric.key)
        );
        return [...prev, ...newMetrics];
      
    });
  };

  const isCategorySelected = (category: MetricCategory) => {
    const categoryMetricKeys = category.metrics.map(m => m.key);
    return categoryMetricKeys.every(key => 
      selectedMetrics.some(m => m.key === key)
    );
  };

  const isCategoryPartiallySelected = (category: MetricCategory) => {
    const categoryMetricKeys = category.metrics.map(m => m.key);
    const selectedCount = categoryMetricKeys.filter(key => 
      selectedMetrics.some(m => m.key === key)
    ).length;
    return selectedCount > 0 && selectedCount < categoryMetricKeys.length;
  };

  const toggleCategoryExpansion = (categoryName: string) => {
    setExpandedCategories(prev => {
      const newSet = new Set(prev);
      if (newSet.has(categoryName)) {
        newSet.delete(categoryName);
      } else {
        newSet.add(categoryName);
      }
      return newSet;
    });
  };

  const isAllSelected = selectedMetrics.length === allMetrics.length;
  const isNoneSelected = selectedMetrics.length === 0;

  // Show message when multiple instances available but none selected
  if (instances.length > 1 && !selectedInstance) {
    const vcfaInstanceName = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-instance'];

    return (
      <Box className={styles.root}>
        <Card>
          <CardBody>
            <Alert
              status="info"
              title={t('instanceSelection.title')}
              description={
                <Flex direction="column" gap="2">
                  <Text>{t('instanceSelection.description')}</Text>
                  {vcfaInstanceName && (
                    <Text style={{ color: 'var(--bui-fg-secondary)' }}>
                      {t('instanceSelection.noMatchNote', { instance: vcfaInstanceName })}
                    </Text>
                  )}
                  <Box style={{ marginTop: 'var(--bui-space-4)', maxWidth: 300 }}>
                    <Select
                      label={t('controls.instanceLabel')}
                      value={selectedInstance || undefined}
                      onChange={key => setSelectedInstance(String(key))}
                      options={instances.map(instance => ({
                        id: instance.name,
                        label: instance.relatedVCFAInstances && instance.relatedVCFAInstances.length > 0
                          ? `${instance.name} (${instance.relatedVCFAInstances.join(', ')})`
                          : instance.name,
                      }))}
                    />
                  </Box>
                </Flex>
              }
            />
          </CardBody>
        </Card>
      </Box>
    );
  }

  // Show loading while detecting resource
  if (detectingResource) {
    return (
      <Box className={styles.root}>
        <Card>
          <CardBody>
            <div className={styles.loadingContainer}>
              <Progress />
              <Text style={{ marginTop: 'var(--bui-space-4)' }}>
                {t('explorer.detectingResource')}
              </Text>
            </div>
          </CardBody>
        </Card>
      </Box>
    );
  }

  // Show permission error if user doesn't have access
  if (resourceDetection.permissionError) {
    return (
      <Box className={styles.root}>
        <Card>
          <CardBody>
            <Alert
              status="danger"
              title={t('accessDenied.title')}
              description={
                <Flex direction="column" gap="2">
                  <Text>{resourceDetection.error?.(t)}</Text>
                  <Text>{t('accessDenied.contactAdministrator')}</Text>
                </Flex>
              }
            />
          </CardBody>
        </Card>
      </Box>
    );
  }

  // Show not implemented message
  if (resourceDetection.notImplemented) {
    return (
      <NotImplementedMessage
        entityType={resourceDetection.notImplemented.entityType}
        entityKind={resourceDetection.notImplemented.entityKind}
        reason={resourceDetection.notImplemented.reason(t)}
      />
    );
  }

  // Show error if resource detection failed
  if (!resourceDetection.found) {
    return (
      <Box className={styles.root}>
        <Alert
          status="danger"
          description={resourceDetection.error?.(t) || t('explorer.detectionFailed')}
        />
      </Box>
    );
  }

  const resource = resourceDetection.resource!;

  return (
    <Box className={styles.root}>
      {/* Top Controls */}
      <Card className={styles.topControls}>
        <CardBody>
          <Text variant="title-small" weight="bold" style={{ display: 'block' }}>
            {t('explorer.title', { name: resource.resourceKey.name })}
          </Text>
          <Text style={{ color: 'var(--bui-fg-secondary)', display: 'block', marginBottom: 'var(--bui-space-2)' }}>
            {t('explorer.resourceSummary', {
              adapterKind: resource.resourceKey.adapterKindKey,
              resourceKind: resource.resourceKey.resourceKindKey,
              id: resource.identifier,
            })}
          </Text>

          <div className={styles.topControlsRow}>
            {instances.length > 1 && (
              <div className={styles.controlGroup}>
                <Select
                  label={t('controls.instanceLabel')}
                  size="small"
                  value={selectedInstance || undefined}
                  onChange={key => setSelectedInstance(String(key))}
                  options={instances.map(instance => ({ id: instance.name, label: instance.name }))}
                />
              </div>
            )}

            <div className={styles.controlGroup}>
              <Select
                label={t('controls.timeRangeLabel')}
                size="small"
                value={String(timeRange)}
                onChange={key => setTimeRange(Number(key))}
                options={TIME_RANGES.map(range => ({ id: String(range.hours), label: t(`timeRanges.${range.label}`) }))}
              />
            </div>

            <div className={styles.controlGroup}>
              <Select
                label={t('controls.aggregationLabel')}
                size="small"
                value={rollUpType}
                onChange={key => setRollUpType(String(key))}
                options={[
                  { id: 'AVERAGE', label: t('aggregations.average') },
                  { id: 'MIN', label: t('aggregations.minimum') },
                  { id: 'MAX', label: t('aggregations.maximum') },
                  { id: 'SUM', label: t('aggregations.sum') },
                  { id: 'LATEST', label: t('aggregations.latest') },
                ]}
              />
            </div>

            <div className={styles.controlGroup}>
              <Checkbox
                isSelected={autoRefresh}
                onChange={setAutoRefresh}
              >
                {t('controls.autoRefresh')}
              </Checkbox>
              <Button
                variant="secondary"
                size="small"
                onPress={handleManualRefresh}
                isDisabled={loading || isNoneSelected}
                isPending={loading}
              >
                {t('controls.refreshNow')}
              </Button>
            </div>
          </div>

          {/* Custom Time Range */}
          {timeRange === -1 && (
            <Flex gap="4" style={{ marginTop: 'var(--bui-space-4)', flexWrap: 'wrap' }}>
              <label>
                <Text variant="body-small" style={{ display: 'block', marginBottom: 'var(--bui-space-1)' }}>{t('controls.startTime')}</Text>
                <input
                  type="datetime-local"
                  value={customStartTime}
                  onChange={e => setCustomStartTime(e.target.value)}
                  style={{
                    minWidth: 200,
                    padding: 'var(--bui-space-2)',
                    borderRadius: 'var(--bui-radius-2)',
                    border: '1px solid var(--bui-border-1)',
                    background: 'var(--bui-bg-app)',
                    color: 'var(--bui-fg-primary)',
                  }}
                />
              </label>
              <label>
                <Text variant="body-small" style={{ display: 'block', marginBottom: 'var(--bui-space-1)' }}>{t('controls.endTime')}</Text>
                <input
                  type="datetime-local"
                  value={customEndTime}
                  onChange={e => setCustomEndTime(e.target.value)}
                  style={{
                    minWidth: 200,
                    padding: 'var(--bui-space-2)',
                    borderRadius: 'var(--bui-radius-2)',
                    border: '1px solid var(--bui-border-1)',
                    background: 'var(--bui-bg-app)',
                    color: 'var(--bui-fg-primary)',
                  }}
                />
              </label>
            </Flex>
          )}
        </CardBody>
      </Card>

      {/* Main Content Area */}
      <div className={styles.mainContent}>
        {/* Left Panel - Metrics Selection */}
        <div className={styles.leftPanel}>
          <Card className={styles.metricsCard}>
            <CardHeader>
              <Text weight="bold" style={{ display: 'block' }}>{t('metricsPanel.title')}</Text>
              <Text style={{ color: 'var(--bui-fg-secondary)' }}>
                {t('metricsPanel.selectedCount', {
                  selected: String(selectedMetrics.length),
                  total: String(allMetrics.length),
                })}
              </Text>
            </CardHeader>

            {/* Select All Controls */}
            <div className={styles.selectAllContainer}>
              <Flex gap="2">
                <Button
                  size="small"
                  variant={isAllSelected ? 'primary' : 'secondary'}
                  onPress={handleSelectAll}
                  isDisabled={isAllSelected}
                >
                  {t('metricsPanel.selectAll')}
                </Button>
                <Button
                  size="small"
                  variant="secondary"
                  onPress={handleDeselectAll}
                  isDisabled={isNoneSelected}
                >
                  {t('metricsPanel.clearAll')}
                </Button>
              </Flex>
            </div>

            <CardBody className={styles.metricsCardBody}>
              {currentMetricCategories.map((category) => {
                const isExpanded = expandedCategories.has(category.name);
                return (
                  <Box key={category.name}>
                    <div
                      className={styles.categoryHeaderContainer}
                      onClick={() => toggleCategoryExpansion(category.name)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') toggleCategoryExpansion(category.name); }}
                    >
                      <ButtonIcon
                        aria-label={isExpanded ? t('metricsPanel.collapseCategory') : t('metricsPanel.expandCategory')}
                        size="small"
                        variant="tertiary"
                        icon={isExpanded ? <RiArrowDownSLine /> : <RiArrowRightSLine />}
                        onPress={() => toggleCategoryExpansion(category.name)}
                      />
                      <Checkbox
                        isSelected={isCategorySelected(category)}
                        isIndeterminate={isCategoryPartiallySelected(category)}
                        onChange={() => handleCategoryToggle(category)}
                      />
                      <Text weight="bold" variant="body-small" className={styles.categoryTitle}>
                        {t('metricsPanel.categoryTitle', {
                          category: t(`metricCategories.${category.name}`),
                          selected: String(category.metrics.filter(m => selectedMetrics.some(sm => sm.key === m.key)).length),
                          total: String(category.metrics.length),
                        })}
                      </Text>
                    </div>
                    {isExpanded && category.metrics.map((metric) => {
                      const isSelected = selectedMetrics.some(m => m.key === metric.key);
                      return (
                        <div
                          key={metric.key}
                          className={styles.metricItem}
                          onClick={() => handleMetricToggle(metric)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') handleMetricToggle(metric); }}
                        >
                          <Checkbox isSelected={isSelected} onChange={() => handleMetricToggle(metric)}>
                            {t(`metricLabels.${metric.label}`)}
                          </Checkbox>
                        </div>
                      );
                    })}
                  </Box>
                );
              })}
            </CardBody>
          </Card>
        </div>

        {/* Right Panel - Charts */}
        <div className={styles.rightPanel}>
          {error && (
            <Alert status="danger" description={error} style={{ marginBottom: 'var(--bui-space-4)' }} />
          )}

          {loading && (
            <div className={styles.loadingContainer}>
              <Progress />
              <Text style={{ marginTop: 'var(--bui-space-4)' }}>
                {t('explorer.loadingMetrics')}
              </Text>
            </div>
          )}

          <div className={styles.chartsContainer}>
            {metricsData.length > 0 && selectedMetrics.map((metric) => {
              const metricData = metricsData.find(
                (data) => data.stat.statKey.key === metric.key
              );

              return (
                <Card key={metric.key} className={styles.chartCard}>
                  <CardHeader>
                    <Text weight="bold" style={{ display: 'block' }}>{t(`metricLabels.${metric.label}`)}</Text>
                    <Text style={{ color: 'var(--bui-fg-secondary)' }}>{t('explorer.chartResource', { name: resource.resourceKey.name })}</Text>
                  </CardHeader>
                  <CardBody style={{ height: 'calc(100% - 72px)' }}>
                    {metricData ? (
                      <MetricChart
                        data={metricData}
                        height={300}
                      />
                    ) : (
                      <div className={styles.loadingContainer}>
                        <Text style={{ color: 'var(--bui-fg-secondary)' }}>
                          {t('explorer.noDataForMetric')}
                        </Text>
                      </div>
                    )}
                  </CardBody>
                </Card>
              );
            })}

            {metricsData.length === 0 && selectedMetrics.length > 0 && !loading && !error && (
              <Alert status="info" description={t('explorer.metricsLoadAutomatically')} />
            )}

            {selectedMetrics.length === 0 && (
              <Alert status="info" description={t('explorer.selectMetricsHint')} />
            )}
          </div>
        </div>
      </div>
    </Box>
  );
};