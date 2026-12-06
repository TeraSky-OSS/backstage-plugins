import { render, screen } from '@testing-library/react';
import {
  coreApis,
  TranslationApi,
  useTranslationRef,
} from '@backstage/frontend-plugin-api';
import { mockApis, TestApiProvider } from '@backstage/frontend-test-utils';
import { spectroCloudTranslationRef } from './index';

const DeployTitle = () => {
  const { t } = useTranslationRef(spectroCloudTranslationRef);
  return <span>{t('pages.clusterDeployment.title')}</span>;
};

describe('spectroCloudTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(spectroCloudTranslationRef.id).toBe('spectrocloud');
  });

  it('renders the default English messages', () => {
    render(
      <TestApiProvider apis={[mockApis.translation(), mockApis.error()]}>
        <DeployTitle />
      </TestApiProvider>,
    );
    expect(screen.getByText('Deploy Cluster')).toBeInTheDocument();
  });

  it('lets a custom translation override a message', () => {
    const defaults = mockApis.translation();
    const custom: TranslationApi = {
      getTranslation: ref => {
        const snapshot = defaults.getTranslation(ref);
        const t = ((key: string, ...rest: unknown[]) =>
          key === 'pages.clusterDeployment.title'
            ? 'Cluster bereitstellen'
            : (snapshot.t as any)(key, ...rest)) as typeof snapshot.t;
        return { ...snapshot, t };
      },
      translation$: ref => defaults.translation$(ref),
    };

    render(
      <TestApiProvider
        apis={[[coreApis.translation, custom], mockApis.error()]}
      >
        <DeployTitle />
      </TestApiProvider>,
    );
    expect(screen.getByText('Cluster bereitstellen')).toBeInTheDocument();
    expect(screen.queryByText('Deploy Cluster')).not.toBeInTheDocument();
  });
});
