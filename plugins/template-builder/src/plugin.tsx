import {
  createFrontendPlugin,
  PageBlueprint,
  ApiBlueprint,
  coreApis,
} from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { RiHammerLine } from '@remixicon/react';
import { rootRouteRef, editTemplateRouteRef } from './routes';
import { templateBuilderApiRef, DefaultTemplateBuilderApi } from './api';
import { templateBuilderTranslationRef } from './translation';
import './index.css'; // Global styles for Monaco widgets - MUST load first!

/** @public */
export const templateBuilderApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: templateBuilderApiRef,
      deps: {
        discoveryApi: coreApis.discovery,
        fetchApi: coreApis.fetch,
        catalogApi: catalogApiRef,
      },
      factory: ({ discoveryApi, fetchApi, catalogApi }) =>
        new DefaultTemplateBuilderApi({ discoveryApi, fetchApi, catalogApi }),
    }),
});

/** @public */
export const templateBuilderPage = PageBlueprint.make({
  name: 'template-builder-page',
  params: {
    path: '/template-builder',
    routeRef: rootRouteRef,
    loader: () =>
      import('./components/TemplateBuilderPage').then(m => (
        <m.TemplateBuilderPage />
      )),
  },
});

/** @public */
export const templateBuilderEditPage = PageBlueprint.make({
  name: 'template-builder-edit-page',
  params: {
    title: templateBuilderTranslationRef('page.title'),
    icon: <RiHammerLine />,
    path: '/template-builder/edit/:namespace/:kind/:name',
    routeRef: editTemplateRouteRef,
    loader: () =>
      import('./components/TemplateBuilderPage').then(m => (
        <m.TemplateBuilderPage />
      )),
  },
});

/** @public */
export const templateEditorEntityCard = EntityCardBlueprint.make({
  name: 'template-editor',
  params: {
    filter: 'kind:template',
    loader: () =>
      import('./components/TemplateEditorCard').then(m => (
        <m.TemplateEditorCard />
      )),
  },
});

/** @public */
export const templateBuilderPlugin = createFrontendPlugin({
  pluginId: 'template-builder',
  extensions: [
    templateBuilderApi,
    templateBuilderPage,
    templateBuilderEditPage,
    templateEditorEntityCard,
  ],
  routes: {
    root: rootRouteRef,
    editTemplate: editTemplateRouteRef,
  },
});

export default templateBuilderPlugin;
