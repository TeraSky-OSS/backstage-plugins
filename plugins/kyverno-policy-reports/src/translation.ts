import { createTranslationRef } from '@backstage/frontend-plugin-api';

/** @public */
export const kyvernoPolicyReportsTranslationRef = createTranslationRef({
  id: 'kyverno-policy-reports',
  messages: {
    entityContent: {
      title: 'Kyverno Policy Reports',
    },
    overviewCard: {
      title: 'Kyverno Policy Overview',
      noPermission: "You don't have permissions to view Kyverno Policy Reports",
      resourcesChecked: 'Kubernetes Resource Checked: {{total}}',
      totalChecks: 'Total Checks Run: {{total}}',
      resultCount: '{{label}}: {{total}}',
    },
    resultLabels: {
      error: 'Error',
      fail: 'Fail',
      warn: 'Warn',
      skip: 'Skip',
      pass: 'Pass',
    },
    resultStatus: {
      pass: 'PASS',
      error: 'ERROR',
      fail: 'FAIL',
      skip: 'SKIP',
      warn: 'WARN',
    },
    resultsTable: {
      kind: 'Kind',
      name: 'Name',
      namespace: 'Namespace',
      policy: 'Policy',
      rule: 'Rule',
      message: 'Message',
      category: 'Category',
      result: 'Result',
      policyType: 'Policy Type',
      severity: 'Severity',
      timestamp: 'Timestamp',
    },
    reportsTable: {
      noPermission:
        "You don't have permissions to view the Kyverno Policy Reports",
      title: 'Policy Report Results',
      clusterTitle: 'Cluster: {{clusterName}}',
      detailsTitle: 'Policy Report Details',
      noResults: 'No results found',
      deprecatedBadge: 'deprecated',
      clusterScoped: 'Cluster Scoped',
      columns: {
        type: 'Type',
        name: 'Name',
        namespace: 'Namespace',
        errorCount: 'Error Count',
        failCount: 'Fail Count',
        passCount: 'Pass Count',
        skipCount: 'Skip Count',
        warnCount: 'Warn Count',
      },
    },
    policyPanel: {
      ariaLabel: 'Policy YAML',
      closeAriaLabel: 'Close',
      deprecatedWarning:
        'This policy uses the deprecated Kyverno Policy/ClusterPolicy API (kyverno.io/v1). Consider migrating to the new policy types (policies.kyverno.io/v1).',
      copyAriaLabel: 'Copy policy YAML to clipboard',
      downloadButton: 'Download YAML',
    },
  },
});
