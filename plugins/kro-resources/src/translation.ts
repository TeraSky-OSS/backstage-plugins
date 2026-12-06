import { createTranslationRef } from '@backstage/frontend-plugin-api';

/**
 * Translation messages for the kro resources plugin.
 *
 * The key structure is kept in step with the Crossplane resources plugin
 * (`crossplaneResourcesTranslationRef`) wherever the two plugins show the
 * same UI.
 *
 * @public
 */
export const kroResourcesTranslationRef = createTranslationRef({
  id: 'kro-resources',
  messages: {
    entityContent: {
      resourcesTable: 'Resources Table',
      resourcesGraph: 'Resources Graph',
    },
    common: {
      unknown: 'Unknown',
      loading: 'Loading...',
      close: 'Close',
      notApplicable: 'N/A',
      noConditions: 'No Conditions',
      clusterScoped: 'Cluster-Scoped',
    },
    condition: {
      type: 'Condition: {{type}}',
      status: 'Status: {{status}}',
      reason: 'Reason: {{reason}}',
      lastTransition: 'Last Transition: {{time}}',
      lastTransitionTime: 'Last Transition Time: {{time}}',
      message: 'Message: {{message}}',
    },
    relativeTime: {
      seconds_one: '{{count}} second ago',
      seconds_other: '{{count}} seconds ago',
      minutes_one: '{{count}} minute ago',
      minutes_other: '{{count}} minutes ago',
      hours_one: '{{count}} hour ago',
      hours_other: '{{count}} hours ago',
      days_one: '{{count}} day ago',
      days_other: '{{count}} days ago',
      months_one: '{{count}} month ago',
      months_other: '{{count}} months ago',
      years_one: '{{count}} year ago',
      years_other: '{{count}} years ago',
    },
    relativeTimeShort: {
      days: '{{count}}d ago',
      hours: '{{count}}h ago',
      minutes: '{{count}}m ago',
      seconds: '{{count}}s ago',
    },
    overviewCard: {
      title: 'KRO Overview',
      noPermission: "You don't have permissions to view KRO resources",
      rgdName: 'RGD Name',
      rgdState: 'RGD State',
      instanceName: 'Instance Name',
      instanceState: 'Instance State',
      namespace: 'Namespace',
      cluster: 'Cluster',
      rgdApiVersion: 'RGD API Version',
      reconcilePaused: 'Reconciliation is paused for this instance',
    },
    resourcesTable: {
      title: 'Resources ({{count}})',
      noPermission: "You don't have permissions to view KRO resources",
      noResources: 'No resources found',
      columns: {
        type: 'Type',
        name: 'Name',
        namespace: 'Namespace',
        group: 'Group',
        kind: 'Kind',
        status: 'Status',
        created: 'Created',
        actions: 'Actions',
      },
      filter: {
        ariaLabel: 'Filter {{column}}',
        searchPlaceholder: 'Search...',
        all: 'All',
      },
      statusFilter: {
        synced: 'Synced',
        ready: 'Ready',
        notSynced: 'Not Synced',
        notReady: 'Not Ready',
      },
      clusterScopedFilter: 'Cluster-scoped',
      namespaceTooltip: 'Namespace: {{namespace}}',
      clusterScopedResource: 'Cluster-scoped resource',
      clusterScopedNoNamespace: 'Cluster-scoped resource (no namespace)',
      expand: 'Expand',
      collapse: 'Collapse',
      viewGraph: 'View Graph',
      viewYamlAndEvents: 'View YAML & Events',
      external: 'EXTERNAL',
      externalTooltip: 'External Reference - Not managed by KRO',
      paused: 'Paused',
      pausedTooltip:
        'Reconciliation is paused for this instance (kro.run/reconcile: disabled)',
    },
    supportingResources: {
      title: 'Supporting Resources',
      noPermission: "You don't have permissions to view supporting resources",
      noResources: 'No supporting resources found',
    },
    resourceDrawer: {
      ariaLabel: 'Resource details',
      titleFallback: 'Resource Details',
      manifestTab: 'Kubernetes Manifest',
      eventsTab: 'Kubernetes Events',
      copyYaml: 'Copy YAML to clipboard',
      downloadYaml: 'Download YAML',
      eventColumns: {
        type: 'Type',
        reason: 'Reason',
        age: 'Age',
        message: 'Message',
      },
      noEvents: 'No events found for this resource',
    },
    resourceGraph: {
      title: 'KRO Resource Graph',
      noPermission: "You don't have permissions to view the resource graph",
      node: {
        externalRef: 'External Ref',
      },
    },
  },
});
