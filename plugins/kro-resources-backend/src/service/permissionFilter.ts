import { KroResource, KroResourceTableRow } from '@terasky/backstage-plugin-kro-common';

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
  return {
    resources: result.resources.filter(row => {
      if (row.type === 'Instance') return allowed.instances;
      if (row.type === 'RGD') return allowed.rgds;
      return allowed.resources;
    }),
    supportingResources: allowed.rgds ? result.supportingResources : [],
  };
}
