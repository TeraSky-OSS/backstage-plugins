import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { isScaleopsAvailable } from './components/isScaleopsAvailable';
import { scaleopsTranslationRef } from './translation';

/** @public */
export const scaleopsCard = EntityCardBlueprint.make({
  name: 'scaleops.overview',
  params: {
    filter: isScaleopsAvailable,
    loader: () =>
      import('./components/ScaleopsCard').then(m => <m.ScaleopsCard />),
  },
  disabled: false,
});

/** @public */
export const scaleopsContent = EntityContentBlueprint.make({
  name: 'scaleops.dashboard',
  params: {
    path: '/scaleops',
    title: scaleopsTranslationRef('entityContent.title'),
    filter: isScaleopsAvailable,
    loader: () =>
      import('./components/ScaleOpsDashboard').then(m => (
        <m.ScaleOpsDashboard />
      )),
  },
  disabled: false,
});

/** @public */
export const scaleopsPlugin = createFrontendPlugin({
  pluginId: 'scaleops',
  extensions: [scaleopsCard, scaleopsContent],
});

export default scaleopsPlugin;
