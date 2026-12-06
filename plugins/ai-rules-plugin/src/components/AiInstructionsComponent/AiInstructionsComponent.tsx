import { useState } from 'react';
import { Box, Tab, TabList, TabPanel, Tabs } from '@backstage/ui';
import { AIRulesComponent } from '../AiRulesComponent';
import { MCPServersComponent } from '../MCPServersComponent';
import { IgnoreFilesComponent } from '../IgnoreFilesComponent';
import { AgentConfigsComponent } from '../AgentConfigsComponent';
import { AgentSkillsComponent } from '../AgentSkillsComponent';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { aiRulesTranslationRef } from '../../translation';

export interface AiInstructionsComponentProps {
  title?: string;
}

export const AiInstructionsComponent = ({ title: titleProp }: AiInstructionsComponentProps) => {
  const { t } = useTranslationRef(aiRulesTranslationRef);
  const title = titleProp ?? t('aiInstructions.title');
  const [selectedTab, setSelectedTab] = useState('rules');

  return (
    <Tabs selectedKey={selectedTab} onSelectionChange={key => setSelectedTab(String(key))}>
      <TabList>
        <Tab id="rules">{t('aiInstructions.tabs.rules')}</Tab>
        <Tab id="mcp">{t('aiInstructions.tabs.mcpServers')}</Tab>
        <Tab id="ignore">{t('aiInstructions.tabs.ignoreFiles')}</Tab>
        <Tab id="configs">{t('aiInstructions.tabs.agentConfigs')}</Tab>
        <Tab id="skills">{t('aiInstructions.tabs.agentSkills')}</Tab>
      </TabList>
      <TabPanel id="rules">
        <Box mt="4">
          <AIRulesComponent title={title} />
        </Box>
      </TabPanel>
      <TabPanel id="mcp">
        <Box mt="4">
          <MCPServersComponent />
        </Box>
      </TabPanel>
      <TabPanel id="ignore">
        <Box mt="4">
          <IgnoreFilesComponent />
        </Box>
      </TabPanel>
      <TabPanel id="configs">
        <Box mt="4">
          <AgentConfigsComponent />
        </Box>
      </TabPanel>
      <TabPanel id="skills">
        <Box mt="4">
          <AgentSkillsComponent />
        </Box>
      </TabPanel>
    </Tabs>
  );
};
