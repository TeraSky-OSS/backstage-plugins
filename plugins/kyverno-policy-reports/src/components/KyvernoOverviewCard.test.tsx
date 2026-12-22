import { render, waitFor } from '@testing-library/react';
import { usePermission } from '@backstage/plugin-permission-react';
import KyvernoOverviewCard from './KyvernoOverviewCard';
import KyvernoCrossplaneOverviewCard from './KyvernoCrossplaneOverviewCard';

const mockKyvernoApi = {
  getPolicyReports: jest.fn(),
  getCrossplanePolicyReports: jest.fn(),
};
let mockEnablePermissions: boolean | undefined;

jest.mock('@backstage/plugin-permission-react', () => ({
  usePermission: jest.fn(),
}));

jest.mock('@backstage/plugin-catalog-react', () => ({
  useEntity: () => ({
    entity: {
      kind: 'Component',
      metadata: {
        name: 'test',
        namespace: 'default',
        annotations: { 'backstage.io/managed-by-location': 'cluster: c' },
      },
    },
  }),
}));

jest.mock('@backstage/frontend-plugin-api', () => {
  const actual = jest.requireActual('@backstage/frontend-plugin-api');
  return {
    ...actual,
    useTranslationRef: () => ({ t: (key: string) => key }),
    useApi: (ref: unknown) =>
      ref === actual.coreApis.config
        ? { getOptionalBoolean: () => mockEnablePermissions }
        : mockKyvernoApi,
  };
});

describe('KyvernoOverviewCard', () => {
  it('should be defined', () => {
    expect(KyvernoOverviewCard).toBeDefined();
  });

  it('should be a function component', () => {
    expect(typeof KyvernoOverviewCard).toBe('function');
  });
});

describe.each([
  ['KyvernoOverviewCard', KyvernoOverviewCard, 'getPolicyReports'] as const,
  ['KyvernoCrossplaneOverviewCard', KyvernoCrossplaneOverviewCard, 'getCrossplanePolicyReports'] as const,
])('%s permissions', (_name, Component, apiMethod) => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockKyvernoApi.getPolicyReports.mockResolvedValue({ items: [] });
    mockKyvernoApi.getCrossplanePolicyReports.mockResolvedValue({ items: [] });
  });

  it('does not load reports when permissions are enabled and the user is denied', async () => {
    mockEnablePermissions = true;
    (usePermission as jest.Mock).mockReturnValue({ loading: false, allowed: false });

    render(<Component />);

    await waitFor(() => expect(usePermission).toHaveBeenCalled());
    expect(mockKyvernoApi[apiMethod]).not.toHaveBeenCalled();
  });

  it('loads reports when permissions are enabled and the user is allowed', async () => {
    mockEnablePermissions = true;
    (usePermission as jest.Mock).mockReturnValue({ loading: false, allowed: true });

    render(<Component />);

    await waitFor(() => expect(mockKyvernoApi[apiMethod]).toHaveBeenCalled());
  });

  it('ignores the permission result when permissions are disabled', async () => {
    mockEnablePermissions = false;
    (usePermission as jest.Mock).mockReturnValue({ loading: false, allowed: false });

    render(<Component />);

    await waitFor(() => expect(mockKyvernoApi[apiMethod]).toHaveBeenCalled());
  });
});
