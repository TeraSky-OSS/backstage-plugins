import { useState } from 'react';
import {
  InfoCard,
  Progress,
  EmptyState,
  MarkdownContent,
  CodeSnippet,
} from '@backstage/core-components';
import {
  Accordion,
  AccordionPanel,
  AccordionTrigger,
  Badge,
  Box,
  ButtonIcon,
  Card,
  CardBody,
  Text,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  TooltipTrigger,
} from '@backstage/ui';
import { RiExternalLinkLine } from '@remixicon/react';
import { useSkills } from '../../hooks/useSkills';
import { AgentSkill } from '../../types';
import styles from './AgentSkillsComponent.module.css';
import { openFileInRepo } from '../../utils/constructFileUrl';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { aiRulesTranslationRef } from '../../translation';

const SOURCE_LABEL_KEYS = {
  'cross-client': 'agentSkills.sources.crossClient',
  'claude': 'agentSkills.sources.claude',
  'cursor': 'agentSkills.sources.cursor',
} as const satisfies Record<AgentSkill['source'], string>;

const SkillContentViewer = ({ content }: { content: string }) => {
  const { t } = useTranslationRef(aiRulesTranslationRef);
  const [view, setView] = useState<'rendered' | 'raw'>('rendered');
  return (
    <div>
      <ToggleButtonGroup
        className={styles.viewToggle}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[view]}
        onSelectionChange={keys => {
          const [v] = Array.from(keys);
          if (v) setView(v as 'rendered' | 'raw');
        }}
      >
        <ToggleButton id="rendered" size="small">{t('common.renderedView')}</ToggleButton>
        <ToggleButton id="raw" size="small">{t('common.rawView')}</ToggleButton>
      </ToggleButtonGroup>
      {view === 'rendered' ? (
        <div className={styles.contentViewer}>
          <MarkdownContent content={content} />
        </div>
      ) : (
        <CodeSnippet text={content} language="markdown" />
      )}
    </div>
  );
};

const ResourcesSection = ({ resources }: { resources: AgentSkill['resources'] }) => {
  const { t } = useTranslationRef(aiRulesTranslationRef);
  const hasResources =
    resources.scripts.length > 0 ||
    resources.references.length > 0 ||
    resources.assets.length > 0;

  if (!hasResources) return null;

  return (
    <div className={styles.resourcesSection}>
      <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)', display: 'block', marginBottom: 'var(--bui-space-2)' }}>
        {t('agentSkills.bundledResources')}
      </Text>
      {resources.scripts.length > 0 && (
        <div className={styles.resourceGroup}>
          <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)' }}>{t('agentSkills.scripts')}</Text>
          <div className={styles.resourceList}>
            {resources.scripts.map(f => <Badge key={f}>{f}</Badge>)}
          </div>
        </div>
      )}
      {resources.references.length > 0 && (
        <div className={styles.resourceGroup}>
          <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)' }}>{t('agentSkills.references')}</Text>
          <div className={styles.resourceList}>
            {resources.references.map(f => <Badge key={f}>{f}</Badge>)}
          </div>
        </div>
      )}
      {resources.assets.length > 0 && (
        <div className={styles.resourceGroup}>
          <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)' }}>{t('agentSkills.assets')}</Text>
          <div className={styles.resourceList}>
            {resources.assets.map(f => <Badge key={f}>{f}</Badge>)}
          </div>
        </div>
      )}
    </div>
  );
};

