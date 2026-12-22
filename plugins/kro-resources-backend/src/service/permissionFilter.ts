import {
  KroResource,
  KroResourceTableRow,
  showEventsInstancesPermission,
  showEventsRGDsPermission,
  showEventsResourcesPermission,
} from '@terasky/backstage-plugin-kro-common';

/** Which of the kro list permissions the caller was granted. */
export interface KroListDecisions {
  instances: boolean;
  rgds: boolean;
  resources: boolean;
}

/**
 * Removes the parts of a getResources result the caller is not allowed to
 * list. Instance rows need kro.instances.list, managed and external resource
 * rows need kro.resources.list, and the supporting resources (the RGD, its
 * GraphRevisions and the instance CRD) need kro.rgds.list.
 */
export function filterResourcesByPermission(
  result: { resources: KroResourceTableRow[]; supportingResources: KroResource[] },
  allowed: KroListDecisions,
): { resources: KroResourceTableRow[]; supportingResources: KroResource[] } {
  const kept = result.resources.filter(row => {
    if (row.type === 'Instance') return allowed.instances;
    if (row.type === 'RGD') return allowed.rgds;
    return allowed.resources;
  });

  // The table only starts from rows without a parent. When a parent row was
  // removed above, show its kept children at the top level instead of
  // leaving them unreachable.
  const keptIds = new Set(kept.map(rowId));
  const resources = kept.map(row =>
    row.parentId && !keptIds.has(row.parentId)
      ? { ...row, parentId: undefined, level: 0 }
      : row,
  );

  return {
    resources,
    supportingResources: allowed.rgds ? result.supportingResources : [],
  };
}

/** The ID the table uses for a row, matching the IDs used in parentId. */
function rowId(row: KroResourceTableRow): string {
  return row.resource?.metadata?.uid || `${row.kind}-${row.name}`;
}

/**
 * Picks the events permission for a resource. RGDs are recognised by kind.
 * KRO instances can have any kind, so the caller says whether the resource
 * is an instance; the legacy `Application` kind is always an instance.
 */
export function eventsPermissionFor(resourceKind: string, isInstance: boolean) {
  if (resourceKind === 'ResourceGraphDefinition') {
    return showEventsRGDsPermission;
  }
  if (isInstance || resourceKind === 'Application') {
    return showEventsInstancesPermission;
  }
  return showEventsResourcesPermission;
}
