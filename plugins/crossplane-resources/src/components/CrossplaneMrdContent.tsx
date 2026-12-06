import { useState, useEffect, useMemo } from 'react';
import {
  Badge,
  Box,
  Button,
  ButtonIcon,
  Card,
  CardBody,
  Flex,
  Select,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextField,
  Tooltip,
  TooltipTrigger,
} from '@backstage/ui';
import { CopyTextButton, Progress } from '@backstage/core-components';
import {
  RiCloseLine,
  RiDownloadLine,
  RiFileTextLine,
  RiSearchLine,
} from '@remixicon/react';
import { useApi, coreApis, useTranslationRef } from '@backstage/frontend-plugin-api';
import { crossplaneResourcesTranslationRef } from '../translation';
import { useEntity } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  listManagedResourceDefinitionsPermission,
  ManagedResourceDefinition,
} from '@terasky/backstage-plugin-crossplane-common';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { tomorrow } from 'react-syntax-highlighter/dist/esm/styles/prism';
import yaml from 'js-yaml';
import { crossplaneApiRef } from '../api/CrossplaneApi';
import { getAnnotationPrefix } from './annotationUtils';
import { getProviderClusterName, getProviderName } from './isCrossplaneProviderEntity';
import { MrdDefinitionWidget } from './MrdDefinitionWidget';
import styles from './CrossplaneMrdContent.module.css';
import { SidePanel } from './SidePanel/SidePanel';

