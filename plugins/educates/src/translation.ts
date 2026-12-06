import { createTranslationRef } from '@backstage/frontend-plugin-api';

/** @public */
export const educatesTranslationRef = createTranslationRef({
  id: 'educates',
  messages: {
    page: {
      title: 'Educates Workshops',
      noPortals: 'No training portals available.',
      noPortalsOrPermission:
        "No training portals available or you don't have permission to view any portals.",
    },
    links: {
      homepage: 'Educates Homepage',
      documentation: 'Educates Documentation',
      hub: 'Educates Hub',
      githubRepository: 'Educates GitHub Repository',
    },
    portalHeader: {
      logoAlt: '{{name}} logo',
      workshopCount_one: '({{count}} workshop)',
      workshopCount_other: '({{count}} workshops)',
      activeSessions: 'Active Sessions: {{allocated}} / {{maximum}}',
      unlimitedSessions: 'Unlimited',
      collapse: 'Collapse',
      expand: 'Expand',
    },
    workshopCard: {
      noPermission: 'You do not have permission to start this workshop',
      noCapacity: 'No available capacity for this workshop',
      startButton: 'Start Workshop',
      available: 'Available: {{available}} / {{capacity}}',
    },
  },
});
