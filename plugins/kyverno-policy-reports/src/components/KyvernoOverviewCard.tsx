import { useEffect, useState } from 'react';
import { Box, Card, CardBody, Text, Tooltip, TooltipTrigger } from '@backstage/ui';
import { Progress } from '@backstage/core-components';
import { useApi, coreApis, useTranslationRef } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { RiErrorWarningLine, RiAlertLine, RiCheckboxCircleLine, RiSkipForwardLine, RiCloseCircleLine } from '@remixicon/react';
import { usePermission } from '@backstage/plugin-permission-react';
import { viewOverviewPermission, PolicyReport } from '@terasky/backstage-plugin-kyverno-common';
import { kyvernoApiRef } from '../api/KyvernoApi';
import styles from './KyvernoOverviewCard.module.css';
import { kyvernoPolicyReportsTranslationRef } from '../translation';

type ResultType = 'pass' | 'fail' | 'warn' | 'error' | 'skip';

const RESULT_META: Record<ResultType, { Icon: typeof RiErrorWarningLine; color: string }> = {
  error: { Icon: RiErrorWarningLine, color: 'var(--bui-fg-negative)' },
  fail: { Icon: RiCloseCircleLine, color: 'var(--bui-fg-negative)' },
  warn: { Icon: RiAlertLine, color: 'var(--bui-fg-warning)' },
  skip: { Icon: RiSkipForwardLine, color: 'var(--bui-fg-announcement)' },
  pass: { Icon: RiCheckboxCircleLine, color: 'var(--bui-fg-positive)' },
};

const KyvernoOverviewCard = () => {
  const { entity } = useEntity();
  const { t } = useTranslationRef(kyvernoPolicyReportsTranslationRef);
  const kyvernoApi = useApi(kyvernoApiRef);
  const config = useApi(coreApis.config);
  const enablePermissions = config.getOptionalBoolean('kyverno.enablePermissions') ?? false;
  const { allowed: canViewOverviewTemp, loading: canViewOverviewLoading } = usePermission({ permission: viewOverviewPermission });
  const canViewOverview = enablePermissions ? canViewOverviewTemp : true;
  // Wait for the permission decision before loading or showing a denial.
  const permissionPending = enablePermissions && canViewOverviewLoading;

  const [loading, setLoading] = useState(true);
  const [overviewData, setOverviewData] = useState({
    totalResources: 0,
    totalChecks: 0,
    totalPass: 0,
    totalFail: 0,
    totalError: 0,
    totalSkip: 0,
    totalWarn: 0,
  });
  const [policyReports, setPolicyReports] = useState<PolicyReport[]>([]);

  useEffect(() => {
    if (permissionPending) {
      return;
    }
    if (!canViewOverview) {
      setLoading(false);
      return;
    }
    const fetchOverviewData = async () => {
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

        const filteredReports = response.items;
        setPolicyReports(filteredReports);

        const totalChecks = filteredReports.reduce((acc, report) => acc + (report?.results?.length || 0), 0);
        const totalPass = filteredReports.reduce((acc, report) => acc + (report?.summary?.pass || 0), 0);
        const totalFail = filteredReports.reduce((acc, report) => acc + (report?.summary?.fail || 0), 0);
        const totalError = filteredReports.reduce((acc, report) => acc + (report?.summary?.error || 0), 0);
        const totalSkip = filteredReports.reduce((acc, report) => acc + (report?.summary?.skip || 0), 0);
        const totalWarn = filteredReports.reduce((acc, report) => acc + (report?.summary?.warn || 0), 0);

        setOverviewData({
          totalResources: filteredReports.length,
          totalChecks,
          totalPass,
          totalFail,
          totalError,
          totalSkip,
          totalWarn,
        });
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error('Failed to fetch overview data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchOverviewData();
  }, [kyvernoApi, entity, canViewOverview, permissionPending]);

  const renderTooltipContent = (type: ResultType) => {
    const relevantResults = policyReports.flatMap(report => report.results?.filter(result => result.result === type).map(result => ({
      ...result,
      kind: report.scope?.kind,
      name: report.scope?.name,
      namespace: report.metadata?.namespace,
    })) || []);
    if (relevantResults.length === 0) return null;

    return (
      <table className={styles.detailTable}>
        <thead>
          <tr>
            <th>{t('resultsTable.kind')}</th>
            <th>{t('resultsTable.name')}</th>
            <th>{t('resultsTable.namespace')}</th>
            <th>{t('resultsTable.policy')}</th>
            {type !== 'pass' && <th>{t('resultsTable.rule')}</th>}
            {type !== 'pass' && <th className={styles.messageCol}>{t('resultsTable.message')}</th>}
          </tr>
        </thead>
        <tbody>
          {relevantResults.map((result, index) => (
            <tr key={index}>
              <td>{result.kind || ''}</td>
              <td>{result.name || ''}</td>
              <td>{result.namespace || ''}</td>
              <td>{result.policy || ''}</td>
              {type !== 'pass' && <td>{result.rule || ''}</td>}
              {type !== 'pass' && <td className={styles.messageCol}>{result.message || ''}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  const renderStat = (type: ResultType, count: number) => {
    const { Icon, color } = RESULT_META[type];
    const label = t(`resultLabels.${type}`);
    const content = (
      <Box className={styles.metricBox}>
        <Icon style={{ color }} />
        <Text style={{ color }}>{t('overviewCard.resultCount', { label, total: String(count) })}</Text>
      </Box>
    );
    if (count === 0) return content;
    return (
      <TooltipTrigger key={type}>
        {content}
        <Tooltip className={styles.wideTooltip}>{renderTooltipContent(type)}</Tooltip>
      </TooltipTrigger>
    );
  };

  if (!permissionPending && !canViewOverview) {
    return (
      <Card>
        <CardBody>
          <Text variant="title-medium" weight="bold" style={{ display: 'block' }}>
            {t('overviewCard.title')}
          </Text>
          <Box mt="4">
            <Text variant="title-small" style={{ display: 'block' }}>
              {t('overviewCard.noPermission')}
            </Text>
          </Box>
        </CardBody>
      </Card>
    );
  }
  return (
    <Card>
      <CardBody>
        <Text variant="title-medium" weight="bold" style={{ display: 'block' }}>
          {t('overviewCard.title')}
        </Text>
        {loading ? (
          <Box style={{ display: 'flex', justifyContent: 'center' }}>
            <Progress />
          </Box>
        ) : (
          <>
            <Text variant="title-small" style={{ display: 'block' }}>
              {t('overviewCard.resourcesChecked', { total: String(overviewData.totalResources) })}
            </Text>
            <Text style={{ color: 'var(--bui-fg-secondary)', display: 'block', marginBottom: 'var(--bui-space-2)' }}>
              {t('overviewCard.totalChecks', { total: String(overviewData.totalChecks) })}
            </Text>
            <div className={styles.row}>
              {renderStat('error', overviewData.totalError)}
              {renderStat('fail', overviewData.totalFail)}
              {renderStat('warn', overviewData.totalWarn)}
            </div>
            <div className={styles.row}>
              {renderStat('skip', overviewData.totalSkip)}
              {renderStat('pass', overviewData.totalPass)}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
};

export default KyvernoOverviewCard;
