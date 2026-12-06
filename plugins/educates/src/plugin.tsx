import {
  createFrontendPlugin,
  PageBlueprint,
  PluginHeaderActionBlueprint,
  ApiBlueprint,
  coreApis,
  createRouteRef,
} from '@backstage/frontend-plugin-api';
import { RiGraduationCapLine } from '@remixicon/react';
import { EducatesClient, educatesApiRef } from './api/EducatesClient';
import { educatesTranslationRef } from './translation';

const rootRouteRef = createRouteRef();

/** @public */
export const educatesApi = ApiBlueprint.make({
  name: 'educatesApi',
  params: defineParams => defineParams({
    api: educatesApiRef,
    deps: {
      discoveryApi: coreApis.discovery,
      fetchApi: coreApis.fetch,
    },
    factory: ({ discoveryApi, fetchApi }) => new EducatesClient({ discoveryApi, fetchApi }),
  }),
  disabled: false,
});

/** @public */
export const educatesPage = PageBlueprint.make({
  params: {
    title: educatesTranslationRef('page.title'),
    icon: <RiGraduationCapLine />,
    path: '/educates',
    routeRef: rootRouteRef,
    loader: () => import('./components/EducatesPage').then(m => <m.EducatesPage />),
  },
  disabled: false,
});

/** @public */
export const educatesHeaderActions = PluginHeaderActionBlueprint.make({
  params: {
    loader: () => import('./components/EducatesHeaderActions').then(m => <m.EducatesHeaderActions />),
  },
  disabled: false,
});

/** @public */
export const educatesPlugin = createFrontendPlugin({
  pluginId: 'educates',
  extensions: [educatesApi, educatesPage, educatesHeaderActions],
});

export default educatesPlugin;