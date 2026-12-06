import { screen } from '@testing-library/react';
import { TranslationRef, coreApis } from '@backstage/frontend-plugin-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import { MCPServersComponent } from './components/MCPServersComponent';
import { useMCPServers } from './hooks/useMCPServers';
import { MCPServerInfo } from './types/mcp';
import * as entryPoint from './index';

jest.mock('./hooks/useMCPServers', () => ({
  useMCPServers: jest.fn(),
}));

const mockUseMCPServers = useMCPServers as jest.MockedFunction<
  typeof useMCPServers
>;

const server = (name: string): MCPServerInfo => ({
  name,
  type: 'local',
  config: { command: 'npx' },
  source: 'cursor',
  rawConfig: '{}',
});

const hookResult = (servers: MCPServerInfo[], hasGitUrl = true) =>
  ({
    servers,
    loading: false,
    error: undefined,
    hasGitUrl,
    refetch: jest.fn(),
  }) as unknown as ReturnType<typeof useMCPServers>;

// Wraps the default mock translation API, replacing the given messages.
const translationApiWithOverrides = (overrides: Record<string, string>) => {
  const base = mockApis.translation();
  return mockApis.translation.mock({
    getTranslation: (ref: TranslationRef<string, any>) => {
      const snapshot = base.getTranslation(ref);
      return {
        ready: true,
        t: ((key: string, options?: any) =>
          overrides[key] ?? snapshot.t(key, options)) as any,
      };
    },
    translation$: (ref: TranslationRef<string, any>) => base.translation$(ref),
  });
};

describe('aiRulesTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.aiRulesTranslationRef).toBeDefined();
    expect(entryPoint.aiRulesTranslationRef.id).toBe('ai-rules');
  });

  it('renders the default English messages, including plurals', async () => {
    mockUseMCPServers.mockReturnValue(hookResult([server('a')]));
    const { unmount } = await renderInTestApp(<MCPServersComponent />);
    expect(await screen.findByText('MCP Servers')).toBeInTheDocument();
    expect(screen.getByText('Cursor MCP Servers')).toBeInTheDocument();
    expect(screen.getByText('1 server')).toBeInTheDocument();
    unmount();

    mockUseMCPServers.mockReturnValue(
      hookResult([server('a'), server('b')]),
    );
    await renderInTestApp(<MCPServersComponent />);
    expect(await screen.findByText('2 servers')).toBeInTheDocument();
  });

  it('lets a custom translation override a message', async () => {
    mockUseMCPServers.mockReturnValue(hookResult([], false));
    await renderInTestApp(<MCPServersComponent />, {
      apis: [
        [
          coreApis.translation,
          translationApiWithOverrides({
            'common.noGitRepositoryTitle': 'Kein Git-Repository',
          }),
        ],
      ],
    });
    expect(await screen.findByText('Kein Git-Repository')).toBeInTheDocument();
  });
});
