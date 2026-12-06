import {
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { rootRouteRef } from './routes';
import { RiPuzzleLine } from '@remixicon/react';
import { frontendExtensionsExplorerTranslationRef } from './translation';

const frontendExtensionsExplorerPage = PageBlueprint.make({
  params: {
    title: frontendExtensionsExplorerTranslationRef('page.title'),
    icon: <RiPuzzleLine />,
    path: '/frontend-extensions-explorer',
    routeRef: rootRouteRef,
    loader: () =>
      import(
        './components/FrontendExtensionsExplorerPage/FrontendExtensionsExplorerPage'
      ).then(m => <m.FrontendExtensionsExplorerPage />),
  },
});


export const frontendExtensionsExplorerPlugin = createFrontendPlugin({
  pluginId: 'frontend-extensions-explorer',
  extensions: [frontendExtensionsExplorerPage],
  routes: {
    root: rootRouteRef,
  },
});

export default frontendExtensionsExplorerPlugin;
