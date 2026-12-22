import { useState, useEffect } from 'react';
import { KubernetesObject } from '@backstage/plugin-kubernetes';
import { Alert, Badge, Box, Button, ButtonIcon, Flex, Text } from '@backstage/ui';
import { useApi, coreApis, useTranslationRef } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { RiCloseLine } from '@remixicon/react';
import {
  StatusAborted,
  StatusError,
  StatusOK,
  StatusWarning,
  Table,
  TableColumn,
  CopyTextButton,
  Progress,
} from '@backstage/core-components';
import YAML from 'js-yaml';
import { saveAs } from 'file-saver';
import { Light as SyntaxHighlighter } from 'react-syntax-highlighter';
import { docco } from 'react-syntax-highlighter/dist/esm/styles/hljs';
import { dark } from 'react-syntax-highlighter/dist/esm/styles/hljs';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  showKyvernoReportsPermission,
  viewPolicyYAMLPermission,
  PolicyReport,
  isDeprecatedPolicy,
  isDeprecatedPolicySource,
} from '@terasky/backstage-plugin-kyverno-common';
import { kyvernoApiRef } from '../api/KyvernoApi';
import styles from './KyvernoPolicyReportsTable.module.css';
import { useThemeMode } from '../hooks/useThemeMode';
import { SidePanel } from './SidePanel/SidePanel';
import { kyvernoPolicyReportsTranslationRef } from '../translation';

const SOURCE_LABEL_MAP: Record<string, string> = {
  kyverno: 'ClusterPolicy / Policy',
  KyvernoValidatingPolicy: 'ValidatingPolicy',
  KyvernoNamespacedValidatingPolicy: 'NamespacedValidatingPolicy',
  KyvernoMutatingPolicy: 'MutatingPolicy',
  KyvernoNamespacedMutatingPolicy: 'NamespacedMutatingPolicy',
  KyvernoDeletingPolicy: 'DeletingPolicy',
  KyvernoNamespacedDeletingPolicy: 'NamespacedDeletingPolicy',
  KyvernoGeneratingPolicy: 'GeneratingPolicy',
  KyvernoNamespacedGeneratingPolicy: 'NamespacedGeneratingPolicy',
  KyvernoImageValidatingPolicy: 'ImageValidatingPolicy',
  KyvernoNamespacedImageValidatingPolicy: 'NamespacedImageValidatingPolicy',
};

const SEVERITY_COLORS: Record<string, string> = {
  high: 'var(--bui-fg-negative)',
  critical: 'var(--bui-fg-negative)',
  medium: 'var(--bui-fg-warning)',
  low: 'var(--bui-fg-positive)',
  info: 'var(--bui-fg-announcement)',
};

const PolicyTypeChip = ({ source }: { source?: string }) => {
  if (!source) return null;
  const label = SOURCE_LABEL_MAP[source] ?? source;
  const color = isDeprecatedPolicySource(source) ? 'var(--bui-fg-warning)' : 'var(--bui-fg-announcement)';
  return <Badge style={{ color }}>{label}</Badge>;
};

const removeManagedFields = (resource: KubernetesObject) => {
  const resourceCopy = JSON.parse(JSON.stringify(resource)); // Deep copy the resource
  if (resourceCopy.metadata) {
    if (resourceCopy.metadata.managedFields) {
      delete resourceCopy.metadata.managedFields;
    }
    if (resourceCopy.metadata.annotations && resourceCopy.metadata.annotations["kubectl.kubernetes.io/last-applied-configuration"]) {
      delete resourceCopy.metadata.annotations["kubectl.kubernetes.io/last-applied-configuration"];
    }
  }
  return resourceCopy;
};

const StatusComponent = ({ status }: { status: string | undefined }) => {
  const { t } = useTranslationRef(kyvernoPolicyReportsTranslationRef);
  switch (status) {
    case 'pass':
      return <StatusOK>{t('resultStatus.pass')}</StatusOK>;
    case 'error':
      return <StatusError>{t('resultStatus.error')}</StatusError>;
    case 'fail':
      return <StatusError>{t('resultStatus.fail')}</StatusError>;
    case 'skip':
      return <StatusAborted>{t('resultStatus.skip')}</StatusAborted>;
    case 'warn':
      return <StatusWarning>{t('resultStatus.warn')}</StatusWarning>;
    default:
      return null;
  }
};

