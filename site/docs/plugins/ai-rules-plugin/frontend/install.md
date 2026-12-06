# Installing the AI Coding Rules Frontend Plugin

This guide will help you install and set up the AI Coding Rules frontend plugin in your Backstage instance.

## Prerequisites

Before installing the plugin, ensure you have:

1. A working Backstage instance
2. The AI Coding Rules backend plugin installed and configured
3. Access to repositories containing AI coding rules
4. Components with source location annotations

## Installation Steps

### 1. Add the Package

Install the plugin package using yarn:

```bash
yarn --cwd packages/app add @terasky/backstage-plugin-ai-rules
```

### 2. Add the Plugin to Your App

The plugin supports only the new frontend system. With feature discovery enabled (`app.packages: all`), installing the package is enough. Otherwise add it to your app's features:

```typescript
import { createApp } from '@backstage/frontend-defaults';
import aiRulesPlugin from '@terasky/backstage-plugin-ai-rules';

export default createApp({
  features: [
    // ...
    aiRulesPlugin,
  ],
});
```

The plugin adds its tabs to entity pages that have a source location by itself; no `EntityPage.tsx` routes are needed. By default only the unified **AI Instructions** tab (`/ai-instructions`, all five sub-tabs) is enabled. The standalone tabs (AI Rules, MCP Servers, Ignore Files, Agent Configs, Agent Skills) are available but disabled; enable them in `app-config.yaml` if you prefer separate tabs:

```yaml
app:
  extensions:
    - entity-content:ai-rules/aiRules
    - entity-content:ai-rules/mcpServers
    - entity-content:ai-rules/ignoreFiles
    - entity-content:ai-rules/agentConfigs
    - entity-content:ai-rules/agentSkills
```

> **Breaking change:** the legacy frontend system is no longer supported. The `createPlugin`-based plugin and its component extensions were removed; manual `EntityPage.tsx` routes are no longer needed. Import the plugin from the main entry point; the `/alpha` entry point still re-exports it for existing imports. The React components (`AiInstructionsComponent`, `AIRulesComponent`, `MCPServersComponent`, `IgnoreFilesComponent`, `AgentConfigsComponent`, `AgentSkillsComponent`) are still exported for use in your own extensions.

## Configuration

The plugin behavior can be configured through your `app-config.yaml`:

```yaml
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
```

If not specified, the backend defaults to enabling all 11 rule types.

## Component Integration

### Entity Requirements

For the plugin to work with your entities, they need:

1. **Source Location**: Entity must have a source location annotation pointing to a Git repository
2. **Repository Access**: Backend must have access to the repository
3. **Rule Files**: Repository must contain AI rule files in supported locations

Example entity with source location:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: my-service
  annotations:
    backstage.io/source-location: url:https://github.com/org/repo
spec:
  type: service
  lifecycle: production
  owner: team-a
```

### Supported File Patterns

| Tab | Files Discovered |
|-----|-----------------|
| Agent Rules | See full table in [overview](../overview.md) |
| MCP Servers | `.cursor/mcp.json`, `.vscode/mcp.json`, `.mcp.json`, `.windsurf/mcp.json`, `.cline/mcp_settings.json` |
| Ignore Files | `.cursorignore`, `.aiderignore`, `.rooignore`, `.geminiignore`, `.copilotignore` |
| Agent Configs | `.aider.conf.yml`, `.continue/config.yaml`, `.cursor/settings.json`, `.zed/assistant.json` |
| Agent Skills | `SKILL.md` files in `.agents/skills/`, `.claude/skills/`, `.cursor/skills/` |

## Verification

After installation, verify that:

1. The plugin appears in your `package.json` dependencies
2. The AI Instructions tab appears on component pages
3. All five sub-tabs are visible in the AI Instructions tab
4. Rules are displayed for components with valid repositories
5. Filtering and search work correctly

## Troubleshooting

### Component Not Displaying

- Verify the plugin is included in your app's features (or discovered through `app.packages`)
- Check that the entity has a `backstage.io/source-location` annotation
- Check that the tab's extension is enabled in `app.extensions` (only AI Instructions is enabled by default)

### No Rules Found

- Confirm the backend plugin is installed and running
- Verify entity has source location annotation
- Check that repository contains rule files in supported locations
- Ensure backend has access to the repository

### Tabs Not Showing Data

- Check the browser network tab for API errors on `/api/ai-rules/ignore-files`, `/api/ai-rules/agent-configs`, or `/api/ai-rules/skills`
- Confirm the backend plugin is at least version `0.2.0` (which added these endpoints)

### Loading Issues

- Check browser console for errors
- Verify backend API endpoints are accessible
- Confirm entity reference format is correct
- Check network connectivity to repository

### Permission Errors

- Verify SCM integration configuration
- Check repository access permissions
- Ensure proper authentication for private repositories

For configuration options and customization, proceed to the [Configuration Guide](./configure.md).
