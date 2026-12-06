import { createFrontendPlugin, ApiBlueprint, coreApis } from '@backstage/frontend-plugin-api';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { Entity } from '@backstage/catalog-model';
import { vcfOperationsTranslationRef } from './translation';
import {
  vcfOperationsApiRef,
  VcfOperationsClient,
} from './api/VcfOperationsClient';

const isVCFOperationsAvailable = (entity: Entity) => {
  return Boolean(
    entity.metadata.annotations?.[
      'terasky.backstage.io/vcf-automation-resource-type'
    ],
  );
};

/** @public */
export const vcfOperationsApi = ApiBlueprint.make({
  name: 'vcfOperationsApi',
  params: defineParams =>
    defineParams({
      api: vcfOperationsApiRef,
      deps: {
        discoveryApi: coreApis.discovery,
        fetchApi: coreApis.fetch,
      },
      factory: ({ discoveryApi, fetchApi }) =>
        new VcfOperationsClient({ discoveryApi, fetchApi }),
    }),
  disabled: false,
});

/** @public */
export const vcfOperationsContent = EntityContentBlueprint.make({
  name: 'vcf-operations.content',
  params: {
    path: '/vcf-operations',
    title: vcfOperationsTranslationRef('entityContent.title'),
    filter: isVCFOperationsAvailable,
    loader: () =>
      import('./components/VCFOperationsExplorer').then(m => (
        <m.VCFOperationsExplorer />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfOperationsPlugin = createFrontendPlugin({
  pluginId: 'vcf-operations',
  extensions: [vcfOperationsApi, vcfOperationsContent],
});

export default vcfOperationsPlugin;
