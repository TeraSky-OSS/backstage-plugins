import { useState, useMemo } from 'react';
import { Badge, Box, ButtonIcon, ButtonLink, Flex, Link, Text } from '@backstage/ui';
import {
  StatusOK,
  StatusError,
  StatusWarning,
  StatusPending,
} from '@backstage/core-components';
import { RiArrowDownSLine, RiArrowRightSLine, RiExternalLinkLine } from '@remixicon/react';
import { Entity } from '@backstage/catalog-model';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import {
  buildHierarchy,
  hierarchyToTableRows,
  useCategoryLabel,
} from './utils';
import styles from './KubernetesResources.module.css';
import { spectroCloudTranslationRef } from '../../translation';

interface HierarchicalTableViewProps {
  entities: Entity[];
  annotationPrefix: string;
}

const CATEGORY_COLORS: Record<string, string> = {
  Workload: 'var(--bui-fg-positive)',
  'Crossplane Claim': 'var(--bui-fg-announcement)',
  'Crossplane XR': 'var(--bui-fg-announcement)',
  'KRO Instance': 'var(--bui-fg-warning)',
  Namespace: 'var(--bui-accent-fg)',
};

const getCategoryColor = (category: string) => CATEGORY_COLORS[category] ?? 'var(--bui-fg-secondary)';

export const HierarchicalTableView: React.FC<HierarchicalTableViewProps> = ({
  entities,
  annotationPrefix,
}) => {
  const { t } = useTranslationRef(spectroCloudTranslationRef);
  const getCategoryLabel = useCategoryLabel();
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  // Build hierarchy and convert to table rows
  const tableRows = useMemo(() => {
    const hierarchy = buildHierarchy(entities, annotationPrefix);
    return hierarchyToTableRows(hierarchy, annotationPrefix);
  }, [entities, annotationPrefix]);

  const toggleRowExpansion = (rowId: string) => {
    setExpandedRows(prev => {
      const newSet = new Set(prev);
      if (newSet.has(rowId)) {
        newSet.delete(rowId);
      } else {
        newSet.add(rowId);
      }
      return newSet;
    });
  };

  const getStatusComponent = (status?: string) => {
    if (!status) return null;

    const lowerStatus = status.toLowerCase();
    if (lowerStatus.includes('running') || lowerStatus.includes('ready') || lowerStatus.includes('synced')) {
      return <StatusOK />;
    }
    if (lowerStatus.includes('error') || lowerStatus.includes('failed')) {
      return <StatusError />;
    }
    if (lowerStatus.includes('warning') || lowerStatus.includes('degraded')) {
      return <StatusWarning />;
    }
    return <StatusPending />;
  };

  if (tableRows.length === 0) {
    return (
      <Box className={styles.emptyState}>
        <Text variant="title-small" weight="bold">
          {t('kubernetesResources.empty.title')}
        </Text>
        <Text color="secondary">
          {t('kubernetesResources.empty.description')}
        </Text>
      </Box>
    );
  }

  return (
    <div className={styles.tableContainer}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={`${styles.tableHeaderCell} ${styles.expandCell}`} />
            <th className={styles.tableHeaderCell}>{t('kubernetesResources.columns.name')}</th>
            <th className={`${styles.tableHeaderCell} ${styles.tableCellCenter}`}>{t('kubernetesResources.columns.kubernetesKind')}</th>
            <th className={`${styles.tableHeaderCell} ${styles.tableCellCenter}`}>{t('kubernetesResources.columns.category')}</th>
            <th className={`${styles.tableHeaderCell} ${styles.tableCellCenter}`}>{t('kubernetesResources.columns.entityKind')}</th>
            <th className={`${styles.tableHeaderCell} ${styles.tableCellCenter}`}>{t('kubernetesResources.columns.owner')}</th>
            <th className={`${styles.tableHeaderCell} ${styles.tableCellCenter}`}>{t('kubernetesResources.columns.status')}</th>
            <th className={`${styles.tableHeaderCell} ${styles.tableCellCenter}`}>{t('kubernetesResources.columns.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {tableRows.map(row => {
            const isExpanded = expandedRows.has(row.id);
            const isVisible = row.level === 0 || expandedRows.has(row.parentId || '');

            if (!isVisible) {
              return null;
            }

            return (
              <tr key={row.id} className={styles.tableRow}>
                {/* Expand/Collapse */}
                <td className={`${styles.tableCell} ${styles.expandCell}`}>
                  {row.hasChildren && (
                    <ButtonIcon
                      size="small"
                      variant="tertiary"
                      aria-label={
                        isExpanded
                          ? t('kubernetesResources.hierarchicalView.collapseRow')
                          : t('kubernetesResources.hierarchicalView.expandRow')
                      }
                      icon={isExpanded ? <RiArrowDownSLine /> : <RiArrowRightSLine />}
                      onPress={() => toggleRowExpansion(row.id)}
                    />
                  )}
                </td>

                {/* Name */}
                <td
                  className={styles.tableCell}
                  style={{ paddingLeft: row.level * 32 + 16 }}
                >
                  <Link
                    href={`/catalog/${row.entity.metadata.namespace || 'default'}/${row.entityKind.toLowerCase()}/${row.entity.metadata.name}`}
                    onClick={(e: React.MouseEvent) => e.stopPropagation()}
                    weight={row.level === 0 ? 'bold' : 'regular'}
                  >
                    {row.name}
                  </Link>
                </td>

                {/* Kubernetes Kind */}
                <td className={`${styles.tableCell} ${styles.tableCellCenter}`}>
                  <Text>{row.kubernetesKind}</Text>
                </td>

                {/* Category */}
                <td className={`${styles.tableCell} ${styles.tableCellCenter}`}>
                  <Badge size="small" style={{ color: getCategoryColor(row.category) }}>
                    {getCategoryLabel(row.category)}
                  </Badge>
                </td>

                {/* Entity Kind */}
                <td className={`${styles.tableCell} ${styles.tableCellCenter}`}>
                  <Badge size="small">{row.entityKind}</Badge>
                </td>

                {/* Owner */}
                <td className={`${styles.tableCell} ${styles.tableCellCenter}`}>
                  <Text>{row.owner}</Text>
                </td>

                {/* Status */}
                <td className={`${styles.tableCell} ${styles.tableCellCenter}`}>
                  <Flex align="center" justify="center" gap="2">
                    {getStatusComponent(row.status)}
                    {row.status && <Text>{row.status}</Text>}
                  </Flex>
                </td>

                {/* Actions */}
                <td className={`${styles.tableCell} ${styles.tableCellCenter}`}>
                  <ButtonLink
                    size="small"
                    variant="tertiary"
                    iconEnd={<RiExternalLinkLine />}
                    href={`/catalog/${row.entity.metadata.namespace || 'default'}/${row.entityKind.toLowerCase()}/${row.entity.metadata.name}`}
                    onClick={(e: React.MouseEvent) => e.stopPropagation()}
                  >
                      {t('kubernetesResources.view')}
                  </ButtonLink>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
