import {
  InfoCard,
  Progress,
  EmptyState,
  CodeSnippet,
} from '@backstage/core-components';
import {
  Accordion,
  AccordionPanel,
  AccordionTrigger,
  Badge,
  Box,
  ButtonIcon,
  Flex,
  Text,
  Tooltip,
  TooltipTrigger,
} from '@backstage/ui';
import { RiExternalLinkLine } from '@remixicon/react';
import { useIgnoreFiles } from '../../hooks/useIgnoreFiles';
import { IgnoreFile } from '../../types';
import styles from './IgnoreFilesComponent.module.css';
import { openFileInRepo } from '../../utils/constructFileUrl';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { aiRulesTranslationRef } from '../../translation';

const IgnoreFileAccordion = ({ file }: { file: IgnoreFile }) => {
  const { t } = useTranslationRef(aiRulesTranslationRef);
  const patternCount = file.content.split('\n').filter(l => l.trim() && !l.startsWith('#')).length;
  return (
    <Box className={styles.fileAccordion} style={{ position: 'relative' }}>
      <Accordion>
        <AccordionTrigger>
          <Flex align="center" gap="2" style={{ flexWrap: 'wrap', paddingRight: 'var(--bui-space-8)' }}>
            <Text weight="bold">{file.agent}</Text>
            <Badge>{file.filePath}</Badge>
            <Badge>{t('ignoreFiles.patternCount', { total: String(patternCount) })}</Badge>
          </Flex>
        </AccordionTrigger>
        <AccordionPanel>
          <div className={styles.codeContainer}>
            <CodeSnippet text={file.content} language="bash" showLineNumbers />
          </div>
        </AccordionPanel>
      </Accordion>
      {file.gitUrl && (
        <TooltipTrigger>
          <ButtonIcon
            aria-label={t('common.openFileInRepository')}
            icon={<RiExternalLinkLine />}
            size="small"
            variant="tertiary"
            style={{ position: 'absolute', top: 'var(--bui-space-2)', right: 'var(--bui-space-8)' }}
            onPress={() => openFileInRepo(file.gitUrl!, file.filePath)}
          />
          <Tooltip>{t('common.openFileInRepository')}</Tooltip>
        </TooltipTrigger>
      )}
    </Box>
  );
};

export interface IgnoreFilesComponentProps {
  title?: string;
}

export const IgnoreFilesComponent = ({ title: titleProp }: IgnoreFilesComponentProps) => {
  const { t } = useTranslationRef(aiRulesTranslationRef);
  const title = titleProp ?? t('ignoreFiles.title');
  const { files, loading, error, hasGitUrl } = useIgnoreFiles();

  if (loading) return <InfoCard title={title}><Progress /></InfoCard>;

  if (!hasGitUrl) {
    return (
      <InfoCard title={title}>
        <EmptyState missing="content" title={t('common.noGitRepositoryTitle')} description={t('common.noGitRepositoryDescription')} />
      </InfoCard>
    );
  }

  if (error) {
    return (
      <InfoCard title={title}>
        <EmptyState missing="content" title={t('ignoreFiles.errorTitle')} description={error} />
      </InfoCard>
    );
  }

  if (files.length === 0) {
    return (
      <InfoCard title={title}>
        <EmptyState missing="content" title={t('ignoreFiles.emptyTitle')} description={t('ignoreFiles.emptyDescription')} />
      </InfoCard>
    );
  }

  return (
    <InfoCard title={title}>
      <Text style={{ color: 'var(--bui-fg-secondary)', display: 'block', marginBottom: 'var(--bui-space-4)' }}>
        {t('ignoreFiles.summary', { count: files.length })}
      </Text>
      {files.map(file => (
        <IgnoreFileAccordion key={file.filePath} file={file} />
      ))}
    </InfoCard>
  );
};
