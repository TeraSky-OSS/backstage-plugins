import { useState, useMemo, useCallback } from 'react';
import {
  useApi,
  coreApis,
  AppTree,
  Extension,
  TranslationFunction,
  useTranslationRef,
} from '@backstage/frontend-plugin-api';
import {
  Table as BackstageTable,
  TableColumn,
} from '@backstage/core-components';
import {
  Badge,
  Button,
  ButtonIcon,
  Card,
  CardBody,
  Container,
  Flex,
  Select,
  Text,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  TooltipTrigger,
} from '@backstage/ui';
import {
  RiArrowDownSLine,
  RiArrowUpSLine,
  RiCheckboxCircleLine,
  RiCheckLine,
  RiCloseCircleLine,
  RiCloseLine,
  RiContractUpDownLine,
  RiDashboardLine,
  RiExpandUpDownLine,
  RiFileCopyLine,
  RiPuzzleLine,
  RiSearchLine,
  RiShutDownLine,
  RiTableLine,
} from '@remixicon/react';
import styles from './FrontendExtensionsExplorerPage.module.css';
import { SidePanel } from '../SidePanel/SidePanel';
import { frontendExtensionsExplorerTranslationRef } from '../../translation';

type ExplorerT = TranslationFunction<
  typeof frontendExtensionsExplorerTranslationRef.T
>;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ExtensionInfo {
  id: string;
  pluginId: string;
  /** Extension kind, the prefix of the extension ID (e.g. `page`). */
  extensionType: string;
  isDisabled: boolean;
  isInstantiated: boolean;
  attachToId: string;
  attachToInput: string;
  config: unknown;
  dataRefs: string[];
}

type ViewMode = 'cards' | 'table';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const EXTENSION_TYPE_MESSAGE_KEYS = {
  page: 'extensionTypes.page',
  'nav-item': 'extensionTypes.navItem',
  'entity-content': 'extensionTypes.entityContent',
  'entity-card': 'extensionTypes.entityCard',
  'entity-header-card': 'extensionTypes.entityHeaderCard',
  'entity-switch': 'extensionTypes.entitySwitch',
  api: 'extensionTypes.api',
  nav: 'extensionTypes.nav',
  app: 'extensionTypes.app',
  'sign-in-page': 'extensionTypes.signInPage',
  'plugin-header-action': 'extensionTypes.pluginHeaderAction',
  'search-result-list-item': 'extensionTypes.searchResultListItem',
  'search-filter': 'extensionTypes.searchFilter',
  'scaffold-field': 'extensionTypes.scaffoldField',
  'scaffolder-action': 'extensionTypes.scaffolderAction',
  'scaffolder-step': 'extensionTypes.scaffolderStep',
  theme: 'extensionTypes.theme',
  'translation-resource': 'extensionTypes.translationResource',
  'feature-flag': 'extensionTypes.featureFlag',
} as const satisfies Record<string, string>;

/** Placeholder plugin ID for extensions that don't belong to a plugin. */
const CORE_PLUGIN_ID = '(core)';

function normalizeAttachTo(attachTo: Extension<unknown>['attachTo']): { id: string; input: string } {
  if (Array.isArray(attachTo)) {
    return attachTo[0] ?? { id: '', input: '' };
  }
  return attachTo;
}

function getExtensionType(id: string): string {
  return id.split(':')[0];
}

