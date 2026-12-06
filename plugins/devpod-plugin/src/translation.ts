import { createTranslationRef } from '@backstage/frontend-plugin-api';

/** @public */
export const devpodTranslationRef = createTranslationRef({
  id: 'devpod',
  messages: {
    devpodCard: {
      title: 'Remote Development',
      ideLabel: 'IDE',
      canBeOpened: 'Your component can be opened in Devpod!',
      openButton: 'Open With DevPod',
      openButtonHint: '(opens in Devpod)',
      commandLabel: 'Command',
      copyCommandAriaLabel: 'Copy command to clipboard',
      noGitUrl: 'No Git source URL found for this component',
    },
  },
});
