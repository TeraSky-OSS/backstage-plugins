import { createFrontendPlugin, ApiBlueprint, coreApis } from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { Entity } from '@backstage/catalog-model';
import { vcfAutomationApiRef, VcfAutomationClient } from './api';
import { vcfAutomationTranslationRef } from './translation';

const isVCFDeployment = (entity: Entity) => {
  return entity.spec?.type === 'vcf-automation-deployment';
};

const isVCFVSphereVM = (entity: Entity) => {
  const typeValue = entity.spec?.type;

  if (typeof typeValue === 'string') {
    return typeValue.toLowerCase() === 'cloud.vsphere.machine';
  }
  return false;
};

const isVCFProject = (entity: Entity) => {
  return entity.spec?.type === 'vcf-automation-project';
};

const isVCFGenericResource = (entity: Entity) => {
  return (
    (entity.metadata.tags?.includes('vcf-automation-resource') &&
      entity.kind === 'Resource') ||
    false
  );
};

const isVCFCCINamespace = (entity: Entity) => {
  const typeValue = entity.spec?.type;

  if (typeof typeValue === 'string') {
    return typeValue.toLowerCase() === 'cci.supervisor.namespace';
  }
  return false;
};

const isVCFCCIResource = (entity: Entity) => {
  const typeValue = entity.spec?.type;

  if (typeof typeValue === 'string') {
    return typeValue.toLowerCase() === 'cci.supervisor.resource';
  }
  return false;
};

/** @public */
export const vcfAutomationApi = ApiBlueprint.make({
  name: 'vcfAutomationApi',
  params: defineParams =>
    defineParams({
      api: vcfAutomationApiRef,
      deps: {
        discoveryApi: coreApis.discovery,
        identityApi: coreApis.identity,
      },
      factory: ({ discoveryApi, identityApi }) =>
        new VcfAutomationClient({ discoveryApi, identityApi }),
    }),
  disabled: false,
});

/** @public */
export const vcfDeploymentOverviewCard = EntityCardBlueprint.make({
  name: 'vcf-automation.deployment-overview',
  params: {
    filter: isVCFDeployment,
    loader: () =>
      import('./components/VCFAutomationDeploymentOverview').then(m => (
        <m.VCFAutomationDeploymentOverview />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfDeploymentContent = EntityContentBlueprint.make({
  name: 'vcf-automation.deployment-details',
  params: {
    path: '/vcf-automation-deployment',
    title: vcfAutomationTranslationRef('entityContent.deploymentDetails'),
    filter: isVCFDeployment,
    loader: () =>
      import('./components/VCFAutomationDeploymentDetails').then(m => (
        <m.VCFAutomationDeploymentDetails />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfVSphereVMOverviewCard = EntityCardBlueprint.make({
  name: 'vcf-automation.vsphere-vm-overview',
  params: {
    filter: isVCFVSphereVM,
    loader: () =>
      import('./components/VCFAutomationVSphereVMOverview').then(m => (
        <m.VCFAutomationVSphereVMOverview />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfVSphereVMContent = EntityContentBlueprint.make({
  name: 'vcf-automation.vsphere-vm-details',
  params: {
    path: '/vcf-automation-vsphere-vm',
    title: vcfAutomationTranslationRef('entityContent.vsphereVmDetails'),
    filter: isVCFVSphereVM,
    loader: () =>
      import('./components/VCFAutomationVSphereVMDetails').then(m => (
        <m.VCFAutomationVSphereVMDetails />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfProjectOverviewCard = EntityCardBlueprint.make({
  name: 'vcf-automation.project-overview',
  params: {
    filter: isVCFProject,
    loader: () =>
      import('./components/VCFAutomationProjectOverview').then(m => (
        <m.VCFAutomationProjectOverview />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfProjectContent = EntityContentBlueprint.make({
  name: 'vcf-automation.project-details',
  params: {
    path: '/vcf-automation-project',
    title: vcfAutomationTranslationRef('entityContent.projectDetails'),
    filter: isVCFProject,
    loader: () =>
      import('./components/VCFAutomationProjectDetails').then(m => (
        <m.VCFAutomationProjectDetails />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfGenericResourceOverviewCard = EntityCardBlueprint.make({
  name: 'vcf-automation.generic-resource-overview',
  params: {
    filter: isVCFGenericResource,
    loader: () =>
      import('./components/VCFAutomationGenericResourceOverview').then(m => (
        <m.VCFAutomationGenericResourceOverview />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfGenericResourceContent = EntityContentBlueprint.make({
  name: 'vcf-automation.generic-resource-details',
  params: {
    path: '/vcf-automation-generic-resource',
    title: vcfAutomationTranslationRef('entityContent.genericResourceDetails'),
    filter: isVCFGenericResource,
    loader: () =>
      import('./components/VCFAutomationGenericResourceDetails').then(m => (
        <m.VCFAutomationGenericResourceDetails />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfCCINamespaceOverviewCard = EntityCardBlueprint.make({
  name: 'vcf-automation.cci-namespace-overview',
  params: {
    filter: isVCFCCINamespace,
    loader: () =>
      import('./components/VCFAutomationCCINamespaceOverview').then(m => (
        <m.VCFAutomationCCINamespaceOverview />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfCCINamespaceContent = EntityContentBlueprint.make({
  name: 'vcf-automation.cci-namespace-details',
  params: {
    path: '/vcf-automation-cci-namespace',
    title: vcfAutomationTranslationRef('entityContent.cciNamespaceDetails'),
    filter: isVCFCCINamespace,
    loader: () =>
      import('./components/VCFAutomationCCINamespaceDetails').then(m => (
        <m.VCFAutomationCCINamespaceDetails />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfCCIResourceOverviewCard = EntityCardBlueprint.make({
  name: 'vcf-automation.cci-resource-overview',
  params: {
    filter: isVCFCCIResource,
    loader: () =>
      import('./components/VCFAutomationCCIResourceOverview').then(m => (
        <m.VCFAutomationCCIResourceOverview />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfCCIResourceContent = EntityContentBlueprint.make({
  name: 'vcf-automation.cci-resource-details',
  params: {
    path: '/vcf-automation-cci-resource',
    title: vcfAutomationTranslationRef('entityContent.cciResourceDetails'),
    filter: isVCFCCIResource,
    loader: () =>
      import('./components/VCFAutomationCCIResourceDetails').then(m => (
        <m.VCFAutomationCCIResourceDetails />
      )),
  },
  disabled: false,
});

/** @public */
export const vcfAutomationPlugin = createFrontendPlugin({
  pluginId: 'vcf-automation',
  extensions: [
    vcfAutomationApi,
    vcfDeploymentOverviewCard,
    vcfDeploymentContent,
    vcfVSphereVMOverviewCard,
    vcfVSphereVMContent,
    vcfProjectOverviewCard,
    vcfProjectContent,
    vcfGenericResourceOverviewCard,
    vcfGenericResourceContent,
    vcfCCINamespaceOverviewCard,
    vcfCCINamespaceContent,
    vcfCCIResourceOverviewCard,
    vcfCCIResourceContent,
  ],
});

export default vcfAutomationPlugin;
