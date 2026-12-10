import { ReactNode } from 'react';
import {
  SidebarDivider,
  SidebarGroup,
  SidebarItem,
  SidebarScrollWrapper,
  SidebarSpace,
  SidebarSubmenu,
  SidebarSubmenuItem,
} from '@backstage/core-components';
import { compatWrapper } from '@backstage/core-compat-api';
import { Sidebar } from '@backstage/core-components';
import {
  NavContentBlueprint,
  NavContentComponentProps,
} from '@backstage/plugin-app-react';
import { SidebarLogo } from './SidebarLogo';
import { Administration } from '@backstage-community/plugin-rbac';
import { SiKubernetes } from 'react-icons/si';
import {
  FaCloud,
  FaObjectGroup,
  FaProjectDiagram,
  FaServer,
} from 'react-icons/fa';
import { SiOpenapiinitiative } from 'react-icons/si';
import { Text } from '@backstage/ui';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { appTranslationRef } from '../i18n/translation';
import {
  RemixiconComponentType,
  RiAddCircleLine,
  RiBookOpenLine,
  RiGraduationCapLine,
  RiListUnordered,
  RiMenuLine,
  RiPencilLine,
  RiSearchLine,
} from '@remixicon/react';
import { SidebarSearchModal } from '@backstage/plugin-search';
import {
  UserSettingsSignInAvatar,
  Settings as SidebarSettings,
} from '@backstage/plugin-user-settings';

// The legacy sidebar takes icon components that accept MUI's named font
// sizes. Render RemixIcon icons at the sizes MUI's SvgIcon uses for them.
const MUI_ICON_SIZES = {
  small: '1.25rem',
  medium: '1.5rem',
  large: '2.1875rem',
  inherit: '1em',
} as const;
const sidebarIcon = (Icon: RemixiconComponentType) => {
  const SidebarIcon = ({
    fontSize = 'medium',
  }: {
    fontSize?: keyof typeof MUI_ICON_SIZES;
  }) => <Icon size={MUI_ICON_SIZES[fontSize]} />;
  return SidebarIcon;
};
const CreateComponentIcon = sidebarIcon(RiAddCircleLine);
const LibraryBooks = sidebarIcon(RiBookOpenLine);
const SchoolIcon = sidebarIcon(RiGraduationCapLine);
const ListIcon = sidebarIcon(RiListUnordered);
const MenuIcon = sidebarIcon(RiMenuLine);
const EditIcon = sidebarIcon(RiPencilLine);
const SearchIcon = sidebarIcon(RiSearchLine);

/** A bold section label inside a sidebar submenu. */
const SubmenuHeading = ({ children }: { children: ReactNode }) => (
  <Text
    as="p"
    variant="body-small"
    weight="bold"
    // The legacy submenu sets its own (dark) background and foreground colour.
    style={{ padding: '32px 16px 16px 16px', color: 'inherit' }}
  >
    {children}
  </Text>
);

