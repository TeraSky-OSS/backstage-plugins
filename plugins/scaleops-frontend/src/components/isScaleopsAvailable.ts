import { Entity } from '@backstage/catalog-model';

/**
 * Returns true when the entity has the Kubernetes label selector annotation ScaleOps uses.
 *
 * @public
 */
export const isScaleopsAvailable = (entity: Entity): boolean => {
  return Boolean(
    entity.metadata.annotations?.['backstage.io/kubernetes-label-selector'],
  );
};
