import { createApp } from '@backstage/frontend-defaults';
import { createRoot } from 'react-dom/client';

import plugin from '../src';

const app = createApp({
  features: [plugin],
});

createRoot(document.getElementById('root')!).render(app.createRoot());