function extensionTypeLabel(prefix: string, t: ExplorerT): string {
  if (Object.hasOwn(EXTENSION_TYPE_MESSAGE_KEYS, prefix)) {
    return t(
      EXTENSION_TYPE_MESSAGE_KEYS[
        prefix as keyof typeof EXTENSION_TYPE_MESSAGE_KEYS
      ],
    );
  }
  // Capitalise each hyphenated word as fallback
  return prefix
    .split('-')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function buildExtensions(tree: AppTree): ExtensionInfo[] {
  const result: ExtensionInfo[] = [];
  for (const [, node] of tree.nodes) {
    const spec = node.spec;
    const attach = spec.attachTo ? normalizeAttachTo(spec.attachTo) : { id: '', input: '' };
    result.push({
      id: spec.id,
      pluginId: spec.plugin?.pluginId ?? CORE_PLUGIN_ID,
      extensionType: getExtensionType(spec.id),
      isDisabled: spec.disabled,
      isInstantiated: !!node.instance,
      attachToId: attach.id,
      attachToInput: attach.input,
      config: spec.config,
      dataRefs: node.instance
        ? Array.from(node.instance.getDataRefs()).map(ref => ref.id)
        : [],
    });
  }
  return result;
}

function pluginLabel(pluginId: string, t: ExplorerT): string {
  return pluginId === CORE_PLUGIN_ID ? t('corePluginId') : pluginId;
}

function formatJson(value: unknown): string {
  if (value === undefined || value === null) return '{}';
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

// ---------------------------------------------------------------------------
// Status helpers
// ---------------------------------------------------------------------------

type ExtensionStatus = 'enabled' | 'disabled' | 'not-running';

function getStatus(ext: ExtensionInfo): ExtensionStatus {
  if (ext.isDisabled) return 'disabled';
  if (!ext.isInstantiated) return 'not-running';
  return 'enabled';
}

function statusDescription(ext: ExtensionInfo, t: ExplorerT): string {
  if (ext.isDisabled) return t('status.disabledDescription');
  if (ext.isInstantiated) return t('status.enabledDescription');
  return t('status.notRunningDescription');
}

function statusLabel(status: ExtensionStatus, t: ExplorerT): string {
  if (status === 'enabled') return t('status.enabled');
  if (status === 'disabled') return t('status.disabled');
  return t('status.notRunning');
}

function statusClassName(status: ExtensionStatus): string {
  if (status === 'enabled') return styles.statusEnabled;
  if (status === 'disabled') return styles.statusDisabled;
  return styles.statusNotRunning;
}

function StatusChip({ ext, className }: { ext: ExtensionInfo; className?: string }) {
  const { t } = useTranslationRef(frontendExtensionsExplorerTranslationRef);
  const status = getStatus(ext);
  return (
    <Badge className={`${statusClassName(status)} ${className ?? ''}`}>
      {statusLabel(status, t)}
    </Badge>
  );
}

function StatusIcon({ ext }: { ext: ExtensionInfo }) {
  const { t } = useTranslationRef(frontendExtensionsExplorerTranslationRef);
  const status = getStatus(ext);
  if (status === 'enabled') {
    return (
      <TooltipTrigger>
        <RiCheckboxCircleLine size={18} className={styles.statusEnabled} />
        <Tooltip>{t('status.enabled')}</Tooltip>
      </TooltipTrigger>
    );
  }
  if (status === 'disabled') {
    return (
      <TooltipTrigger>
        <RiCloseCircleLine size={18} className={styles.statusDisabled} />
        <Tooltip>{t('status.disabled')}</Tooltip>
      </TooltipTrigger>
    );
  }
  return (
    <TooltipTrigger>
      <RiShutDownLine size={18} className={styles.statusNotRunning} />
      <Tooltip>{t('status.notRunningTooltip')}</Tooltip>
    </TooltipTrigger>
  );
}

const TYPE_COLORS: Record<string, string> = {
  page: '#1565c0',
  'nav-item': '#6a1b9a',
  'entity-content': '#00838f',
  'entity-card': '#2e7d32',
  api: '#e65100',
  nav: '#37474f',
  app: '#4a148c',
  'sign-in-page': '#880e4f',
  theme: '#f57f17',
};

function TypeChip({ type, className }: { type: string; className?: string }) {
  const { t } = useTranslationRef(frontendExtensionsExplorerTranslationRef);
  const bgColor = TYPE_COLORS[type] ?? '#546e7a';
  return (
    <Badge
      className={className}
      style={{
        backgroundColor: bgColor,
        color: '#fff',
      }}
    >
      {extensionTypeLabel(type, t)}
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// Extension Detail Drawer
// ---------------------------------------------------------------------------

function ExtensionDetailDrawer({
  ext,
  onClose,
}: {
  ext: ExtensionInfo | null;
  onClose: () => void;
}) {
  const { t } = useTranslationRef(frontendExtensionsExplorerTranslationRef);
  return (
    <SidePanel
      open={!!ext}
      onClose={onClose}
      aria-label={t('drawer.ariaLabel')}
    >
      {ext && (
        <div className={styles.drawerPaper}>
          <div className={styles.drawerHeader}>
            <Text as="h6" className={styles.drawerTitle}>
              {ext.id}
            </Text>
            <ButtonIcon
              aria-label={t('drawer.close')}
              size="small"
              variant="tertiary"
              icon={<RiCloseLine />}
              onPress={onClose}
            />
          </div>

          <hr className={styles.divider} />

          <div className={styles.drawerSection}>
            <Text className={styles.drawerLabel}>{t('drawer.plugin')}</Text>
            <Text style={{ fontFamily: 'monospace' }}>
              {pluginLabel(ext.pluginId, t)}
            </Text>
          </div>

          <div className={styles.drawerSection}>
            <Text className={styles.drawerLabel}>
              {t('drawer.extensionType')}
            </Text>
            <TypeChip type={ext.extensionType} />
          </div>

          <div className={styles.drawerSection}>
            <Text className={styles.drawerLabel}>{t('drawer.status')}</Text>
            <Flex align="center" gap="2">
              <StatusChip ext={ext} />
              <Text style={{ color: 'var(--bui-fg-secondary)' }}>
                {statusDescription(ext, t)}
              </Text>
            </Flex>
          </div>

          <hr className={styles.divider} />

          <div className={styles.drawerSection}>
            <Text className={styles.drawerLabel}>
              {t('drawer.attachesTo')}
            </Text>
            {ext.attachToId ? (
              <Text style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>
                <strong>{ext.attachToId}</strong>
                {ext.attachToInput && (
                  <span style={{ color: 'var(--bui-fg-secondary)' }}>
                    {' '}
                    {t('drawer.attachInput', {
                      input: <em>{ext.attachToInput}</em>,
                    })}
                  </span>
                )}
              </Text>
            ) : (
              <Text style={{ color: 'var(--bui-fg-secondary)' }}>
                {t('drawer.rootNode')}
              </Text>
            )}
          </div>

          {ext.dataRefs.length > 0 && (
            <div className={styles.drawerSection}>
              <Text className={styles.drawerLabel}>
                {t('drawer.outputDataRefs', {
                  total: String(ext.dataRefs.length),
                })}
              </Text>
              <Flex gap="1" style={{ flexWrap: 'wrap' }}>
                {ext.dataRefs.map(ref => (
                  <Badge key={ref} className={styles.dataRefChip}>
                    {ref}
                  </Badge>
                ))}
              </Flex>
            </div>
          )}

          <div className={styles.drawerSection}>
            <Text className={styles.drawerLabel}>
              {t('drawer.currentConfig')}
            </Text>
            {ext.config !== undefined && ext.config !== null ? (
              <pre className={styles.codeBlock}>{formatJson(ext.config)}</pre>
            ) : (
              <Text style={{ color: 'var(--bui-fg-secondary)' }}>
                {t('drawer.noConfig')}
              </Text>
            )}
          </div>
        </div>
      )}
    </SidePanel>
  );
}

// ---------------------------------------------------------------------------
// Stats Bar
// ---------------------------------------------------------------------------

function StatsBar({
  extensions,
  plugins,
}: {
  extensions: ExtensionInfo[];
  plugins: string[];
}) {
  const { t } = useTranslationRef(frontendExtensionsExplorerTranslationRef);
  const enabled = extensions.filter(e => !e.isDisabled && e.isInstantiated).length;
  const disabled = extensions.filter(e => e.isDisabled).length;
  const notRunning = extensions.filter(e => !e.isDisabled && !e.isInstantiated).length;

  const stats = [
    { key: 'plugins', label: t('stats.plugins'), value: plugins.length, color: '#1565c0' },
    {
      key: 'extensions',
      label: t('stats.extensions'),
      value: extensions.length,
      color: '#78909c',
    },
    { key: 'enabled', label: t('stats.enabled'), value: enabled, color: '#2e7d32' },
    { key: 'disabled', label: t('stats.disabled'), value: disabled, color: '#c62828' },
    {
      key: 'notRunning',
      label: t('stats.notRunning'),
      value: notRunning,
      color: '#e65100',
    },
  ];

  return (
    <div className={styles.statsContainer}>
      {stats.map(s => (
        <Card key={s.key} className={styles.statCard}>
          <CardBody>
            <Text className={styles.statNumber} style={{ color: s.color }}>
              {s.value}
            </Text>
            <Text className={styles.statLabel}>{s.label}</Text>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Extension Row (card view)
// ---------------------------------------------------------------------------

function ExtensionRow({
  ext,
  onClick,
}: {
  ext: ExtensionInfo;
  onClick: () => void;
}) {
  const { t } = useTranslationRef(frontendExtensionsExplorerTranslationRef);
  const isDisabled = getStatus(ext) !== 'enabled';
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(ext.id).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }, [ext.id]);

  return (
    <div
      className={styles.extensionRow}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') onClick();
      }}
    >
      <StatusIcon ext={ext} />
      <TooltipTrigger>
        <Text
          className={styles.extensionId}
          style={isDisabled ? { color: 'var(--bui-fg-disabled)' } : undefined}
        >
          {ext.id}
        </Text>
        <Tooltip>{ext.id}</Tooltip>
      </TooltipTrigger>
      <TooltipTrigger>
        <ButtonIcon
          aria-label={
            copied ? t('extensionRow.copiedAriaLabel') : t('extensionRow.copyId')
          }
          size="small"
          variant="tertiary"
          icon={copied ? <RiCheckLine /> : <RiFileCopyLine />}
          onPress={handleCopy}
        />
        <Tooltip>
          {copied ? t('extensionRow.copiedTooltip') : t('extensionRow.copyId')}
        </Tooltip>
      </TooltipTrigger>
      <TypeChip type={ext.extensionType} className={styles.typeChip} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Plugin Card (card view)
// ---------------------------------------------------------------------------

function PluginCard({
  pluginId,
  extensions,
  onExtensionClick,
  isCollapsed,
  onToggleCollapse,
}: {
  pluginId: string;
  extensions: ExtensionInfo[];
  onExtensionClick: (ext: ExtensionInfo) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}) {
  const { t } = useTranslationRef(frontendExtensionsExplorerTranslationRef);
  const enabledCount = extensions.filter(e => getStatus(e) === 'enabled').length;
  const disabledCount = extensions.filter(e => getStatus(e) === 'disabled').length;

  return (
    <Card className={styles.pluginCard}>
      <div
        className={styles.pluginCardHeader}
        onClick={onToggleCollapse}
        role="button"
        tabIndex={0}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') onToggleCollapse();
        }}
      >
        <RiPuzzleLine size={18} className={styles.pluginIcon} />
        <Text className={styles.pluginTitle}>{pluginLabel(pluginId, t)}</Text>
        <Text className={styles.pluginCount}>
          {t('pluginCard.counts', {
            extensions: String(extensions.length),
            enabled: String(enabledCount),
            disabled: String(disabledCount),
          })}
        </Text>
        <ButtonIcon
          aria-label={
            isCollapsed ? t('pluginCard.expand') : t('pluginCard.collapse')
          }
          size="small"
          variant="tertiary"
          icon={isCollapsed ? <RiArrowDownSLine /> : <RiArrowUpSLine />}
          onPress={onToggleCollapse}
        />
      </div>
      {!isCollapsed && (
        <CardBody style={{ padding: 0 }}>
          {extensions.map(ext => (
            <ExtensionRow
              key={ext.id}
              ext={ext}
              onClick={() => onExtensionClick(ext)}
            />
          ))}
        </CardBody>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Table View
// ---------------------------------------------------------------------------

function ExtensionTable({
  extensions,
  onRowClick,
}: {
  extensions: ExtensionInfo[];
  onRowClick: (ext: ExtensionInfo) => void;
}) {
  const { t } = useTranslationRef(frontendExtensionsExplorerTranslationRef);
  const columns: TableColumn<ExtensionInfo>[] = [
    {
      title: t('table.extensionId'),
      field: 'id',
      render: ext => <span className={styles.tableIdCell}>{ext.id}</span>,
    },
    {
      title: t('table.plugin'),
      field: 'pluginId',
      render: ext => (
        <span style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
          {pluginLabel(ext.pluginId, t)}
        </span>
      ),
    },
    {
      title: t('table.type'),
      field: 'extensionType',
      render: ext => <TypeChip type={ext.extensionType} />,
    },
    {
      title: t('table.status'),
      render: ext => (
        <Flex align="center" gap="1">
          <StatusIcon ext={ext} />
          <StatusChip ext={ext} className={styles.statusChip} />
        </Flex>
      ),
    },
    {
      title: t('table.attachTo'),
      render: ext => (
        <span style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>
          {ext.attachToId || '—'}
          {ext.attachToInput && ` → ${ext.attachToInput}`}
        </span>
      ),
    },
    {
      title: t('table.config'),
      render: ext =>
        ext.config !== undefined && ext.config !== null ? (
          <TooltipTrigger>
            <Badge style={{ cursor: 'pointer' }}>
              {t('table.viewConfig')}
            </Badge>
            <Tooltip>
              <pre style={{ fontSize: '0.75rem', whiteSpace: 'pre-wrap', margin: 0 }}>
                {formatJson(ext.config)}
              </pre>
            </Tooltip>
          </TooltipTrigger>
        ) : (
          <span style={{ color: 'var(--bui-fg-secondary)' }}>—</span>
        ),
    },
  ];

  return (
    <BackstageTable
      options={{ search: false, paging: false }}
      columns={columns}
      data={extensions}
      onRowClick={(_event, rowData) => {
        if (rowData) onRowClick(rowData);
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------

export function FrontendExtensionsExplorerPage() {
  const { t } = useTranslationRef(frontendExtensionsExplorerTranslationRef);
  const appTreeApi = useApi(coreApis.appTree);
  const { tree } = appTreeApi.getTree();

  const allExtensions = useMemo(() => buildExtensions(tree), [tree]);

  const allPlugins = useMemo(
    () => Array.from(new Set(allExtensions.map(e => e.pluginId))).sort(),
    [allExtensions],
  );

  const allTypes = useMemo(
    () =>
      Array.from(new Set(allExtensions.map(e => e.extensionType)))
        .map(type => ({ id: type, label: extensionTypeLabel(type, t) }))
        .sort((a, b) => {
          if (a.label < b.label) return -1;
          if (a.label > b.label) return 1;
          return 0;
        }),
    [allExtensions, t],
  );

  const [search, setSearch] = useState('');
  const [filterPlugin, setFilterPlugin] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');
  const [selectedExt, setSelectedExt] = useState<ExtensionInfo | null>(null);
  const [collapsedPlugins, setCollapsedPlugins] = useState<Set<string>>(new Set());

  const togglePlugin = (pluginId: string) => {
    setCollapsedPlugins(prev => {
      const next = new Set(prev);
      if (next.has(pluginId)) next.delete(pluginId);
      else next.add(pluginId);
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return allExtensions.filter(ext => {
      if (q && !ext.id.toLowerCase().includes(q) && !ext.pluginId.toLowerCase().includes(q))
        return false;
      if (filterPlugin !== 'all' && ext.pluginId !== filterPlugin) return false;
      if (filterType !== 'all' && ext.extensionType !== filterType) return false;
      if (filterStatus !== 'all') {
        const s = getStatus(ext);
        if (filterStatus === 'enabled' && s !== 'enabled') return false;
        if (filterStatus === 'disabled' && s !== 'disabled') return false;
        if (filterStatus === 'not-running' && s !== 'not-running') return false;
      }
      return true;
    });
  }, [allExtensions, search, filterPlugin, filterType, filterStatus]);

  const pluginGroups = useMemo(() => {
    const map = new Map<string, ExtensionInfo[]>();
    for (const ext of filtered) {
      const list = map.get(ext.pluginId) ?? [];
      list.push(ext);
      map.set(ext.pluginId, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  const collapseAll = () => {
    setCollapsedPlugins(new Set(pluginGroups.map(([id]) => id)));
  };

  const expandAll = () => {
    setCollapsedPlugins(new Set());
  };

  return (
    <Container>
        <Text style={{ color: 'var(--bui-fg-secondary)', marginBottom: 'var(--bui-space-4)' }}>
          {t('page.subtitle')}
        </Text>

        <StatsBar extensions={allExtensions} plugins={allPlugins} />

        {/* Filter bar */}
        <div className={styles.filtersContainer}>
          <TextField
            className={styles.searchField}
            size="small"
            icon={<RiSearchLine size={16} />}
            placeholder={t('filters.searchPlaceholder')}
            value={search}
            onChange={setSearch}
          />

          <Select
            className={styles.filterSelect}
            size="small"
            label={t('filters.typeLabel')}
            value={filterType}
            onChange={key => setFilterType(String(key))}
            options={[
              { id: 'all', label: t('filters.allTypes') },
              ...allTypes,
            ]}
          />

          <Select
            className={styles.filterSelect}
            size="small"
            label={t('filters.pluginLabel')}
            value={filterPlugin}
            onChange={key => setFilterPlugin(String(key))}
            options={[
              { id: 'all', label: t('filters.allPlugins') },
              ...allPlugins.map(p => ({ id: p, label: pluginLabel(p, t) })),
            ]}
          />

          <Select
            className={styles.filterSelect}
            size="small"
            label={t('filters.statusLabel')}
            value={filterStatus}
            onChange={key => setFilterStatus(String(key))}
            options={[
              { id: 'all', label: t('filters.allStatuses') },
              { id: 'enabled', label: t('status.enabled') },
              { id: 'disabled', label: t('status.disabled') },
              { id: 'not-running', label: t('status.notRunning') },
            ]}
          />

          <ToggleButtonGroup
            className={styles.viewToggle}
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[viewMode]}
            onSelectionChange={keys => {
              const [v] = Array.from(keys);
              if (v) setViewMode(v as ViewMode);
            }}
          >
            <TooltipTrigger>
              <ToggleButton id="cards" aria-label={t('viewMode.cardViewAriaLabel')}>
                <RiDashboardLine size={16} />
              </ToggleButton>
              <Tooltip>{t('viewMode.cardViewTooltip')}</Tooltip>
            </TooltipTrigger>
            <TooltipTrigger>
              <ToggleButton id="table" aria-label={t('viewMode.tableViewAriaLabel')}>
                <RiTableLine size={16} />
              </ToggleButton>
              <Tooltip>{t('viewMode.tableViewTooltip')}</Tooltip>
            </TooltipTrigger>
          </ToggleButtonGroup>
        </div>

        {filtered.length === 0 && (
          <Card className={styles.emptyState}>
            <CardBody>
              <Text style={{ color: 'var(--bui-fg-secondary)' }}>
                {t('emptyState.noMatches')}
              </Text>
            </CardBody>
          </Card>
        )}
        {filtered.length > 0 && viewMode === 'cards' && (
          <>
            <Flex align="center" gap="2" style={{ marginBottom: 'var(--bui-space-2)' }}>
              <Button
                size="small"
                variant="secondary"
                iconStart={<RiContractUpDownLine size={16} />}
                onPress={collapseAll}
              >
                {t('actions.collapseAll')}
              </Button>
              <Button
                size="small"
                variant="secondary"
                iconStart={<RiExpandUpDownLine size={16} />}
                onPress={expandAll}
              >
                {t('actions.expandAll')}
              </Button>
            </Flex>
            <Flex direction="column" gap="0">
              {pluginGroups.map(([pluginId, exts]) => (
                <PluginCard
                  key={pluginId}
                  pluginId={pluginId}
                  extensions={exts}
                  onExtensionClick={setSelectedExt}
                  isCollapsed={collapsedPlugins.has(pluginId)}
                  onToggleCollapse={() => togglePlugin(pluginId)}
                />
              ))}
            </Flex>
          </>
        )}
        {filtered.length > 0 && viewMode === 'table' && (
          <ExtensionTable extensions={filtered} onRowClick={setSelectedExt} />
        )}

        <ExtensionDetailDrawer
          ext={selectedExt}
          onClose={() => setSelectedExt(null)}
        />
    </Container>
  );
}
