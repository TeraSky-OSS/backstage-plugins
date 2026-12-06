import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { entityScaffolderContentTranslationRef } from './translation';

/** @public */
export const entityScaffolderContentExtension = EntityContentBlueprint.make({
  name: 'entity-scaffolder-content',
  params: {
    path: '/scaffolder-content',
    title: entityScaffolderContentTranslationRef('entityContent.title'),
    filter: entity => entity.spec?.type === 'kubernetes-namespace',
    loader: () =>
      import('./components/EntityScaffolderContent').then(m => (
        <m.EntityScaffolderContent
          templateGroupFilters={[
            {
              title: <m.TemplateGroupTitle group="management" />,
              filter: (entity, template) =>
                template.metadata?.labels?.forEntity === 'system' &&
                entity.spec?.type === 'kubernetes-namespace',
            },
          ]}
          buildInitialState={entity => ({
            xrNamespace: entity.metadata.name,
            clusters: [
              entity.metadata?.annotations?.[
                'backstage.io/managed-by-location'
              ]?.split(': ')[1] ?? '',
            ],
          })}
        />
      )),
  },
  disabled: false,
});

/** @public */
export const crossplaneEntityScaffolderContentExtension =
  EntityContentBlueprint.make({
    name: 'entity-scaffolder-content-crossplane',
    params: {
      path: '/crossplane-scaffolder-content',
      title: entityScaffolderContentTranslationRef('entityContent.crossplaneTitle'),
      filter: entity =>
        entity.spec?.type?.toString().startsWith('crossplane') || false,
      loader: () =>
        import('./components/EntityScaffolderContent').then(m => (
          <m.EntityScaffolderContent
            templateGroupFilters={[
              {
                title: <m.TemplateGroupTitle group="crossplaneDay2" />,
                filter: (entity, template) =>
                  template.metadata?.labels?.target === 'component' &&
                  entity.metadata?.annotations?.[
                    'backstage.io/managed-by-location'
                  ]?.split(':')[0] === 'cluster origin',
              },
            ]}
            buildInitialState={entity => ({
              entity: stringifyEntityRef(entity),
            })}
          />
        )),
    },
    disabled: false,
  });

/** @public */
export const entityScaffolderContentPlugin = createFrontendPlugin({
  pluginId: 'entity-scaffolder-content',
  extensions: [
    entityScaffolderContentExtension,
    crossplaneEntityScaffolderContentExtension,
  ],
});

export default entityScaffolderContentPlugin;