const SidebarContentComponent = ({ navItems }: NavContentComponentProps) => {
  const { t } = useTranslationRef(appTranslationRef);
  // Resolve base paths from each plugin's registered page extension instead of
  // hardcoding them, so links stay correct if a plugin's mount path ever changes.
  // Sub-menu items below only add catalog filter query strings on top of these.
  const takeHref = (id: string, fallback: string) =>
    navItems.take(id)?.href ?? fallback;
  const catalogHref = takeHref('page:catalog', '/catalog');
  const scaffolderHref = takeHref('page:scaffolder', '/create');
  const templateBuilderHref = takeHref(
    'page:template-builder/template-builder-page',
    '/template-builder',
  );
  const spectroDeployHref = takeHref(
    'page:spectrocloud/spectrocloud.cluster-deployment',
    '/spectrocloud/deploy',
  );
  const spectroClustersHref = takeHref(
    'page:spectrocloud/spectrocloud.cluster-viewer',
    '/spectrocloud/clusters',
  );
  const spectroVirtualClustersHref = takeHref(
    'page:spectrocloud/spectrocloud.virtual-cluster-viewer',
    '/spectrocloud/virtualclusters',
  );
  const educatesHref = takeHref('page:educates', '/educates');

  return compatWrapper(
    <Sidebar>
      <SidebarLogo />
      <SidebarGroup
        label={t('sidebar.search')}
        icon={<SearchIcon />}
        to="/search"
      >
        <SidebarSearchModal />
      </SidebarGroup>
      <SidebarDivider />
      <SidebarGroup label={t('sidebar.menu')} icon={<MenuIcon />}>
        {/* Global nav, not org-specific */}
        <SidebarItem
          icon={ListIcon}
          text={t('sidebar.catalog.title')}
          to={catalogHref}
        >
          <SidebarSubmenu title={t('sidebar.catalog.title')}>
            <SubmenuHeading>
              {t('sidebar.catalog.applicationComponents')}
            </SubmenuHeading>
            <SidebarSubmenuItem
              title={t('sidebar.catalog.domains')}
              to={`${catalogHref}?filters[kind]=domain`}
              icon={ListIcon}
            />
            <SidebarSubmenuItem
              title={t('sidebar.catalog.systems')}
              to={`${catalogHref}?filters[kind]=system`}
              icon={ListIcon}
            />
            <SidebarSubmenuItem
              title={t('sidebar.catalog.components')}
              to={`${catalogHref}?filters[kind]=component`}
              icon={ListIcon}
            />

            <SidebarSubmenuItem
              title={t('sidebar.catalog.resources')}
              to={`${catalogHref}?filters[kind]=resource`}
              icon={ListIcon}
            />
            <SidebarDivider />
            <SubmenuHeading>
              {t('sidebar.catalog.documentation')}
            </SubmenuHeading>
            <SidebarSubmenuItem
              icon={LibraryBooks}
              to="docs"
              title={t('sidebar.catalog.techDocs')}
            />
            <SidebarSubmenuItem
              title={t('sidebar.catalog.apiDocs')}
              to={`${catalogHref}?filters[kind]=api`}
              icon={ListIcon}
            />
            <SidebarDivider />
            <SubmenuHeading>
              {t('sidebar.catalog.userManagement')}
            </SubmenuHeading>
            <SidebarSubmenuItem
              title={t('sidebar.catalog.groups')}
              to={`${catalogHref}?filters[kind]=group`}
              icon={ListIcon}
            />
            <SidebarSubmenuItem
              title={t('sidebar.catalog.users')}
              to={`${catalogHref}?filters[kind]=user`}
              icon={ListIcon}
            />
            <SidebarDivider />
            <SubmenuHeading>
              {t('sidebar.catalog.additionalResources')}
            </SubmenuHeading>
            <SidebarSubmenuItem
              title={t('sidebar.catalog.templates')}
              to={`${catalogHref}?filters[kind]=template`}
              icon={ListIcon}
            />
            <SidebarSubmenuItem
              title={t('sidebar.catalog.locations')}
              to={`${catalogHref}?filters[kind]=location`}
              icon={ListIcon}
            />
          </SidebarSubmenu>
        </SidebarItem>
        <SidebarItem icon={SiKubernetes} text={t('sidebar.kubernetes.title')}>
          <SidebarSubmenu title={t('sidebar.kubernetes.title')}>
            <SubmenuHeading>{t('sidebar.kubernetes.core')}</SubmenuHeading>
            <SidebarSubmenuItem
              title={t('sidebar.kubernetes.namespaces')}
              to={`${catalogHref}?filters[kind]=system&filters[type]=kubernetes-namespace`}
              icon={SiKubernetes}
            />
            <SidebarSubmenuItem
              title={t('sidebar.kubernetes.workloads')}
              to={`${catalogHref}?filters[kind]=component&filters[type]=service`}
              icon={SiKubernetes}
            />
            <SidebarSubmenuItem
              title={t('sidebar.kubernetes.crds')}
              to={`${catalogHref}?filters[kind]=api&filters[tags]=crd`}
              icon={SiOpenapiinitiative}
            />
            <SidebarDivider />
            <SubmenuHeading>
              {t('sidebar.kubernetes.crossplane')}
            </SubmenuHeading>

            <SidebarSubmenuItem
              title={t('sidebar.kubernetes.claims')}
              to={`${catalogHref}?filters[kind]=component&filters[type]=crossplane-claim`}
              icon={SiKubernetes}
            />
            <SidebarSubmenuItem
              title={t('sidebar.kubernetes.composites')}
              to={`${catalogHref}?filters[kind]=component&filters[type]=crossplane-xr`}
              icon={SiKubernetes}
            />
            <SidebarSubmenuItem
              title={t('sidebar.kubernetes.xrds')}
              to={`${catalogHref}?filters[kind]=api&filters[tags]=crossplane`}
              icon={SiOpenapiinitiative}
            />
            <SubmenuHeading>{t('sidebar.kubernetes.kro')}</SubmenuHeading>
            <SidebarSubmenuItem
              title={t('sidebar.kubernetes.instances')}
              to={`${catalogHref}?filters[kind]=component&filters[type]=kro-instance`}
              icon={SiKubernetes}
            />
            <SidebarSubmenuItem
              title={t('sidebar.kubernetes.rgds')}
              to={`${catalogHref}?filters[kind]=api&filters[tags]=kro`}
              icon={SiOpenapiinitiative}
            />
          </SidebarSubmenu>
        </SidebarItem>
        <SidebarItem
          icon={SiKubernetes}
          text={t('sidebar.spectro.title')}
          to={spectroDeployHref}
        >
          <SidebarSubmenu title={t('sidebar.spectro.submenuTitle')}>
            <SubmenuHeading>{t('sidebar.spectro.palette')}</SubmenuHeading>
            <SidebarSubmenuItem
              title={t('sidebar.spectro.clusters')}
              to={spectroClustersHref}
              icon={SiKubernetes}
            />
            <SidebarSubmenuItem
              title={t('sidebar.spectro.virtualClusters')}
              to={spectroVirtualClustersHref}
              icon={SiKubernetes}
            />
            {/* <SidebarSubmenuItem
              title="Create Cluster"
              to={spectroDeployHref}
              icon={CreateComponentIcon}
            /> */}
          </SidebarSubmenu>
        </SidebarItem>
        <SidebarItem icon={FaCloud} text={t('sidebar.vcfAutomation.title')}>
          <SidebarSubmenu title={t('sidebar.vcfAutomation.title')}>
            <SubmenuHeading>{t('sidebar.vcfAutomation.title')}</SubmenuHeading>
            <SidebarSubmenuItem
              title={t('sidebar.vcfAutomation.projects')}
              to={`${catalogHref}?filters[kind]=domain&filters[type]=vcf-automation-project`}
              icon={FaProjectDiagram}
            />
            <SidebarSubmenuItem
              title={t('sidebar.vcfAutomation.deployments')}
              to={`${catalogHref}?filters[kind]=system&filters[type]=vcf-automation-deployment`}
              icon={FaObjectGroup}
            />
            <SidebarSubmenuItem
              title={t('sidebar.vcfAutomation.vsphereVms')}
              to={`${catalogHref}?filters[kind]=component&filters[type]=cloud.vsphere.machine`}
              icon={FaServer}
            />
            <SidebarSubmenuItem
              title={t('sidebar.vcfAutomation.supervisorNamespaces')}
              to={`${catalogHref}?filters[kind]=component&filters[type]=cci.supervisor.namespace`}
              icon={SiKubernetes}
            />
            <SidebarSubmenuItem
              title={t('sidebar.vcfAutomation.supervisorResources')}
              to={`${catalogHref}?filters[kind]=component&filters[type]=cci.supervisor.resource`}
              icon={SiKubernetes}
            />
            <SidebarSubmenuItem
              title={t('sidebar.vcfAutomation.otherResources')}
              to={`${catalogHref}?filters[kind]=resource&filters[tags]=vcf-automation-resource`}
              icon={FaCloud}
            />
          </SidebarSubmenu>
        </SidebarItem>
        <SidebarItem
          icon={CreateComponentIcon}
          text={t('sidebar.scaffolder.title')}
        >
          <SidebarSubmenu title={t('sidebar.scaffolder.title')}>
            <SubmenuHeading>{t('sidebar.scaffolder.title')}</SubmenuHeading>
            <SidebarSubmenuItem
              title={t('sidebar.scaffolder.create')}
              to={scaffolderHref}
              icon={CreateComponentIcon}
            />
            <SidebarSubmenuItem
              title={t('sidebar.scaffolder.design')}
              to={templateBuilderHref}
              icon={EditIcon}
            />
            <SidebarSubmenuItem
              title={t('sidebar.catalog.templates')}
              to={`${catalogHref}?filters[kind]=template`}
              icon={ListIcon}
            />
          </SidebarSubmenu>
        </SidebarItem>
        <SidebarItem
          icon={SchoolIcon}
          to={educatesHref}
          text={t('sidebar.workshops')}
        />
        {/* End global nav */}
        <SidebarDivider />
        <SidebarScrollWrapper>
          {/* Items in this group will be scrollable if they run out of space */}
        </SidebarScrollWrapper>
      </SidebarGroup>
      <SidebarSpace />
      <SidebarDivider />
      <SidebarGroup
        label={t('sidebar.settings')}
        icon={<UserSettingsSignInAvatar />}
        to="/settings"
      >
        <SidebarSettings />
      </SidebarGroup>
      <Administration />
    </Sidebar>,
  );
};

export const SidebarContent: ReturnType<typeof NavContentBlueprint.make> =
  NavContentBlueprint.make({
    params: {
      component: SidebarContentComponent,
    },
  });
