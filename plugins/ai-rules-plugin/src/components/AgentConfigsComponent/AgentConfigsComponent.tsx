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
import { useAgentConfigs } from '../../hooks/useAgentConfigs';
import { AgentConfig } from '../../types';
import styles from './AgentConfigsComponent.module.css';
import { openFileInRepo } from '../../utils/constructFileUrl';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { aiRulesTranslationRef } from '../../translation';

const LANGUAGE_LABEL: Record<AgentConfig['language'], string> = {
  yaml: 'YAML',
  json: 'JSON',
  typescript: 'TypeScript',
};

const ConfigAccordion = ({ config }: { config: AgentConfig }) => {
  const { t } = useTranslationRef(aiRulesTranslationRef);
  return (
    <Box className={styles.configAccordion} style={{ position: 'relative' }}>
      <Accordion>
        <AccordionTrigger>
          <Flex align="center" gap="2" style={{ flexWrap: 'wrap', paddingRight: 'var(--bui-space-8)' }}>
            <Text weight="bold">{config.agent}</Text>
            <Badge>{config.filePath}</Badge>
            <Badge>{LANGUAGE_LABEL[config.language]}</Badge>
          </Flex>
        </AccordionTrigger>
        <AccordionPanel>
          <div className={styles.codeContainer}>
            <CodeSnippet text={config.content} language={config.language} showLineNumbers />
          </div>
        </AccordionPanel>
      </Accordion>
      {config.gitUrl && (
        <TooltipTrigger>
          <ButtonIcon
            aria-label={t('common.openFileInRepository')}
            icon={<RiExternalLinkLine />}
            size="small"
            variant="tertiary"
            style={{ position: 'absolute', top: 'var(--bui-space-2)', right: 'var(--bui-space-8)' }}
            onPress={() => openFileInRepo(config.gitUrl!, config.filePath)}
          />
          <Tooltip>{t('common.openFileInRepository')}</Tooltip>
        </TooltipTrigger>
      )}
    </Box>
  );
};

export interface AgentConfigsComponentProps {
  title?: string;
}

export const AgentConfigsComponent = ({ title: titleProp }: AgentConfigsComponentProps) => {
  const { t } = useTranslationRef(aiRulesTranslationRef);
  const title = titleProp ?? t('agentConfigs.title');
  const { configs, loading, error, hasGitUrl } = useAgentConfigs();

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
        <EmptyState missing="content" title={t('agentConfigs.errorTitle')} description={error} />
      </InfoCard>
    );
  }

  if (configs.length === 0) {
    return (
      <InfoCard title={title}>
        <EmptyState missing="content" title={t('agentConfigs.emptyTitle')} description={t('agentConfigs.emptyDescription')} />
      </InfoCard>
    );
  }

  return (
    <InfoCard title={title}>
      <Text style={{ color: 'var(--bui-fg-secondary)', display: 'block', marginBottom: 'var(--bui-space-4)' }}>
        {t('agentConfigs.summary', { count: configs.length })}
      </Text>
      {configs.map(config => (
        <ConfigAccordion key={config.filePath} config={config} />
      ))}
    </InfoCard>
  );
};