const SeverityComponent = ({ severity }: { severity?: string }) => {
  if (!severity || !SEVERITY_COLORS[severity]) return null;
  return <Badge style={{ color: SEVERITY_COLORS[severity] }}>{severity}</Badge>;
};

const KyvernoPolicyReportsTable = () => {
  const { entity } = useEntity();
  const { t } = useTranslationRef(kyvernoPolicyReportsTranslationRef);
  const kyvernoApi = useApi(kyvernoApiRef);
  const [policyReports, setPolicyReports] = useState<PolicyReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedPolicy, setSelectedPolicy] = useState<string | null>(null);
  const [policyYaml, setPolicyYaml] = useState<string | null>(null);
  const [isPolicyDeprecated, setIsPolicyDeprecated] = useState(false);
  const isDark = useThemeMode() === 'dark';
  const config = useApi(coreApis.config);
  const enablePermissions = config.getOptionalBoolean('kyverno.enablePermissions') ?? false;
  const { allowed: canSeeReportsTemp, loading: canSeeReportsLoading } = usePermission({ permission: showKyvernoReportsPermission });
  const canViewYamlTemp = usePermission({ permission: viewPolicyYAMLPermission }).allowed;

  const canSeeReports = enablePermissions ? canSeeReportsTemp : true;
  // Wait for the permission decision before loading or showing a denial.
  const permissionPending = enablePermissions && canSeeReportsLoading;
  const canViewYaml = enablePermissions ? canViewYamlTemp : true;

  useEffect(() => {
    if (permissionPending) {
      return;
    }
    if (!canSeeReports) {
      setLoading(false);
      return;
    }

    const fetchPolicyReports = async () => {
      setLoading(true);
      try {
        if (!entity.metadata.namespace) {
          throw new Error('Entity must have a namespace');
        }
        const response = await kyvernoApi.getPolicyReports({
          entity: {
            kind: entity.kind,
            metadata: entity.metadata,
          },
        });
        setPolicyReports(response.items);
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error('Failed to fetch policy reports:', error);
      }
      setLoading(false);
    };

    fetchPolicyReports();
  }, [kyvernoApi, entity, canSeeReports, permissionPending]);

  const handlePolicyClick = async (policyName: string, clusterName: string, namespace: string, source?: string) => {
    setDrawerOpen(true);
    setSelectedPolicy(policyName);
    setIsPolicyDeprecated(false);
    try {
      const response = await kyvernoApi.getPolicy({ clusterName, namespace, policyName, source });
      setPolicyYaml(YAML.dump(removeManagedFields(response.policy)));
      setIsPolicyDeprecated(isDeprecatedPolicy(response.policy as any));
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(`Failed to fetch policy ${policyName}:`, error);
      setPolicyYaml(null);
    }
  };

  const handleCloseDrawer = () => {
    setDrawerOpen(false);
    setSelectedPolicy(null);
    setPolicyYaml(null);
    setIsPolicyDeprecated(false);
  };

  const handleDownloadYaml = () => {
    if (policyYaml && selectedPolicy) {
      const blob = new Blob([policyYaml], { type: 'text/yaml;charset=utf-8' });
      const fileName = `${selectedPolicy}.yaml`;
      saveAs(blob, fileName);
    }
  };

  const groupedReports = policyReports.reduce((acc: { [key: string]: PolicyReport[] }, report: PolicyReport) => {
    const { clusterName } = report;
    if (!acc[clusterName]) {
      acc[clusterName] = [];
    }
    acc[clusterName].push(report);
    return acc;
  }, {});

  const renderDetailPanel = (report: PolicyReport) => (
    <Box className={styles.detailPanel}>
      <Text weight="bold" variant="title-small" style={{ display: 'block', marginBottom: 'var(--bui-space-2)' }}>
        {t('reportsTable.detailsTitle')}
      </Text>
      <table className={styles.detailTable}>
        <thead>
          <tr>
            <th>{t('resultsTable.category')}</th>
            <th>{t('resultsTable.result')}</th>
            <th>{t('resultsTable.policy')}</th>
            <th>{t('resultsTable.policyType')}</th>
            <th>{t('resultsTable.severity')}</th>
            <th className={styles.messageCol}>{t('resultsTable.message')}</th>
            <th>{t('resultsTable.timestamp')}</th>
          </tr>
        </thead>
        <tbody>
          {report.results?.map((result, index) => (
            <tr key={index}>
              <td>{result.category || ''}</td>
              <td><StatusComponent status={result.result} /></td>
              <td>
                <div className={styles.policyCell}>
                  {canViewYaml ? (
                    <Button
                      size="small"
                      variant="tertiary"
                      onPress={() => handlePolicyClick(result.policy, report.clusterName, report.metadata.namespace, result.source)}
                    >
                      {result.policy}
                    </Button>
                  ) : (
                    result.policy
                  )}
                  {isDeprecatedPolicySource(result.source) && (
                    <Badge style={{ color: 'var(--bui-fg-warning)' }}>{t('reportsTable.deprecatedBadge')}</Badge>
                  )}
                </div>
              </td>
              <td><PolicyTypeChip source={result.source} /></td>
              <td><SeverityComponent severity={result.severity} /></td>
              <td className={styles.messageCol}>{result.message}</td>
              <td>{result.timestamp ? new Date(result.timestamp.seconds * 1000).toLocaleString() : ''}</td>
            </tr>
          )) || (
            <tr>
              <td colSpan={7}>{t('reportsTable.noResults')}</td>
            </tr>
          )}
        </tbody>
      </table>
    </Box>
  );

  if (!permissionPending && !canSeeReports) {
    return (
      <Box p="4">
        <Text variant="title-medium" style={{ display: 'block' }}>
          {t('reportsTable.noPermission')}
        </Text>
      </Box>
    );
  }

  return (
    <Box p="4">
      <Text variant="title-medium" weight="bold" style={{ display: 'block', marginBottom: 'var(--bui-space-2)' }}>
        {t('reportsTable.title')}
      </Text>
      {loading ? (
        <Progress />
      ) : (
        Object.keys(groupedReports).map(clusterName => {
          const columns: TableColumn<PolicyReport>[] = [
            { title: t('reportsTable.columns.type'), field: 'scope.kind' },
            { title: t('reportsTable.columns.name'), field: 'scope.name' },
            { title: t('reportsTable.columns.namespace'), render: r => r.metadata.namespace || t('reportsTable.clusterScoped') },
            { title: t('reportsTable.columns.errorCount'), field: 'summary.error' },
            { title: t('reportsTable.columns.failCount'), field: 'summary.fail' },
            { title: t('reportsTable.columns.passCount'), field: 'summary.pass' },
            { title: t('reportsTable.columns.skipCount'), field: 'summary.skip' },
            { title: t('reportsTable.columns.warnCount'), field: 'summary.warn' },
          ];
          const data = groupedReports[clusterName]
            .filter(report => report.metadata.namespace && report.scope?.kind && report.scope?.name && report.summary);

          return (
            <Box key={clusterName} mb="6">
              <Text variant="title-small" weight="bold" style={{ display: 'block', marginBottom: 'var(--bui-space-2)' }}>
                {t('reportsTable.clusterTitle', { clusterName })}
              </Text>
              <Table
                options={{ search: false, paging: false }}
                columns={columns}
                data={data}
                detailPanel={({ rowData }: { rowData: PolicyReport }) => renderDetailPanel(rowData)}
              />
            </Box>
          );
        })
      )}
      <SidePanel open={drawerOpen} onClose={handleCloseDrawer} aria-label={t('policyPanel.ariaLabel')}>
        <div style={{ width: '50vw', padding: 'var(--bui-space-4)' }}>
          <ButtonIcon aria-label={t('policyPanel.closeAriaLabel')} icon={<RiCloseLine />} onPress={handleCloseDrawer} />
          {policyYaml && selectedPolicy && (
            <>
              {isPolicyDeprecated && (
                <Alert
                  status="warning"
                  description={t('policyPanel.deprecatedWarning')}
                  style={{ marginBottom: 'var(--bui-space-4)' }}
                />
              )}
              <Flex justify="between" align="center" mb="4">
                <CopyTextButton text={policyYaml} aria-label={t('policyPanel.copyAriaLabel')} />
                <Button variant="primary" onPress={handleDownloadYaml}>
                  {t('policyPanel.downloadButton')}
                </Button>
              </Flex>
              <SyntaxHighlighter language="yaml" style={isDark ? dark : docco}>
                {policyYaml}
              </SyntaxHighlighter>
            </>
          )}
        </div>
      </SidePanel>
    </Box>
  );
};

export default KyvernoPolicyReportsTable;
