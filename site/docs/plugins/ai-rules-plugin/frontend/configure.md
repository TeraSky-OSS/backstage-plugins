# Configuring the AI Coding Rules Frontend Plugin

This guide covers the configuration options available for the AI Coding Rules frontend plugin.

## Extension Overview

The plugin supports only the new frontend system; the legacy frontend system is no longer supported. It provides these extensions, added to entity pages that have a source location:

| Extension ID | Tab | Default |
|---|---|---|
| `entity-content:ai-rules/aiInstructions` | AI Instructions (`/ai-instructions`): unified 5-tab view of Agent Rules, MCP Servers, Ignore Files, Agent Configs and Agent Skills | Enabled (recommended) |
| `entity-content:ai-rules/aiRules` | AI Rules (`/ai-rules`) | Disabled |
| `entity-content:ai-rules/mcpServers` | MCP Servers (`/mcp-servers`), from 5 sources | Disabled |
| `entity-content:ai-rules/ignoreFiles` | Ignore Files (`/ignore-files`) | Disabled |
| `entity-content:ai-rules/agentConfigs` | Agent Configs (`/agent-configs`) | Disabled |
| `entity-content:ai-rules/agentSkills` | Agent Skills (`/agent-skills`), agentskills.io standard | Disabled |
| `api:ai-rules/aiRulesApi` | API client | Enabled |

Enable, disable or reconfigure them under `app.extensions` in `app-config.yaml`:

```yaml
app:
  extensions:
    # Use separate tabs instead of the unified one
    - entity-content:ai-rules/aiInstructions: false
    - entity-content:ai-rules/aiRules
    - entity-content:ai-rules/mcpServers
    # Change a tab's title
    - entity-content:ai-rules/agentSkills:
        config:
          title: Skills
```

## Plugin Configuration

### Basic Configuration

Configure the plugin in your `app-config.yaml`:

```yaml
aiRules:
  # Restrict which rule types are available in the filter UI
  allowedRuleTypes:
    - cursor
    - copilot
    - cline
    - claude-code
    - windsurf
    - roo-code
    - codex
    - gemini
    - amazon-q
    - continue
    - aider
  # Pre-select specific rule types on load
  defaultRuleTypes:
    - cursor
    - claude-code
```

### Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `allowedRuleTypes` | `string[]` | All 11 types | Array of rule types available for selection in the filter UI |
| `defaultRuleTypes` | `string[]` | `[]` | Array of rule types pre-selected when component loads. Empty means no auto-search. |

### Supported Rule Type Values

| Value | Agent |
|-------|-------|
| `cursor` | Cursor IDE |
| `copilot` | GitHub Copilot |
| `cline` | Cline |
| `claude-code` | Claude Code |
| `windsurf` | Windsurf |
| `roo-code` | Roo Code |
| `codex` | OpenAI Codex |
| `gemini` | Gemini CLI |
| `amazon-q` | Amazon Q Developer |
| `continue` | Continue.dev |
| `aider` | Aider |

### Filtering Behavior

The plugin uses manual filtering with Apply Filter functionality:

- **No Auto-Search**: By default, no search is performed when the component loads
- **Manual Control**: Users must select rule types and click "Apply Filter" to search
- **Always Visible**: Filter interface is always shown, even when results are empty
- **Configurable Defaults**: Use `defaultRuleTypes` to pre-select specific rule types

#### Configuration Examples

```yaml
# No rules pre-selected (default behavior)
aiRules:
  allowedRuleTypes:
    - cursor
    - copilot
    - cline
    - claude-code
    - windsurf
    - roo-code
    - codex
    - gemini
    - amazon-q
    - continue
    - aider
  # defaultRuleTypes not specified = empty array

# Pre-select specific rule types
aiRules:
  allowedRuleTypes:
    - cursor
    - copilot
    - claude-code
    - windsurf
  defaultRuleTypes:
    - cursor
    - claude-code

# Minimal set for a team that only uses Cursor and Copilot
aiRules:
  allowedRuleTypes:
    - cursor
    - copilot
  defaultRuleTypes:
    - cursor
    - copilot
```

## Component Configuration

All components accept an optional `title` prop and no other configuration at the component level. Behavior is driven by `app-config.yaml`.

### AiInstructionsComponent Props (Recommended)

```typescript
interface AiInstructionsComponentProps {
  title?: string;  // Optional custom title
}
```

The built-in tabs render the components with their default titles. To use a custom title, register your own entity content extension with the exported component, for example in an app module:

