import { useState, useMemo, useCallback } from 'react';
import { useEntity } from '@backstage/plugin-catalog-react';
import { useApi, useTranslationRef } from '@backstage/frontend-plugin-api';
import { vcfAutomationTranslationRef } from '../translation';
import { usePermission } from '@backstage/plugin-permission-react';
import { useAsync } from 'react-use';
import Editor from '@monaco-editor/react';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  InfoCard,
  StructuredMetadataTable,
  StatusOK,
  StatusError,
  StatusPending,
  Table,
  TableColumn,
  CodeSnippet,
} from '@backstage/core-components';
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  CardBody,
  Accordion,
  AccordionTrigger,
  AccordionPanel,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Grid,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
} from '@backstage/ui';
import * as yaml from 'js-yaml';
import { vcfAutomationApiRef } from '../api';
import { supervisorResourceEditPermission } from '@terasky/backstage-plugin-vcf-automation-common';

interface Condition {
  type: string;
  status: string;
  lastTransitionTime?: string;
  reason?: string;
  message?: string;
}

interface WaitCondition {
  type: string;
  status: string;
}

export const VCFAutomationCCIResourceDetails = () => {
  const { entity } = useEntity();
  const [tabValue, setTabValue] = useState('basic');
  const api = useApi(vcfAutomationApiRef);
  const catalogApi = useApi(catalogApiRef);
  const { t } = useTranslationRef(vcfAutomationTranslationRef);

  // Permission check for supervisor resource editing
  const { allowed: canEditResource } = usePermission({
    permission: supervisorResourceEditPermission,
  });

  // State for YAML editor tab
  const [editingYaml, setEditingYaml] = useState('');
  const [originalManifest, setOriginalManifest] = useState<any>(null);
  const [isLoadingManifest, setIsLoadingManifest] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [yamlValidationError, setYamlValidationError] = useState<string>('');
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: '',
    severity: 'success' as 'success' | 'error',
  });

  // Extract stable values from entity
  const deploymentId = entity.spec?.system as string;
  const resourceId = entity.metadata.name;
  const instanceName = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-instance'];
  
  // Check if this is a standalone resource
  const isStandalone = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-resource-origin'] === 'STANDALONE';

  // Parse annotation data once using useMemo
  const annotationData = useMemo(() => {
    const resourceProperties = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-resource-properties'];
    const resourceManifest = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-cci-resource-manifest'];
    const resourceObject = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-cci-resource-object'];
    const resourceContext = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-cci-resource-context'];
    const resourceState = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-resource-state'];
    const syncStatus = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-resource-sync-status'];
    const createdAt = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-resource-created-at'];
    const origin = entity.metadata.annotations?.['terasky.backstage.io/vcf-automation-resource-origin'];
    
    return {
      resourceData: resourceProperties && resourceProperties !== '{}' ? JSON.parse(resourceProperties) : null,
      manifest: resourceManifest && resourceManifest !== '{}' ? JSON.parse(resourceManifest) : null,
      objectData: resourceObject && resourceObject !== '{}' ? JSON.parse(resourceObject) : null,
      resourceContext: resourceContext || '',
      resourceState,
      syncStatus,
      createdAt,
      origin,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity.metadata.annotations]);

  // Check if we need to make API call
  const needsApiCall = !annotationData.resourceData || !annotationData.manifest || !annotationData.objectData;

  // Fallback API call if annotation data is missing or empty
  const { value: apiResourceData, loading, error } = useAsync(async () => {
    if (!needsApiCall || !resourceId) {
      return null;
    }

    try {
      if (isStandalone) {
        // For standalone resources, fetch directly by resource ID
        const response = await api.getSupervisorResource(resourceId, instanceName);
        if (response) {
          // Transform standalone resource data to match expected structure
          return {
            id: response.id,
            properties: {
              manifest: {
                apiVersion: response.apiVersion,
                kind: response.kind,
                metadata: response.metadata,
                spec: response.spec,
              },
              object: {
                apiVersion: response.apiVersion,
                kind: response.kind,
                metadata: response.metadata,
                spec: response.spec,
                status: response.status,
              },
              context: JSON.stringify({
                namespace: response.metadata.namespace,
                apiVersion: response.apiVersion,
                kind: response.kind,
                standalone: true,
              }),
            },
          };
        }
      } else {
        // For deployment-managed resources, use existing logic
        if (!deploymentId) {
          return null;
        }
        
        const response = await api.getDeploymentResources(deploymentId, instanceName);
        let resources = null;
        if (response) {
          // Handle both direct array and paginated response with content wrapper
          if (Array.isArray(response)) {
            resources = response;
          } else if (response.content && Array.isArray(response.content)) {
            resources = response.content;
          }
        }
        if (resources) {
          return resources.find((r: any) => r.id === resourceId);
        }
      }
      return null;
    } catch (apiError) {
      // eslint-disable-next-line no-console
      console.error('Failed to fetch resource data:', apiError);
      return null;
    }
  }, [needsApiCall, isStandalone, deploymentId, resourceId, instanceName]);

  // Determine final data to use
  const resourceData = annotationData.resourceData || apiResourceData;
  const manifest = annotationData.manifest || apiResourceData?.properties?.manifest;
  const objectData = annotationData.objectData || apiResourceData?.properties?.object;
  const resourceContext = annotationData.resourceContext || apiResourceData?.properties?.context;
  const resourceState = annotationData.resourceState;
  const syncStatus = annotationData.syncStatus;
  const createdAt = annotationData.createdAt;
  const origin = annotationData.origin;

  // Extract resource-specific information for YAML editor
  const resourceKind = manifest?.kind || objectData?.kind;
  const resourceName = manifest?.metadata?.name || objectData?.metadata?.name;
  const namespaceName = manifest?.metadata?.namespace || objectData?.metadata?.namespace;
  const apiVersion = manifest?.apiVersion || objectData?.apiVersion;
  
  // Helper function to extract namespace URN ID from CCI namespace endpoint annotation
  const extractNamespaceUrnId = useCallback((endpoint: string): string | undefined => {
    // Parse: https://polo-vra.terasky.local/proxy/k8s/namespaces/urn:vcloud:namespace:0a354079-dfe4-4bf9-bce0-4fd87fbffc25
    const match = endpoint.match(/\/namespaces\/(urn:vcloud:namespace:[^\/]+)/);
    return match ? match[1] : undefined;
  }, []);

  // Recursive function to find CCI Supervisor Namespace parent component (up to 3 levels deep)
  const findCCINamespaceParent = useCallback(async (currentEntity: any, depth = 0): Promise<string | undefined> => {
    if (depth >= 3) return undefined; // Max 3 levels deep
    
    // Check if current entity is a CCI Supervisor Namespace
    if (currentEntity.spec?.type === 'CCI.Supervisor.Namespace') {
      const endpoint = currentEntity.metadata?.annotations?.['terasky.backstage.io/vcf-automation-cci-namespace-endpoint'];
      if (endpoint) {
        return extractNamespaceUrnId(endpoint);
      }
    }
    
    // Look for parent component
    const parentRef = currentEntity.spec?.subcomponentOf;
    if (!parentRef) return undefined;
    
    try {
      // Get parent entity from catalog
      const parentEntity = await catalogApi.getEntityByRef(parentRef);
      if (parentEntity) {
        return await findCCINamespaceParent(parentEntity, depth + 1);
      }
    } catch (caughtError) {
      // eslint-disable-next-line no-console
      console.warn('Failed to fetch parent entity:', parentRef, caughtError);
    }
    
    return undefined;
  }, [catalogApi, extractNamespaceUrnId]);

  // For CCI resources, extract namespace URN ID from context (standalone) or parent hierarchy (deployment-managed)
  const { value: namespaceUrnId } = useAsync(async () => {
    if (!namespaceName) return undefined;
    
    if (isStandalone) {
      // For standalone resources, try to extract from resource context
      let contextData = null;
      try {
        contextData = typeof resourceContext === 'string' ? JSON.parse(resourceContext || '{}') : resourceContext;
      } catch (caughtError) {
        // eslint-disable-next-line no-console
        console.log('Debug - Resource context is not JSON, treating as string:', resourceContext);
        contextData = null;
      }
      
      return contextData?.namespaceUrnId || namespaceName;
    } 
      // For deployment-managed resources, traverse parent hierarchy to find CCI Supervisor Namespace
      const urnId = await findCCINamespaceParent(entity);
      return urnId || namespaceName; // Fallback to namespace name if not found
    
  }, [namespaceName, resourceContext, isStandalone, entity, findCCINamespaceParent]);

  // Load manifest for editing
  const loadManifestForEditing = useCallback(async () => {
    if (!canEditResource || !namespaceName || !resourceName || !namespaceUrnId || !apiVersion || !resourceKind) {
      return;
    }

    setIsLoadingManifest(true);

    try {
      const manifestResponse = await api.getSupervisorResourceManifest(
        namespaceUrnId,
        namespaceName,
        resourceName,
        apiVersion,
        resourceKind,
        instanceName
      );

      setOriginalManifest(manifestResponse);
      const yamlContent = yaml.dump(manifestResponse, {
        indent: 2,
        lineWidth: -1,
        noRefs: true,
        sortKeys: false,
      });
      setEditingYaml(yamlContent);
      setYamlValidationError('');
    } catch (caughtError) {
      setSnackbar({
        open: true,
        message: t('manifestEditor.fetchFailed', {
          error: caughtError instanceof Error ? caughtError.message : t('common.unknownError'),
        }),
        severity: 'error',
      });
    } finally {
      setIsLoadingManifest(false);
    }
  }, [canEditResource, namespaceName, resourceName, namespaceUrnId, apiVersion, resourceKind, instanceName, api, t]);

  // YAML validation function
  const validateYaml = useCallback((yamlString: string) => {
    try {
      yaml.load(yamlString);
      setYamlValidationError('');
      return true;
    } catch (caughtError) {
      const errorMessage = caughtError instanceof Error ? caughtError.message : t('manifestEditor.invalidSyntax');
      setYamlValidationError(errorMessage);
      return false;
    }
  }, [t]);

  // Handle YAML editor changes with validation
  const handleYamlChange = useCallback((value: string) => {
    setEditingYaml(value);
    if (value.trim()) {
      validateYaml(value);
    } else {
      setYamlValidationError('');
    }
  }, [validateYaml]);

  // Handle save resource
  const handleSaveResource = useCallback(async () => {
    if (!originalManifest || !namespaceName || !resourceName || !namespaceUrnId || !apiVersion || !resourceKind) {
      return;
    }

    setIsSaving(true);
    setConfirmDialogOpen(false);

    try {
      const updatedManifest = yaml.load(editingYaml);
      
      await api.updateSupervisorResourceManifest(
        namespaceUrnId,
        namespaceName,
        resourceName,
        apiVersion,
        resourceKind,
        updatedManifest,
        instanceName
      );

      setSnackbar({
        open: true,
        message: t('manifestEditor.updateSuccess'),
        severity: 'success',
      });

      setTimeout(() => window.location.reload(), 1000);
    } catch (caughtError) {
      setSnackbar({
        open: true,
        message: t('manifestEditor.updateFailed', {
          error: caughtError instanceof Error ? caughtError.message : t('common.unknownError'),
        }),
        severity: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  }, [originalManifest, namespaceName, resourceName, namespaceUrnId, apiVersion, resourceKind, editingYaml, instanceName, api, t]);

  // Handle cancel editing
  const handleCancelEditing = useCallback(() => {
    setEditingYaml('');
    setOriginalManifest(null);
    setYamlValidationError('');
  }, []);

  const handleCloseSnackbar = useCallback(() => {
    setSnackbar(prev => ({ ...prev, open: false }));
  }, []);

  const handleTabChange = (newValue: string) => {
    setTabValue(newValue);

    // Load manifest when YAML editor tab is selected
    if (newValue === 'edit' && canEditResource && !editingYaml && !isLoadingManifest) {
      loadManifestForEditing();
    }
  };

  if (loading) {
    return (
      <InfoCard title={t('cciResource.detailsTitle')}>
        <Text>{t('cciResource.loadingDetails')}</Text>
      </InfoCard>
    );
  }

  if (error) {
    return (
      <InfoCard title={t('cciResource.detailsTitle')}>
        <Text style={{ color: 'var(--bui-fg-negative)' }}>{t('cciResource.errorLoadingDetails', { error: error.message })}</Text>
      </InfoCard>
    );
  }

  if (!resourceData && !manifest && !objectData) {
    return (
      <InfoCard title={t('cciResource.detailsTitle')}>
        <Text>{t('cciResource.noData')}</Text>
      </InfoCard>
    );
  }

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

  const reorderKubernetesResource = (data: any) => {
    if (!data || typeof data !== 'object') {
      return data;
    }

    // Standard Kubernetes resource field order
    const orderedFields = ['apiVersion', 'kind', 'metadata', 'spec', 'status', 'data'];
    const reordered: any = {};

    // Add fields in the correct order
    orderedFields.forEach(field => {
      if (data[field] !== undefined) {
        reordered[field] = data[field];
      }
    });

    // Add any remaining fields that weren't in our standard list
    Object.keys(data).forEach(field => {
      if (!orderedFields.includes(field)) {
        reordered[field] = data[field];
      }
    });

    return reordered;
  };

  const formatYaml = (data: any) => {
    try {
      const reorderedData = reorderKubernetesResource(data);
      return yaml.dump(reorderedData, { 
        indent: 2, 
        lineWidth: -1,
        noRefs: true,
        sortKeys: false 
      });
    } catch (caughtError) {
      return JSON.stringify(data, null, 2);
    }
  };

  const basicInfo = {
    [t('cciResource.resourceName')]: entity.metadata.title || entity.metadata.name,
    [t('cciResource.resourceId')]: resourceData.id || t('common.unknown'),
    [t('cciResource.context')]: resourceContext || t('common.unknown'),
    [t('cciResource.resourceLink')]: resourceData.resourceLink || t('common.notAvailable'),
    [t('cciResource.count')]: resourceData.count?.toString() || t('common.notApplicable'),
    [t('cciResource.countIndex')]: resourceData.countIndex?.toString() || t('common.notApplicable'),
    [t('cciResource.existing')]: resourceData.existing ? t('common.yes') : t('common.no'),
    [t('common.state')]: resourceState || t('common.unknown'),
    [t('common.syncStatus')]: syncStatus || t('common.unknown'),
    [t('common.origin')]: origin || t('common.unknown'),
    [t('common.createdAt')]: createdAt ? new Date(createdAt).toLocaleString() : t('common.unknown'),
  };

  const getManifestInfo = () => {
    if (!manifest) return {};
    
    const info: any = {};
    if (manifest.kind) info[t('common.kind')] = manifest.kind;
    if (manifest.apiVersion) info[t('cciResource.apiVersion')] = manifest.apiVersion;
    if (manifest.metadata?.name) info[t('cciResource.manifestName')] = manifest.metadata.name;
    if (manifest.metadata?.namespace) info[t('cciResource.namespace')] = manifest.metadata.namespace;
    if (manifest.metadata?.labels) {
      const labelCount = Object.keys(manifest.metadata.labels).length;
      info[t('cciResource.labels')] = t('cciResource.labelCount', { count: labelCount });
    }
    if (manifest.metadata?.annotations) {
      const annotationCount = Object.keys(manifest.metadata.annotations).length;
      info[t('cciResource.annotations')] = t('cciResource.annotationCount', { count: annotationCount });
    }
    
    return info;
  };

  const getObjectStatus = () => {
    if (!objectData?.status) return null;
    
    const status = objectData.status;
    const statusInfo: any = {};
    
    if (status.powerState) statusInfo[t('common.powerState')] = status.powerState;
    if (status.phase) statusInfo[t('common.phase')] = status.phase;
    if (status.primaryIP4) statusInfo[t('cciResource.primaryIp')] = status.primaryIP4;
    if (status.host) statusInfo[t('cciResource.host')] = status.host;
    if (status.zone) statusInfo[t('common.zone')] = status.zone;
    if (status.uniqueID) statusInfo[t('cciResource.uniqueId')] = status.uniqueID;
    if (status.instanceUUID) statusInfo[t('cciResource.instanceUuid')] = status.instanceUUID;
    if (status.biosUUID) statusInfo[t('cciResource.biosUuid')] = status.biosUUID;
    if (status.hardwareVersion) statusInfo[t('cciResource.hardwareVersion')] = status.hardwareVersion;
    if (status.changeBlockTracking !== undefined) statusInfo[t('cciResource.changeBlockTracking')] = status.changeBlockTracking ? t('cciResource.enabled') : t('cciResource.disabled');
    
    return Object.keys(statusInfo).length > 0 ? statusInfo : null;
  };

  const manifestInfo = getManifestInfo();
  const objectStatus = getObjectStatus();

  const waitConditionColumns: TableColumn<WaitCondition>[] = [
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
  ];

  const resourceConditionColumns: TableColumn<Condition>[] = [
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
    { title: t('cciResource.lastTransitionColumn'), field: 'lastTransitionTime' },
    { title: t('cciResource.reasonColumn'), field: 'reason' },
    { title: t('cciResource.messageColumn'), field: 'message' },
  ];

  const getNetworkInfo = () => {
    if (!objectData?.status?.network) return null;
    
    const network = objectData.status.network;
    const networkInfo: any = {};
    
    if (network.primaryIP4) networkInfo[t('cciResource.primaryIpv4')] = network.primaryIP4;
    if (network.interfaces && network.interfaces.length > 0) {
      networkInfo[t('cciResource.networkInterfaces')] = t('cciResource.interfaceCount', { count: network.interfaces.length });
      
      network.interfaces.forEach((iface: any, index: number) => {
        if (iface.ip?.macAddr) networkInfo[t('cciResource.interfaceMac', { index: String(index + 1) })] = iface.ip.macAddr;
        if (iface.ip?.addresses && iface.ip.addresses.length > 0) {
          const primaryAddr = iface.ip.addresses.find((addr: any) => addr.state === 'preferred');
          if (primaryAddr) networkInfo[t('cciResource.interfaceIp', { index: String(index + 1) })] = primaryAddr.address;
        }
      });
    }
    
    return Object.keys(networkInfo).length > 0 ? networkInfo : null;
  };

  const networkInfo = getNetworkInfo();

  return (
    <Grid.Root columns="12" gap="5">
      <Grid.Item colSpan="12">
        <InfoCard title={t('cciResource.resourceOverview')}>
          <Grid.Root columns="12" gap="4">
            <Grid.Item colSpan={{ xs: '12', sm: '6', md: '3' }}>
              <Card>
                <CardBody>
                  <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)', display: 'block' }}>
                    {t('common.state')}
                  </Text>
                  <Text variant="title-large" weight="bold" style={{ display: 'block' }}>
                    {resourceState || t('common.unknown')}
                  </Text>
                </CardBody>
              </Card>
            </Grid.Item>
            <Grid.Item colSpan={{ xs: '12', sm: '6', md: '3' }}>
              <Card>
                <CardBody>
                  <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)', display: 'block' }}>
                    {t('common.syncStatus')}
                  </Text>
                  <Text variant="title-large" weight="bold" style={{ display: 'block' }}>
                    {syncStatus || t('common.unknown')}
                  </Text>
                </CardBody>
              </Card>
            </Grid.Item>
            <Grid.Item colSpan={{ xs: '12', sm: '6', md: '3' }}>
              <Card>
                <CardBody>
                  <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)', display: 'block' }}>
                    {t('common.kind')}
                  </Text>
                  <Text variant="title-large" weight="bold" style={{ display: 'block' }}>
                    {manifest?.kind || t('common.unknown')}
                  </Text>
                </CardBody>
              </Card>
            </Grid.Item>
            <Grid.Item colSpan={{ xs: '12', sm: '6', md: '3' }}>
              <Card>
                <CardBody>
                  <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)', display: 'block' }}>
                    {t('common.powerState')}
                  </Text>
                  <Text variant="title-large" weight="bold" style={{ display: 'block' }}>
                    {objectData?.status?.powerState || t('common.unknown')}
                  </Text>
                </CardBody>
              </Card>
            </Grid.Item>
          </Grid.Root>
        </InfoCard>
      </Grid.Item>

      <Grid.Item colSpan="12">
        <InfoCard>
          <Tabs selectedKey={tabValue} onSelectionChange={key => handleTabChange(String(key))}>
            <TabList>
              <Tab id="basic">{t('cciResource.tabs.basic')}</Tab>
              <Tab id="manifest">{t('cciResource.tabs.manifest')}</Tab>
              <Tab id="status">{t('cciResource.tabs.status')}</Tab>
              <Tab id="conditions">{t('cciResource.tabs.conditions')}</Tab>
              <Tab id="yaml">{t('cciResource.tabs.yaml')}</Tab>
              {canEditResource && resourceName && namespaceName && namespaceUrnId && apiVersion && (
                <Tab id="edit">{t('cciResource.tabs.edit')}</Tab>
              )}
            </TabList>

            <TabPanel id="basic">
              <Box mt="4">
                <Grid.Root columns="12" gap="5">
                  <Grid.Item colSpan="12">
                    <StructuredMetadataTable metadata={basicInfo} />
                  </Grid.Item>

                  {entity.spec?.dependsOn && Array.isArray(entity.spec.dependsOn) && entity.spec.dependsOn.length > 0 && (
                    <Grid.Item colSpan="12">
                      <Box mb="4">
                        <Text variant="title-small" weight="bold">{t('cciResource.dependencies')}</Text>
                      </Box>
                      <Flex gap="1" style={{ flexWrap: 'wrap' }}>
                        {entity.spec.dependsOn
                          .filter((dep): dep is string => typeof dep === 'string')
                          .map((dep: string, index: number) => (
                            <Badge key={index}>{dep}</Badge>
                          ))}
                      </Flex>
                    </Grid.Item>
                  )}
                </Grid.Root>
              </Box>
            </TabPanel>

            <TabPanel id="manifest">
              <Box mt="4">
                <Grid.Root columns="12" gap="5">
                  {Object.keys(manifestInfo).length > 0 && (
                    <Grid.Item colSpan="12">
                      <Box mb="4">
                        <Text variant="title-small" weight="bold">{t('cciResource.manifestInformation')}</Text>
                      </Box>
                      <StructuredMetadataTable metadata={manifestInfo} />
                    </Grid.Item>
                  )}

                  {manifest?.metadata?.labels && (
                    <Grid.Item colSpan="12">
                      <Box mb="4">
                        <Text variant="title-small" weight="bold">{t('cciResource.labels')}</Text>
                      </Box>
                      <StructuredMetadataTable metadata={manifest.metadata.labels} />
                    </Grid.Item>
                  )}
                </Grid.Root>
              </Box>
            </TabPanel>

            <TabPanel id="status">
              <Box mt="4">
                <Grid.Root columns="12" gap="5">
                  {objectStatus && (
                    <Grid.Item colSpan="12">
                      <Box mb="4">
                        <Text variant="title-small" weight="bold">{t('cciResource.objectStatus')}</Text>
                      </Box>
                      <StructuredMetadataTable metadata={objectStatus} />
                    </Grid.Item>
                  )}

                  {networkInfo && (
                    <Grid.Item colSpan="12">
                      <Box mb="4">
                        <Text variant="title-small" weight="bold">{t('cciResource.networkInformation')}</Text>
                      </Box>
                      <StructuredMetadataTable metadata={networkInfo} />
                    </Grid.Item>
                  )}
                </Grid.Root>
              </Box>
            </TabPanel>

            <TabPanel id="conditions">
              <Box mt="4">
                <Grid.Root columns="12" gap="5">
                  {resourceData.wait?.conditions && resourceData.wait.conditions.length > 0 && (
                    <Grid.Item colSpan="12">
                      <Box mb="4">
                        <Text variant="title-small" weight="bold">{t('cciResource.waitConditions')}</Text>
                      </Box>
                      <Table
                        columns={waitConditionColumns}
                        data={resourceData.wait.conditions}
                        options={{
                          search: false,
                          paging: false,
                          padding: 'dense',
                        }}
                      />
                    </Grid.Item>
                  )}

                  {objectData?.status?.conditions && objectData.status.conditions.length > 0 && (
                    <Grid.Item colSpan="12">
                      <Box mb="4">
                        <Text variant="title-small" weight="bold">{t('cciResource.resourceConditions')}</Text>
                      </Box>
                      <Table
                        columns={resourceConditionColumns}
                        data={objectData.status.conditions}
                        options={{
                          search: true,
                          paging: objectData.status.conditions.length > 10,
                          pageSize: 10,
                          padding: 'dense',
                        }}
                      />
                    </Grid.Item>
                  )}
                </Grid.Root>
              </Box>
            </TabPanel>

          <TabPanel id="yaml">
            <Box mt="4">
              <Grid.Root columns="12" gap="5">
                {manifest && (
                  <Grid.Item colSpan="12">
                    <Accordion defaultExpanded>
                      <AccordionTrigger>
                        <Text variant="title-small" weight="bold">{t('cciResource.resourceManifest')}</Text>
                      </AccordionTrigger>
                      <AccordionPanel>
                        <Box style={{ width: '100%' }}>
                          <CodeSnippet
                            text={formatYaml(manifest)}
                            language="yaml"
                            showLineNumbers
                            customStyle={{
                              fontSize: '12px',
                              maxHeight: '600px',
                              overflow: 'auto'
                            }}
                          />
                        </Box>
                      </AccordionPanel>
                    </Accordion>
                  </Grid.Item>
                )}

                {objectData && (
                  <Grid.Item colSpan="12">
                    <Accordion>
                      <AccordionTrigger>
                        <Text variant="title-small" weight="bold">{t('cciResource.liveKubernetesObject')}</Text>
                      </AccordionTrigger>
                      <AccordionPanel>
                        <Box style={{ width: '100%' }}>
                          <CodeSnippet
                            text={formatYaml(objectData)}
                            language="yaml"
                            showLineNumbers
                            customStyle={{
                              fontSize: '12px',
                              maxHeight: '600px',
                              overflow: 'auto'
                            }}
                          />
                        </Box>
                      </AccordionPanel>
                    </Accordion>
                  </Grid.Item>
                )}
              </Grid.Root>
            </Box>
          </TabPanel>

          {/* YAML Editor Tab */}
          {canEditResource && resourceName && namespaceName && namespaceUrnId && apiVersion && (
            <TabPanel id="edit">
              <Box mt="4">
                <Grid.Root columns="12" gap="5">
                  <Grid.Item colSpan="12">
                    <Box mb="4">
                      <Text variant="title-small" weight="bold">{t('manifestEditor.title')}</Text>
                    </Box>
                    <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)' }}>
                      {resourceName} ({resourceKind})
                    </Text>

                    {isLoadingManifest ? (
                      <Flex align="center" justify="center" style={{ minHeight: '400px' }}>
                        <Text>{t('manifestEditor.loadingManifest')}</Text>
                      </Flex>
                    ) : (
                      <Flex direction="column" style={{ height: '70vh', minHeight: '500px' }}>
                        <Box style={{ flex: 1, border: '1px solid var(--bui-border-1)', borderRadius: 'var(--bui-radius-2)' }}>
                          <Editor
                            height="100%"
                            defaultLanguage="yaml"
                            value={editingYaml}
                            onChange={(value) => handleYamlChange(value || '')}
                            theme="vs-dark"
                            options={{
                              minimap: { enabled: false },
                              scrollBeyondLastLine: false,
                              fontSize: 14,
                              lineNumbers: 'on',
                              wordWrap: 'off',
                              automaticLayout: true,
                              tabSize: 2,
                              insertSpaces: true,
                              folding: true,
                              renderWhitespace: 'selection',
                            }}
                          />
                        </Box>

                        {/* Fixed Validation Status Bar */}
                        <Box style={{ padding: 'var(--bui-space-2)', borderTop: '1px solid var(--bui-border-1)', backgroundColor: 'var(--bui-bg-neutral-1)', flexShrink: 0 }}>
                          {yamlValidationError && (
                            <Text style={{ color: 'var(--bui-fg-negative)', display: 'block' }}>
                              {t('manifestEditor.validationError', { error: yamlValidationError })}
                            </Text>
                          )}
                          {!yamlValidationError && editingYaml.trim() && (
                            <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)' }}>
                              {t('manifestEditor.valid')}
                            </Text>
                          )}
                          {!yamlValidationError && !editingYaml.trim() && (
                            <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)' }}>
                              {t('manifestEditor.empty')}
                            </Text>
                          )}
                        </Box>

                        {/* Action Buttons */}
                        <Flex justify="end" gap="2" mt="4">
                          <Button
                            variant="secondary"
                            onPress={handleCancelEditing}
                            isDisabled={isSaving}
                          >
                            {t('common.cancel')}
                          </Button>
                          <Button
                            variant="primary"
                            onPress={() => setConfirmDialogOpen(true)}
                            isDisabled={!editingYaml.trim() || !!yamlValidationError || isSaving}
                          >
                            {isSaving ? t('manifestEditor.saving') : t('manifestEditor.saveChanges')}
                          </Button>
                        </Flex>
                      </Flex>
                    )}
                  </Grid.Item>
                </Grid.Root>
              </Box>
            </TabPanel>
          )}
          </Tabs>

          {/* Confirmation Dialog */}
          <Dialog isOpen={confirmDialogOpen} onOpenChange={open => !open && setConfirmDialogOpen(false)}>
            <DialogHeader>{t('manifestEditor.confirmTitle')}</DialogHeader>
            <DialogBody>
              <Text>
                {t('manifestEditor.confirmMessage')}
              </Text>
            </DialogBody>
            <DialogFooter>
              <Button variant="secondary" onPress={() => setConfirmDialogOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                onPress={handleSaveResource}
                isDisabled={isSaving}
              >
                {isSaving ? t('manifestEditor.applying') : t('manifestEditor.applyChanges')}
              </Button>
            </DialogFooter>
          </Dialog>

          {/* Notification banner */}
          {snackbar.open && (
            <Box style={{ position: 'fixed', bottom: 'var(--bui-space-4)', left: 'var(--bui-space-4)', zIndex: 1300, maxWidth: '400px' }}>
              <Alert
                status={snackbar.severity === 'success' ? 'success' : 'danger'}
                icon
                description={snackbar.message}
                customActions={
                  <Button size="small" variant="tertiary" onPress={handleCloseSnackbar}>
                    {t('common.dismiss')}
                  </Button>
                }
              />
            </Box>
          )}
        </InfoCard>
      </Grid.Item>
    </Grid.Root>
  );
};