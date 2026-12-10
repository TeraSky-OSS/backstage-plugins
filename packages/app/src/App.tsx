import { createApp } from '@backstage/frontend-defaults';
import { navModule } from './modules/nav';
// import { rootRedirectModule } from './modules/rootRedirect'; // disabled in favor of the home page, see app-config.yaml `app.extensions` -> page:home
import { homeModule } from './modules/home';
import { i18nModule } from './modules/i18n';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import {
  builtinThemeDark,
  builtinThemeLight,
  teraskyThemeLight,
  teraskyThemeDark,
} from './theme';

export default createApp({
  features: [
    createFrontendModule({
      pluginId: 'app',
      extensions: [
        teraskyThemeLight,
        teraskyThemeDark,
        builtinThemeLight,
        builtinThemeDark,
      ],
    }),
    homeModule,
    navModule,
    i18nModule,
  ],
});