```typescript
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  AiInstructionsComponent,
  isAIRulesAvailable,
} from '@terasky/backstage-plugin-ai-rules';

export const codingRulesModule = createFrontendModule({
  pluginId: 'ai-rules',
  extensions: [
    EntityContentBlueprint.make({
      name: 'codingRules',
      params: {
        path: '/coding-rules',
        title: 'Coding Rules',
        filter: isAIRulesAvailable,
        loader: async () => (
          <AiInstructionsComponent title="Development Guidelines" />
        ),
      },
    }),
  ],
});
```

Add the module to your app's `features` and disable `entity-content:ai-rules/aiInstructions` if it replaces the default tab.

### AIRulesComponent Props

```typescript
interface AIRulesComponentProps {
  title?: string;
}
```

### MCPServersComponent Props

```typescript
interface MCPServersComponentProps {
  title?: string;
}
```

### IgnoreFilesComponent Props

```typescript
interface IgnoreFilesComponentProps {
  title?: string;
}
```

### AgentConfigsComponent Props

```typescript
interface AgentConfigsComponentProps {
  title?: string;
}
```

### AgentSkillsComponent Props

```typescript
interface AgentSkillsComponentProps {
  title?: string;
}
```

## Entity Configuration

### Required Annotations

Entities must have source location information for the plugin to work:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: my-service
  annotations:
    backstage.io/source-location: url:https://github.com/org/my-repo
spec:
  type: service
  lifecycle: production
  owner: team-a
```

### Optional: Specify Branch

```yaml
metadata:
  annotations:
    backstage.io/source-location: url:https://github.com/org/my-repo/tree/main
```

## Rule File Configuration Examples

### Cursor Rules (.cursor/rules/*.mdc)

```markdown
---
description: "TypeScript coding standards"
globs: ["*.ts", "*.tsx"]
alwaysApply: true
---

# TypeScript Rules

Use strict typing and avoid any types.
```

### Cursor Memory (.cursor/MEMORY.md)

```markdown
# Memory

- Always use async/await over raw Promises
- Prefer named exports
```

### GitHub Copilot Rules (.github/copilot-instructions.md)

```markdown
# Copilot Instructions

Use TypeScript for all new code.
Prefer functional components in React.
```

### Cline Rules (.clinerules or .clinerules/*.md)

```markdown
# Development Guidelines

## Code Style
- Use ESLint and Prettier

## Testing
- Write unit tests for all functions
```

### Claude Code Rules (CLAUDE.md / .claude/rules/*.md)

```markdown
# Claude Code Guidelines

## Development Principles
- Write clean, readable code
- Follow SOLID principles
```

### Windsurf Rules (.windsurfrules or .windsurf/rules/*.md)

```markdown
# Windsurf Rules

Always document public APIs.
Use semantic commit messages.
```

### Roo Code Rules (.roo/rules/*.md)

```markdown
# Roo Rules

Follow the team style guide.
Prefer small, focused functions.
```

### Continue Rules (.continue/rules/*.md)

```markdown
---
name: TypeScript Standards
alwaysApply: true
---

Use strict TypeScript settings.
```

### Agent Skills (SKILL.md)

```markdown
---
name: "TypeScript Linting"
description: "Runs ESLint and reports violations"
version: "1.0.0"
author: "Platform Team"
license: "MIT"
compatibility:
  - cursor
  - claude-code
allowedTools:
  - run_terminal_cmd
---

# TypeScript Linting Skill

Run ESLint across the project and summarize results.
```

## Advanced Configuration

### Limit Types Per Environment

```yaml
# Development — show all types
aiRules:
  allowedRuleTypes:
    - cursor
    - copilot
    - cline
    - claude-code
    - windsurf
    - roo-code
    - codex
    - gemini
    - amazon-q
    - continue
    - aider

# Production — only official guidelines
aiRules:
  allowedRuleTypes:
    - copilot
```

### Environment-Specific Files

```yaml
# app-config.yaml (base)
aiRules:
  allowedRuleTypes:
    - cursor
    - copilot

# app-config.development.yaml
aiRules:
  allowedRuleTypes:
    - cursor
    - copilot
    - cline
    - windsurf
    - roo-code
    - codex
    - gemini
    - amazon-q
    - continue
    - aider

# app-config.production.yaml
aiRules:
  allowedRuleTypes:
    - copilot