const CrossplaneMrdContent = () => {
  const { entity } = useEntity();
  const { t } = useTranslationRef(crossplaneResourcesTranslationRef);
  const crossplaneApi = useApi(crossplaneApiRef);
  const config = useApi(coreApis.config);
  const enablePermissions = config.getOptionalBoolean('crossplane.enablePermissions') ?? false;
  const annotationPrefix = getAnnotationPrefix(config);
  const { allowed: canListTemp } = usePermission({
    permission: listManagedResourceDefinitionsPermission,
  });
  const canList = enablePermissions ? canListTemp : true;

  const [items, setItems] = useState<ManagedResourceDefinition[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'All' | 'Namespaced' | 'Cluster'>('All');
  const [stateFilter, setStateFilter] = useState<'All' | 'Active' | 'Inactive'>('All');
  const [selectedMrd, setSelectedMrd] = useState<ManagedResourceDefinition | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState('schema');

  const scopeOptions = useMemo(
    () => [
      { id: 'All', label: t('mrdContent.scopeFilter.all') },
      { id: 'Namespaced', label: t('mrdContent.scopeFilter.namespaced') },
      { id: 'Cluster', label: t('mrdContent.scopeFilter.cluster') },
    ],
    [t],
  );

  const stateOptions = useMemo(
    () => [
      { id: 'All', label: t('mrdContent.stateFilter.all') },
      { id: 'Active', label: t('mrdContent.stateFilter.active') },
      { id: 'Inactive', label: t('mrdContent.stateFilter.inactive') },
    ],
    [t],
  );

  const [summary, setSummary] = useState({
    total: 0,
    namespacedCount: 0,
    clusterScopedCount: 0,
    activeCount: 0,
    inactiveCount: 0,
  });

  useEffect(() => {
    if (!canList) return;

    const clusterName = getProviderClusterName(entity);
    const providerName = getProviderName(entity, annotationPrefix);

    if (!clusterName) return;

    setLoading(true);
    setError(null);

    crossplaneApi
      .getManagedResourceDefinitions(clusterName, providerName)
      .then(response => {
        setItems(response.items);
        setSummary({
          total: response.items.length,
          namespacedCount: response.namespacedCount,
          clusterScopedCount: response.clusterScopedCount,
          activeCount: response.activeCount,
          inactiveCount: response.inactiveCount,
        });
      })
      .catch(err => {
        setError(err?.message || t('mrd.loadFailed'));
      })
      .finally(() => setLoading(false));
  }, [canList, crossplaneApi, entity, annotationPrefix, t]);

  const filtered = useMemo(() => {
    return items.filter(item => {
      if (scopeFilter !== 'All' && item.spec?.scope !== scopeFilter) return false;
      if (stateFilter !== 'All' && item.spec?.state !== stateFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        if (
          !item.metadata?.name?.toLowerCase().includes(q) &&
          !item.spec?.names?.kind?.toLowerCase().includes(q) &&
          !item.spec?.group?.toLowerCase().includes(q) &&
          !item.spec?.names?.plural?.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [items, search, scopeFilter, stateFilter]);

  const openDrawer = (mrd: ManagedResourceDefinition) => {
    setSelectedMrd(mrd);
    setDrawerOpen(true);
    setDrawerTab('schema');
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setSelectedMrd(null);
  };

  const getRawYaml = (mrd: ManagedResourceDefinition) => yaml.dump(mrd, { indent: 2 });

  const handleYamlDownload = () => {
    if (!selectedMrd) return;
    const blob = new Blob([getRawYaml(selectedMrd)], { type: 'text/yaml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedMrd.metadata?.name || 'mrd'}.yaml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!canList) {
    return (
      <Card>
        <CardBody>
          <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)' }}>
            {t('mrd.noPermission')}
          </Text>
        </CardBody>
      </Card>
    );
  }

  return (
    <Box>
      {loading && (
        <Flex align="center" justify="center" py="4">
          <Progress />
        </Flex>
      )}

      {error && (
        <Box mb="4">
          <Text variant="body-small" style={{ color: 'var(--bui-fg-negative)' }}>
            {error}
          </Text>
        </Box>
      )}

      {!loading && !error && (
        <>
          {/* ── Summary badges ── */}
          <Box className={styles.summaryBadges}>
            <Badge>{t('mrdContent.summary.total', { count: summary.total })}</Badge>
            <Badge style={{ color: 'var(--bui-fg-announcement)' }}>{t('mrdContent.summary.namespaced', { count: summary.namespacedCount })}</Badge>
            <Badge style={{ color: 'var(--bui-fg-warning)' }}>{t('mrdContent.summary.clusterScoped', { count: summary.clusterScopedCount })}</Badge>
            <Badge style={{ color: 'var(--bui-fg-positive)' }}>{t('mrdContent.summary.active', { count: summary.activeCount })}</Badge>
            <Badge style={{ color: 'var(--bui-fg-negative)' }}>{t('mrdContent.summary.inactive', { count: summary.inactiveCount })}</Badge>
          </Box>

          {/* ── Toolbar: search + filters ── */}
          <Flex className={styles.toolbar}>
            <Box className={styles.searchField}>
              <TextField
                size="small"
                placeholder={t('mrdContent.searchPlaceholder')}
                icon={<RiSearchLine />}
                value={search}
                onChange={setSearch}
              />
            </Box>
            <Box className={styles.filterSelect}>
              <Select
                label={t('mrdContent.scopeFilter.label')}
                value={scopeFilter}
                onChange={key => setScopeFilter(String(key) as typeof scopeFilter)}
                options={scopeOptions}
              />
            </Box>
            <Box className={styles.filterSelect}>
              <Select
                label={t('mrdContent.stateFilter.label')}
                value={stateFilter}
                onChange={key => setStateFilter(String(key) as typeof stateFilter)}
                options={stateOptions}
              />
            </Box>
            {(search || scopeFilter !== 'All' || stateFilter !== 'All') && (
              <Button
                size="small"
                variant="secondary"
                onPress={() => {
                  setSearch('');
                  setScopeFilter('All');
                  setStateFilter('All');
                }}
              >
                {t('mrdContent.clearFilters')}
              </Button>
            )}
          </Flex>

          {/* ── Table ── */}
          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={`${styles.tableCell} ${styles.headerCell}`}>{t('mrdContent.columns.name')}</th>
                  <th className={`${styles.tableCell} ${styles.headerCell}`}>{t('mrdContent.columns.kind')}</th>
                  <th className={`${styles.tableCell} ${styles.headerCell}`}>{t('mrdContent.columns.group')}</th>
                  <th className={`${styles.tableCell} ${styles.headerCell}`}>{t('mrdContent.columns.plural')}</th>
                  <th className={`${styles.tableCell} ${styles.headerCell}`}>{t('mrdContent.columns.scope')}</th>
                  <th className={`${styles.tableCell} ${styles.headerCell}`}>{t('mrdContent.columns.state')}</th>
                  <th className={`${styles.tableCell} ${styles.headerCell}`}>{t('mrdContent.columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td className={styles.tableCell} colSpan={7} style={{ textAlign: 'center' }}>
                      <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)' }}>
                        {items.length === 0
                          ? t('mrdContent.noMrds')
                          : t('mrdContent.noMatches')}
                      </Text>
                    </td>
                  </tr>
                )}
                {filtered.map(mrd => (
                  <tr
                    key={mrd.metadata?.uid || mrd.metadata?.name}
                    className={styles.clickableRow}
                    onClick={() => openDrawer(mrd)}
                  >
                    <td className={styles.tableCell}>
                      <Text variant="body-small">{mrd.metadata?.name}</Text>
                    </td>
                    <td className={styles.tableCell}>
                      <Text variant="body-small">{mrd.spec?.names?.kind}</Text>
                    </td>
                    <td className={styles.tableCell}>
                      <Text variant="body-small">{mrd.spec?.group}</Text>
                    </td>
                    <td className={styles.tableCell}>
                      <Text variant="body-small">{mrd.spec?.names?.plural}</Text>
                    </td>
                    <td className={styles.tableCell}>
                      <Badge className={mrd.spec?.scope === 'Namespaced' ? styles.scopeChipNamespaced : styles.scopeChipCluster}>
                        {mrd.spec?.scope}
                      </Badge>
                    </td>
                    <td className={styles.tableCell}>
                      <Badge className={mrd.spec?.state === 'Active' ? styles.stateChipActive : styles.stateChipInactive}>
                        {mrd.spec?.state ?? t('common.unknown')}
                      </Badge>
                    </td>
                    <td className={styles.tableCell}>
                      <TooltipTrigger>
                        <ButtonIcon
                          aria-label={t('mrdContent.viewDefinition')}
                          icon={<RiFileTextLine />}
                          size="small"
                          onPress={() => openDrawer(mrd)}
                        />
                        <Tooltip>{t('mrdContent.viewDefinition')}</Tooltip>
                      </TooltipTrigger>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Box mt="2">
            <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)' }}>
              {t('mrdContent.showingCount', { shown: String(filtered.length), total: String(items.length) })}
            </Text>
          </Box>
        </>
      )}

      {/* ── Detail Drawer ── */}
      <SidePanel open={drawerOpen} onClose={closeDrawer} aria-label={t('mrdContent.drawerAriaLabel')}>
        <Box className={styles.drawerBody}>
          {selectedMrd && (
            <>
              {/* Drawer header */}
              <Flex align="center" justify="between" className={styles.drawerHeader}>
                <Box>
                  <Text variant="title-small" weight="bold" style={{ display: 'block' }}>{selectedMrd.metadata?.name}</Text>
                  <Flex gap="2" mt="1">
                    <Badge className={selectedMrd.spec?.scope === 'Namespaced' ? styles.scopeChipNamespaced : styles.scopeChipCluster}>
                      {selectedMrd.spec?.scope}
                    </Badge>
                    <Badge className={selectedMrd.spec?.state === 'Active' ? styles.stateChipActive : styles.stateChipInactive}>
                      {selectedMrd.spec?.state ?? t('common.unknown')}
                    </Badge>
                  </Flex>
                </Box>
                <ButtonIcon aria-label={t('common.close')} icon={<RiCloseLine />} size="small" onPress={closeDrawer} />
              </Flex>

              {/* Tab bar */}
              <Tabs selectedKey={drawerTab} onSelectionChange={key => setDrawerTab(String(key))}>
                <TabList>
                  <Tab id="schema">{t('mrdContent.schemaTab')}</Tab>
                  <Tab id="yaml">{t('mrdContent.rawYamlTab')}</Tab>
                </TabList>

                <TabPanel id="schema">
                  <Box className={styles.drawerContent}>
                    <MrdDefinitionWidget mrd={selectedMrd} />
                  </Box>
                </TabPanel>

                <TabPanel id="yaml">
                  <Flex className={styles.rawYamlActions}>
                    <CopyTextButton text={getRawYaml(selectedMrd)} aria-label={t('resourceDrawer.copyYaml')} />
                    <TooltipTrigger>
                      <ButtonIcon aria-label={t('resourceDrawer.downloadYaml')} icon={<RiDownloadLine />} size="small" onPress={handleYamlDownload} />
                      <Tooltip>{t('resourceDrawer.downloadYaml')}</Tooltip>
                    </TooltipTrigger>
                  </Flex>
                  <Box className={styles.drawerContent} style={{ padding: 'var(--bui-space-4)' }}>
                    <SyntaxHighlighter
                      language="yaml"
                      style={tomorrow}
                      customStyle={{
                        fontSize: '12px',
                        borderRadius: '4px',
                        margin: 0,
                      }}
                    >
                      {getRawYaml(selectedMrd)}
                    </SyntaxHighlighter>
                  </Box>
                </TabPanel>
              </Tabs>
            </>
          )}
        </Box>
      </SidePanel>
    </Box>
  );
};

export default CrossplaneMrdContent;