const SkillAccordion = ({ skill }: { skill: AgentSkill }) => {
  const { t } = useTranslationRef(aiRulesTranslationRef);
  return (
    <Box className={styles.skillAccordion} style={{ position: 'relative' }}>
      <Accordion>
        <AccordionTrigger>
          <div className={styles.summaryRow}>
            <Text weight="bold">{skill.name}</Text>
            <Text style={{ color: 'var(--bui-fg-secondary)', flex: 1 }}>
              {skill.description}
            </Text>
            {skill.compatibility && <Badge>{skill.compatibility}</Badge>}
            {skill.license && <Badge>{t('agentSkills.licenseBadge', { license: skill.license })}</Badge>}
            {skill.metadata?.author && <Badge>{t('agentSkills.authorBadge', { author: skill.metadata.author })}</Badge>}
            {skill.metadata?.version && <Badge>{t('agentSkills.versionBadge', { version: skill.metadata.version })}</Badge>}
          </div>
        </AccordionTrigger>
        <AccordionPanel>
          <div className={styles.skillContent}>
            {skill.allowedTools && skill.allowedTools.length > 0 && (
              <div>
                <Text variant="body-small" style={{ color: 'var(--bui-fg-secondary)' }}>{t('agentSkills.preApprovedTools')}</Text>
                <div className={styles.resourceList}>
                  {skill.allowedTools.map(tool => <Badge key={tool}>{tool}</Badge>)}
                </div>
              </div>
            )}
            <SkillContentViewer content={skill.content} />
            <ResourcesSection resources={skill.resources} />
          </div>
        </AccordionPanel>
      </Accordion>
      {skill.gitUrl && (
        <TooltipTrigger>
          <ButtonIcon
            aria-label={t('agentSkills.openSkillInRepository')}
            icon={<RiExternalLinkLine />}
            size="small"
            variant="tertiary"
            style={{ position: 'absolute', top: 'var(--bui-space-2)', right: 'var(--bui-space-8)' }}
            onPress={() => openFileInRepo(skill.gitUrl!, skill.filePath)}
          />
          <Tooltip>{t('agentSkills.openSkillInRepository')}</Tooltip>
        </TooltipTrigger>
      )}
    </Box>
  );
};

export interface AgentSkillsComponentProps {
  title?: string;
}

export const AgentSkillsComponent = ({ title: titleProp }: AgentSkillsComponentProps) => {
  const { t } = useTranslationRef(aiRulesTranslationRef);
  const title = titleProp ?? t('agentSkills.title');
  const { skills, loading, error, hasGitUrl } = useSkills();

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
        <EmptyState missing="content" title={t('agentSkills.errorTitle')} description={error} />
      </InfoCard>
    );
  }

  if (skills.length === 0) {
    return (
      <InfoCard title={title}>
        <EmptyState
          missing="content"
          title={t('agentSkills.emptyTitle')}
          description={t('agentSkills.emptyDescription')}
        />
      </InfoCard>
    );
  }

  // Group by source
  const skillsBySource = skills.reduce((acc, skill) => {
    if (!acc[skill.source]) acc[skill.source] = [];
    acc[skill.source].push(skill);
    return acc;
  }, {} as Record<AgentSkill['source'], AgentSkill[]>);

  const sourceOrder: AgentSkill['source'][] = ['cross-client', 'claude', 'cursor'];

  return (
    <InfoCard title={title}>
      {/* Stats */}
      <div className={styles.statsContainer}>
        <Card className={styles.statCard}>
          <CardBody>
            <Text variant="title-large" weight="bold" style={{ display: 'block' }}>{skills.length}</Text>
            <Text style={{ color: 'var(--bui-fg-secondary)' }}>{t('agentSkills.totalSkillsStat')}</Text>
          </CardBody>
        </Card>
        {sourceOrder.map(source => {
          const sourceSkills = skillsBySource[source];
          if (!sourceSkills || sourceSkills.length === 0) return null;
          const sourceLabel = source === 'claude' ? 'Claude' : 'Cursor';
          return (
            <Card key={source} className={styles.statCard}>
              <CardBody>
                <Text variant="title-large" weight="bold" style={{ display: 'block' }}>{sourceSkills.length}</Text>
                <Text style={{ color: 'var(--bui-fg-secondary)' }}>
                  {source === 'cross-client' ? t('agentSkills.crossClientStat') : sourceLabel}
                </Text>
              </CardBody>
            </Card>
          );
        })}
      </div>

      {/* Grouped by source */}
      {sourceOrder.map(source => {
        const sourceSkills = skillsBySource[source];
        if (!sourceSkills || sourceSkills.length === 0) return null;
        return (
          <Box key={source} className={styles.sourceAccordion}>
            <Accordion defaultExpanded>
              <AccordionTrigger>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--bui-space-4)' }}>
                  <Text variant="title-small" weight="bold">{t(SOURCE_LABEL_KEYS[source])}</Text>
                  <Badge>{t('agentSkills.skillCount', { count: sourceSkills.length })}</Badge>
                </div>
              </AccordionTrigger>
              <AccordionPanel>
                <div style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
                  {sourceSkills.map(skill => (
                    <SkillAccordion key={skill.filePath} skill={skill} />
                  ))}
                </div>
              </AccordionPanel>
            </Accordion>
          </Box>
        );
      })}
    </InfoCard>
  );
};
