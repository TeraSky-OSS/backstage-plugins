import { createTranslationRef } from '@backstage/frontend-plugin-api';

/** @public */
export const aiRulesTranslationRef = createTranslationRef({
  id: 'ai-rules',
  messages: {
    entityContent: {
      aiRulesTitle: 'AI Rules',
      aiInstructionsTitle: 'AI Instructions',
      mcpServersTitle: 'MCP Servers',
      ignoreFilesTitle: 'Ignore Files',
      agentConfigsTitle: 'Agent Configs',
      agentSkillsTitle: 'Agent Skills',
    },
    common: {
      noGitRepositoryTitle: 'No Git Repository',
      noGitRepositoryDescription:
        "This component doesn't have a Git source URL configured.",
      openFileInRepository: 'Open file in repository',
      renderedView: 'Rendered',
      rawView: 'Raw',
    },
    aiInstructions: {
      title: 'AI Instructions',
      tabs: {
        rules: 'Agent Rules',
        mcpServers: 'MCP Servers',
        ignoreFiles: 'Ignore Files',
        agentConfigs: 'Agent Configs',
        agentSkills: 'Agent Skills',
      },
    },
    aiRules: {
      title: 'AI Coding Rules',
      errorTitle: 'Error Loading Rules',
      metadataHeading: 'Metadata',
      copied: 'Copied',
      copiedTooltip: 'Copied!',
      copyContent: 'Copy content',
      pathBadge: 'Path: {{path}}',
      modeBadge: 'Mode: {{mode}}',
      alwaysApply: 'Always Apply',
      onDemand: 'On Demand',
      appliesToBadge: 'Applies to: {{applyTo}}',
      globsBadge: 'Globs: {{globs}}',
      searchLabel: 'Search rules',
      searchPlaceholder: 'Search by name, title, or content…',
      matchingStat: 'Matching',
      totalRulesStat: 'Total Rules',
      exportButton: 'Export',
      exportTooltip: 'Download all rules as Markdown',
      typeRulesHeading: '{{type}} Rules ({{total}})',
      noMatchingTitle: 'No matching rules',
      noMatchingDescription:
        'No rules match "{{query}}". Clear the search to show all rules.',
      selectPrompt:
        'Select rule types above and click "Apply Filter" to search for AI coding rules in this repository.',
      filterHeading: 'Filter Rule Types',
      applyFilterButton: 'Apply Filter',
      unappliedChanges:
        'You have unsaved filter changes. Click "Apply Filter" to update the results.',
      selectAtLeastOne: 'Select at least one rule type to search for AI rules.',
      noRulesTitle: 'No AI Rules Found',
      noRulesDescription:
        'No AI rules were found in this repository for the selected rule types.',
      resetFiltersButton: 'Reset Filters',
    },
    mcpServers: {
      title: 'MCP Servers',
      errorTitle: 'Error Loading MCP Servers',
      emptyTitle: 'No MCP Servers Found',
      emptyDescription:
        'No MCP server configurations were found in this repository.',
      sourceHeading: '{{source}} MCP Servers',
      serverCount_one: '{{count}} server',
      serverCount_other: '{{count}} servers',
      command: 'Command',
      environmentVariables: 'Environment Variables',
      rawConfiguration: 'Raw Configuration',
    },
    ignoreFiles: {
      title: 'Agent Ignore Files',
      errorTitle: 'Error Loading Ignore Files',
      emptyTitle: 'No Ignore Files Found',
      emptyDescription:
        'No agent ignore files (.cursorignore, .aiderignore, .rooignore, .geminiignore, .copilotignore) were found in this repository.',
      patternCount: '{{total}} patterns',
      summary_one:
        'Found {{count}} ignore file controlling which files agents skip.',
      summary_other:
        'Found {{count}} ignore files controlling which files agents skip.',
    },
    agentConfigs: {
      title: 'Agent Configurations',
      errorTitle: 'Error Loading Agent Configs',
      emptyTitle: 'No Agent Configs Found',
      emptyDescription:
        'No agent configuration files were found (.aider.conf.yml, .continue/config.yaml, .cursor/settings.json, .zed/assistant.json).',
      summary_one: 'Found {{count}} agent configuration file.',
      summary_other: 'Found {{count}} agent configuration files.',
    },
    agentSkills: {
      title: 'Agent Skills',
      errorTitle: 'Error Loading Skills',
      emptyTitle: 'No Agent Skills Found',
      emptyDescription:
        'No Agent Skills (agentskills.io) were found in this repository. Skills are discovered in .agents/skills/, .claude/skills/, and .cursor/skills/.',
      totalSkillsStat: 'Total Skills',
      crossClientStat: 'Cross-Client',
      sources: {
        crossClient: 'Cross-Client (.agents/skills/)',
        claude: 'Claude Code (.claude/skills/)',
        cursor: 'Cursor (.cursor/skills/)',
      },
      skillCount_one: '{{count}} skill',
      skillCount_other: '{{count}} skills',
      licenseBadge: 'License: {{license}}',
      authorBadge: 'by {{author}}',
      versionBadge: 'v{{version}}',
      preApprovedTools: 'Pre-approved tools',
      bundledResources: 'Bundled Resources',
      scripts: 'Scripts',
      references: 'References',
      assets: 'Assets',
      openSkillInRepository: 'Open SKILL.md in repository',
    },
  },
});
