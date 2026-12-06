import { Entity } from '@backstage/catalog-model';
import { useApi, coreApis } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { showOverview, showResourceGraph, listCompositeResourcesPermission } from '@terasky/backstage-plugin-crossplane-common';
import { hasCrossplaneResourceAnnotation, getAnnotationPrefix } from './annotationUtils';

export const isCrossplaneAvailable = (entity: Entity, annotationPrefix?: string): boolean => {
  return hasCrossplaneResourceAnnotation(entity.metadata.annotations, annotationPrefix);
};

// Create wrapper components that handle the permission checks for content
export const IfCrossplaneOverviewAvailable = (props: { children: JSX.Element }) => {
  const config = useApi(coreApis.config);
  const enablePermissions = config.getOptionalBoolean('crossplane.enablePermissions') ?? false;
  const { allowed } = usePermission({ permission: showOverview });
  
  return allowed || !enablePermissions ? props.children : null;
};

export const IfCrossplaneResourceGraphAvailable = (props: { children: JSX.Element }) => {
  const config = useApi(coreApis.config);
  const enablePermissions = config.getOptionalBoolean('crossplane.enablePermissions') ?? false;
  const { allowed } = usePermission({ permission: showResourceGraph });
  
  return allowed || !enablePermissions ? props.children : null;
};

export const IfCrossplaneResourcesListAvailable = (props: { children: JSX.Element }) => {
  const config = useApi(coreApis.config);
  const enablePermissions = config.getOptionalBoolean('crossplane.enablePermissions') ?? false;
  const { allowed } = usePermission({ permission: listCompositeResourcesPermission });
  
  return allowed || !enablePermissions ? props.children : null;
};

// Create components that provide the condition functions for EntityLayout.Route
export const useResourceGraphAvailable = () => {
  const config = useApi(coreApis.config);
  const annotationPrefix = getAnnotationPrefix(config);
  const enablePermissions = config.getOptionalBoolean('crossplane.enablePermissions') ?? false;
  const { allowed } = usePermission({ permission: showResourceGraph });
  
  return (entity: Entity) => isCrossplaneAvailable(entity, annotationPrefix) && (!enablePermissions || allowed);
};

export const useResourcesListAvailable = () => {
  const config = useApi(coreApis.config);
  const annotationPrefix = getAnnotationPrefix(config);
  const enablePermissions = config.getOptionalBoolean('crossplane.enablePermissions') ?? false;
  const { allowed } = usePermission({ permission: listCompositeResourcesPermission });
  
  return (entity: Entity) => isCrossplaneAvailable(entity, annotationPrefix) && (!enablePermissions || allowed);
};
