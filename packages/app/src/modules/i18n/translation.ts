import { createTranslationRef } from '@backstage/frontend-plugin-api';

/**
 * Text owned by the app itself (the sidebar and the home page widget).
 * English lives here; `yarn translations:export` writes it to
 * `translations/messages/app.en.json` next to the plugins' messages, and a
 * translated `app.<lang>.json` is wired up by `yarn translations:import`.
 */
export const appTranslationRef = createTranslationRef({
  id: 'app',
  messages: {
    sidebar: {
      home: 'Home',
      search: 'Search',
      menu: 'Menu',
      settings: 'Settings',
      catalog: {
        title: 'Catalog',
        applicationComponents: 'Application Components',
        domains: 'Domains',
        systems: 'Systems',
        components: 'Components',
        resources: 'Resources',
        documentation: 'Documentation',
        techDocs: 'Tech Docs',
        apiDocs: 'API Docs',
        userManagement: 'User Management',
        groups: 'Groups',
        users: 'Users',
        additionalResources: 'Additional Resources',
        templates: 'Templates',
        locations: 'Locations',
      },
      kubernetes: {
        title: 'Kubernetes',
        core: 'Core Kubernetes',
        namespaces: 'Namespaces',
        workloads: 'Workloads',
        crds: 'CRDs',
        crossplane: 'Crossplane',
        claims: 'Claims',
        composites: 'Composites',
        xrds: 'XRDs',
        kro: 'KRO',
        instances: 'Instances',
        rgds: 'RGDs',
      },
      spectro: {
        title: 'Spectro',
        submenuTitle: 'Spectro Cloud',
        palette: 'Spectro Cloud Palette',
        clusters: 'Clusters',
        virtualClusters: 'Virtual Clusters',
      },
      vcfAutomation: {
        title: 'VCF Automation',
        projects: 'Projects',
        deployments: 'Deployments',
        vsphereVms: 'vSphere VMs',
        supervisorNamespaces: 'Supervisor Namespaces',
        supervisorResources: 'Supervisor Resources',
        otherResources: 'Other Resources',
      },
      scaffolder: {
        title: 'Scaffolder',
        create: 'Create',
        design: 'Design',
        templates: 'Templates',
      },
      workshops: 'Workshops',
    },
    home: {
      gettingStarted: {
        content: `## Welcome to Backstage! 👋

Backstage is your developer portal — a single place to manage all your
software, services, and documentation.

### Quick Start

- **Explore the catalog** — Browse all your organization's software in
  the [Software Catalog](/catalog)
- **Create something new** — Use a [Software Template](/create) to
  scaffold a new project in minutes
- **Read the docs** — Find technical documentation for any service
  right from its catalog page

### Helpful Links

- [Backstage Documentation](https://backstage.io/docs)
- [Customizing Your Homepage](https://backstage.io/docs/getting-started/homepage)
- [Adding Plugins](https://backstage.io/docs/plugins)

### How to Edit This Card

This widget is defined in \`packages/app/src/modules/home/homeModule.tsx\`
and its text in \`packages/app/src/modules/i18n/translation.ts\`.
You can update the markdown content there to welcome your team with
your own links and getting started tips.

To remove this card entirely, delete the getting started widget and
remove it from the home module's extensions array.
`,
      },
    },
  },
});
