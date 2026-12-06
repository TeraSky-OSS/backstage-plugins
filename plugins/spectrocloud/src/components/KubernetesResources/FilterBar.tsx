import { Box, Button, Select, TextField } from '@backstage/ui';
import { RiSearchLine } from '@remixicon/react';
import { Entity } from '@backstage/catalog-model';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { FilterState, CATEGORIES } from './types';
import {
  extractUniqueKinds,
  extractUniqueNamespaces,
  extractUniqueOwners,
  groupKindsByCategory,
  useCategoryLabel,
} from './utils';
import styles from './KubernetesResources.module.css';
import { spectroCloudTranslationRef } from '../../translation';

interface FilterBarProps {
  entities: Entity[];
  filters: FilterState;
  onFiltersChange: (filters: FilterState) => void;
  annotationPrefix: string;
}

const ALL_OWNERS = '__all__';

export const FilterBar: React.FC<FilterBarProps> = ({
  entities,
  filters,
  onFiltersChange,
  annotationPrefix,
}) => {
  const { t } = useTranslationRef(spectroCloudTranslationRef);
  const getCategoryLabel = useCategoryLabel();
  const uniqueNamespaces = extractUniqueNamespaces(entities, annotationPrefix);
  const uniqueKinds = extractUniqueKinds(entities, annotationPrefix);
  const uniqueOwners = extractUniqueOwners(entities);
  const kindsByCategory = groupKindsByCategory(uniqueKinds, entities, annotationPrefix);

  const categorizedKinds = new Set(Array.from(kindsByCategory.values()).flat());
  const uncategorizedKinds = uniqueKinds.filter(kind => !categorizedKinds.has(kind));
  const kindOptions = [
    ...Array.from(kindsByCategory.entries()).map(([category, kinds]) => ({
      title: getCategoryLabel(category),
      options: kinds.map(kind => ({ id: kind, label: kind })),
    })),
    ...(uncategorizedKinds.length > 0
      ? [{ title: t('kubernetesResources.filters.otherKindsGroup'), options: uncategorizedKinds.map(kind => ({ id: kind, label: kind })) }]
      : []),
  ];

  const handleClearFilters = () => {
    onFiltersChange({
      namespaces: [],
      kubernetesKinds: [],
      categories: [],
      entityKinds: [],
      owner: undefined,
      search: '',
    });
  };

  const hasActiveFilters =
    filters.namespaces.length > 0 ||
    filters.kubernetesKinds.length > 0 ||
    filters.categories.length > 0 ||
    filters.entityKinds.length > 0 ||
    filters.owner ||
    filters.search;

  return (
    <Box className={styles.filterBar}>
      <Box className={styles.filterRow}>
        {/* Namespace Filter */}
        <Select<'multiple'>
          className={styles.filterField}
          size="small"
          label={t('kubernetesResources.filters.namespace')}
          selectionMode="multiple"
          options={uniqueNamespaces.map(ns => ({ id: ns, label: ns }))}
          value={filters.namespaces}
          onChange={value => onFiltersChange({ ...filters, namespaces: value as string[] })}
        />

        {/* Kubernetes Kind Filter */}
        <Select<'multiple'>
          className={styles.filterField}
          size="small"
          label={t('kubernetesResources.filters.kubernetesKind')}
          selectionMode="multiple"
          options={kindOptions}
          value={filters.kubernetesKinds}
          onChange={value => onFiltersChange({ ...filters, kubernetesKinds: value as string[] })}
        />

        {/* Category Filter */}
        <Select<'multiple'>
          className={styles.filterField}
          size="small"
          label={t('kubernetesResources.filters.category')}
          selectionMode="multiple"
          options={Array.from(CATEGORIES).map(category => ({ id: category, label: getCategoryLabel(category) }))}
          value={filters.categories}
          onChange={value => onFiltersChange({ ...filters, categories: value as string[] })}
        />

        {/* Entity Kind Filter */}
        <Select<'multiple'>
          className={styles.filterField}
          size="small"
          label={t('kubernetesResources.filters.entityKind')}
          selectionMode="multiple"
          options={['Component', 'Resource', 'System'].map(kind => ({ id: kind, label: kind }))}
          value={filters.entityKinds}
          onChange={value => onFiltersChange({ ...filters, entityKinds: value as string[] })}
        />

        {/* Owner Filter */}
        <Select
          className={styles.filterField}
          size="small"
          label={t('kubernetesResources.filters.owner')}
          value={filters.owner ?? ALL_OWNERS}
          onChange={key => {
            const value = String(key);
            onFiltersChange({ ...filters, owner: value === ALL_OWNERS ? undefined : value });
          }}
          options={[
            { id: ALL_OWNERS, label: t('kubernetesResources.filters.allOwners') },
            ...uniqueOwners.map(owner => ({ id: owner, label: owner })),
          ]}
        />

        {/* Search Filter */}
        <TextField
          className={styles.filterField}
          size="small"
          label={t('kubernetesResources.filters.search')}
          icon={<RiSearchLine size={16} />}
          value={filters.search}
          onChange={value => onFiltersChange({ ...filters, search: value })}
        />

        {/* Clear Filters Button */}
        {hasActiveFilters && (
          <Button size="small" variant="secondary" onPress={handleClearFilters}>
            {t('kubernetesResources.filters.clearFilters')}
          </Button>
        )}
      </Box>
    </Box>
  );
};
