import { useDevpod } from '../../hooks/useDevpod';
import { CopyTextButton, InfoCard } from '@backstage/core-components';
import { VisuallyHidden } from '../VisuallyHidden';
import { ButtonLink, Flex, Select, TextField } from '@backstage/ui';
import { DevpodIDE } from '../../types';
import { Entity } from '@backstage/catalog-model';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { devpodTranslationRef } from '../../translation';

export const isDevpodAvailable = (entity: Entity): boolean => {
  const sourceAnnotation = entity.metadata?.annotations?.['backstage.io/source-location'] || '';
  return sourceAnnotation.startsWith('url:');
};

export const DevpodComponent = () => {
  const { t } = useTranslationRef(devpodTranslationRef);
  const { hasGitUrl, devpodUrl, selectedIde, setSelectedIde, componentName } = useDevpod();

  const getDevpodCommand = () => {
    // Extract git URL from devpod URL format
    const hashParts = devpodUrl.split('#');
    const encodedGitUrl = hashParts[1]?.split('&')[0] || '';
    const gitUrl = decodeURIComponent(encodedGitUrl);

    // Generate workspace name using component name and random suffix
    const workspaceName = `${componentName}-${Math.random().toString(36).substring(2, 6)}`;

    return `devpod up --source git:${gitUrl} --ide ${selectedIde.toLowerCase()} ${workspaceName}`;
  };

  return (
    <InfoCard title={t('devpodCard.title')}>
      {hasGitUrl ? (
        <Flex direction="column" gap="3" align="start">
          <Select
            label={t('devpodCard.ideLabel')}
            value={selectedIde}
            onChange={key => {
              if (key !== null) setSelectedIde(key as DevpodIDE);
            }}
            options={Object.entries(DevpodIDE).map(([key, value]) => ({
              id: value,
              label: key.toLowerCase().replace('_', ' '),
            }))}
          />
          <p>{t('devpodCard.canBeOpened')}</p>
          <ButtonLink href={devpodUrl} target="_blank" rel="noopener noreferrer">
            {t('devpodCard.openButton')}
            <VisuallyHidden> {t('devpodCard.openButtonHint')}</VisuallyHidden>
          </ButtonLink>
          <Flex align="end" gap="2" style={{ width: '100%' }}>
            <TextField
              label={t('devpodCard.commandLabel')}
              value={getDevpodCommand()}
              isReadOnly
              style={{ width: '100%' }}
            />
            <CopyTextButton text={getDevpodCommand()} aria-label={t('devpodCard.copyCommandAriaLabel')} />
          </Flex>
        </Flex>
      ) : (
        <p>{t('devpodCard.noGitUrl')}</p>
      )}
    </InfoCard>
  );
};
