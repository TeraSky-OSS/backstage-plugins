import { createTranslationRef } from '@backstage/frontend-plugin-api';

/**
 * Translation messages for the Kubernetes resources plugin.
 *
 * @public
 */
export const kubernetesResourcesTranslationRef = createTranslationRef({
  id: 'kubernetes-resources',
  messages: {
    entityContent: {
      graphTitle: 'Resource Graph',
      tableTitle: 'Resource Table',
    },
    resourceTable: {
      title: 'Kubernetes Resources',
      noPermission: 'You do not have permission to view Kubernetes resources.',
      columns: {
        name: 'Name',
        namespace: 'Namespace',
        conditions: 'Conditions',
        actions: 'Actions',
      },
      viewYamlButton: 'YAML',
      viewEventsButton: 'Events',
    },
    resourceGraph: {
      noPermission: "You don't have permissions to view the resource graph",
      actionsTitle: 'Actions',
    },
    detailsPanel: {
      ariaLabel: 'Details',
      closeAriaLabel: 'Close',
      manifestTitle: 'Kubernetes Manifest',
      eventsTitle: 'Kubernetes Events',
      copyManifestAriaLabel: 'Copy manifest to clipboard',
      downloadYamlButton: 'Download YAML',
    },
    eventsTable: {
      columns: {
        type: 'Type',
        reason: 'Reason',
        message: 'Message',
        firstSeen: 'First Seen',
        lastSeen: 'Last Seen',
      },
    },
  },
});