```

## Clickable Git Links

Each rule/skill/file includes a clickable launch icon (↗) that opens the file directly in the git repository:

- **GitHub**: Converts to `/blob/main/` URL format
- **GitLab**: Converts to `/-/blob/main/` URL format
- **Generic Providers**: Uses standard `/blob/main/` format

## Styling and Theming

The plugin uses Material-UI components and respects your Backstage theme configuration. It automatically adapts to:

- Light/dark theme modes
- Custom color schemes
- Typography settings
- Component spacing

## Performance Considerations

### Rule File Size

- Keep rule files reasonably sized (< 100KB recommended)
- Split large rule sets into multiple files
- Use clear file names for better organization

### Repository Access

- Ensure backend has efficient access to repositories
- Consider caching for frequently accessed rules
- Monitor API rate limits for external repositories

### Component Usage

- Avoid placing the component on high-traffic pages if not needed
- Consider lazy loading for large rule sets
- Use appropriate tab placement for user workflow

## Translations

Every string the plugin shows (the tab titles, default card titles, filters, buttons, tooltips, badges, `aria-label`s and empty-state messages) comes from the
`aiRulesTranslationRef` translation ref, whose id is `ai-rules`.
The plugin ships English only. To translate it, or to change some of the
English wording, add a translation extension to your app:

```ts
// packages/app/src/translations/aiRules.ts
import { createTranslationResource } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { aiRulesTranslationRef } from '@terasky/backstage-plugin-ai-rules';

export const aiRulesTranslations = TranslationBlueprint.make({
  name: 'ai-rules-de',
  params: {
    resource: createTranslationResource({
      ref: aiRulesTranslationRef,
      translations: {
        de: () => import('./aiRules-de'),
      },
    }),
  },
});
```

```ts
// packages/app/src/translations/aiRules-de.ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { aiRulesTranslationRef } from '@terasky/backstage-plugin-ai-rules';

export default createTranslationMessages({
  ref: aiRulesTranslationRef,
  messages: {
    'entityContent.aiInstructionsTitle': 'KI-Anweisungen',
    'aiRules.applyFilterButton': 'Filter anwenden',
    'mcpServers.serverCount_one': '{{count}} Server',
    'mcpServers.serverCount_other': '{{count}} Server',
  },
});
```

Then pass the extension to your app, for example with
`createFrontendModule({ pluginId: 'app', extensions: [aiRulesTranslations] })`
in the app's `features`. Keys you leave out keep their English text, and
`{{placeholders}}` must be kept in your messages. Plural messages use
i18next's `_one` / `_other` suffixes. The full list of keys and their default
messages is in
[`src/translation.ts`](https://github.com/TeraSky-OSS/backstage-plugins/blob/main/plugins/ai-rules-plugin/src/translation.ts).

### Changing the English wording

To change English text without adding a language, pass the messages straight to the blueprint. They replace the default English messages for the keys you list:

```ts
import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { TranslationBlueprint } from '@backstage/plugin-app-react';
import { aiRulesTranslationRef } from '@terasky/backstage-plugin-ai-rules';

export const aiRulesWording = TranslationBlueprint.make({
  name: 'ai-rules-en',
  params: {
    resource: createTranslationMessages({
      ref: aiRulesTranslationRef,
      messages: {
        'entityContent.aiInstructionsTitle': 'Your wording',
      },
    }),
  },
});
```

### Making a new language selectable

Registering a translation does not add its language to the app. List every language the app offers, including `en`, on the `api:app/app-language` extension in `app-config.yaml`. The language picker in Settings appears once two or more languages are listed:

```yaml
app:
  extensions:
    - api:app/app-language:
        config:
          availableLanguages: [en, de]
          defaultLanguage: en
```

## Troubleshooting Configuration

### Rule Types Not Showing

1. Check `allowedRuleTypes` configuration
2. Verify rule files exist in expected locations
3. Confirm file naming follows conventions
4. Check backend logs for parsing errors

### Ignore Files / Agent Configs / Skills Tabs Empty

1. Check that the relevant files exist in the repository
2. Confirm the backend responds on `/api/ai-rules/ignore-files`, `/api/ai-rules/agent-configs`, `/api/ai-rules/skills`
3. Check backend logs for directory-listing errors

### Performance Issues

1. Review rule file sizes
2. Check repository access performance
3. Monitor network requests in browser dev tools
4. Consider component placement optimization

### Access Issues

1. Verify entity source location annotations
2. Check SCM integration configuration
3. Confirm repository permissions
4. Test backend API endpoints directly
