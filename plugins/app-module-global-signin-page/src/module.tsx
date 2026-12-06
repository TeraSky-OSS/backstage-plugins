import { useMemo } from 'react';
import { 
  createFrontendModule, 
  githubAuthApiRef,
  gitlabAuthApiRef,
  microsoftAuthApiRef,
  googleAuthApiRef,
  oktaAuthApiRef,
  oneloginAuthApiRef,
  openshiftAuthApiRef,
  atlassianAuthApiRef,
  bitbucketAuthApiRef,
  bitbucketServerAuthApiRef,
  vmwareCloudAuthApiRef,
  coreApis,
  useApi,
  useTranslationRef,
  type ConfigApi,
  type TranslationFunction,
} from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import { SignInPage } from '@backstage/core-components';
import { spectroCloudAuthApiRef } from '@terasky/backstage-plugin-spectrocloud-auth';
import { vcfSsoAuthApiRef } from '@terasky/backstage-plugin-vcfsso-auth';
import { globalSigninPageTranslationRef } from './translation';

// Define default configurations for each provider
const providerDefaults = {
  github: {
    id: 'github-auth-provider',
    title: 'GitHub',
    apiRef: githubAuthApiRef,
  },
  gitlab: {
    id: 'gitlab-auth-provider',
    title: 'GitLab',
    apiRef: gitlabAuthApiRef,
  },
  microsoft: {
    id: 'microsoft-auth-provider',
    title: 'Microsoft',
    apiRef: microsoftAuthApiRef,
  },
  google: {
    id: 'google-auth-provider',
    title: 'Google',
    apiRef: googleAuthApiRef,
  },
  okta: {
    id: 'okta-auth-provider',
    title: 'Okta',
    apiRef: oktaAuthApiRef,
  },
  onelogin: {
    id: 'onelogin-auth-provider',
    title: 'OneLogin',
    apiRef: oneloginAuthApiRef,
  },
  openshift: {
    id: 'openshift-auth-provider',
    title: 'OpenShift',
    apiRef: openshiftAuthApiRef,
  },
  atlassian: {
    id: 'atlassian-auth-provider',
    title: 'Atlassian',
    apiRef: atlassianAuthApiRef,
  },
  bitbucket: {
    id: 'bitbucket-auth-provider',
    title: 'Bitbucket',
    apiRef: bitbucketAuthApiRef,
  },
  bitbucketServer: {
    id: 'bitbucket-server-auth-provider',
    title: 'Bitbucket Server',
    apiRef: bitbucketServerAuthApiRef,
  },
  vmwareCloud: {
    id: 'vmware-cloud-auth-provider',
    title: 'VMware Cloud',
    apiRef: vmwareCloudAuthApiRef,
  },
  spectrocloud: {
    id: 'spectrocloud-auth-provider',
    title: 'SpectroCloud',
    apiRef: spectroCloudAuthApiRef,
  },
  vcfsso: {
    id: 'vcf-sso-auth-provider',
    title: 'VCF SSO',
    apiRef: vcfSsoAuthApiRef,
  },
};

/**
 * Builds the sign-in providers from config. The default message of each
 * provider comes from the translation ref.
 *
 * @internal
 */
export const buildProviders = (
  config: ConfigApi,
  t: TranslationFunction<typeof globalSigninPageTranslationRef.T>,
) => {
  const providersList: any[] = [];
  
  // Check if guest provider is enabled
  const enableGuestProvider = config.getOptionalBoolean('signinPage.enableGuestProvider') ?? false;
  if (enableGuestProvider) {
    providersList.push('guest');
  }
  
  // Check each provider and add if enabled
  for (const [providerKey, defaults] of Object.entries(providerDefaults)) {
    const enabled = config.getOptionalBoolean(`signinPage.providers.${providerKey}.enabled`) ?? false;
    
    if (enabled) {
      const title = config.getOptionalString(`signinPage.providers.${providerKey}.title`) ?? defaults.title;
      const message =
        config.getOptionalString(`signinPage.providers.${providerKey}.message`) ??
        t('signInPage.providerMessage', { provider: defaults.title });
      
      providersList.push({
        id: defaults.id,
        title,
        message,
        apiRef: defaults.apiRef,
      });
    }
  }
  
  return providersList;
};

// Wrapper component that reads config and builds providers
const ConfigurableSignInPage = (props: any) => {
  const config = useApi(coreApis.config);
  const { t } = useTranslationRef(globalSigninPageTranslationRef);

  const providers = useMemo(() => buildProviders(config, t), [config, t]);

  return <SignInPage {...props} providers={providers} />;
};

const signInPage = SignInPageBlueprint.make({
  params: {
    loader: async () => props => <ConfigurableSignInPage {...props} />,
  },
});

export const appModuleGlobalSigninPage = createFrontendModule({
  pluginId: 'app',
  extensions: [signInPage],
});
