import { createTranslationRef } from '@backstage/frontend-plugin-api';

/** @public */
export const entityScaffolderContentTranslationRef = createTranslationRef({
  id: 'entity-scaffolder-content',
  messages: {
    entityContent: {
      title: 'EntityScaffolder',
      crossplaneTitle: 'Scaffolder Content',
    },
    templateGroups: {
      management: 'Management Templates',
      crossplaneDay2: 'Crossplane Day2 Templates',
    },
    workflow: {
      viewAllTemplates: 'View All Templates',
      errorRunningWorkflow: 'Error running workflow',
    },
  },
});
