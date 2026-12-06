import { screen } from '@testing-library/react';
import { TranslationRef, coreApis } from '@backstage/frontend-plugin-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import { TrainingPortalStatus } from '@terasky/backstage-plugin-educates-common';
import { TrainingPortalHeader } from './components/TrainingPortalHeader';
import * as entryPoint from './index';

const portal: TrainingPortalStatus = {
  name: 'test-portal',
  title: 'Test Portal',
  url: 'http://test-portal.example.com',
  uid: 'portal-uid-123',
  generation: 1,
  sessions: { allocated: 3, maximum: 10, registered: 5, anonymous: 2 },
  labels: {},
};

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

describe('educatesTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.educatesTranslationRef).toBeDefined();
    expect(entryPoint.educatesTranslationRef.id).toBe('educates');
  });

  it('renders the default English messages', async () => {
    await renderInTestApp(
      <TrainingPortalHeader portal={portal} workshopCount={2} />,
    );
    expect(
      await screen.findByText('Active Sessions: 3 / 10'),
    ).toBeInTheDocument();
  });

  it('lets a custom translation override a message', async () => {
    await renderInTestApp(
      <TrainingPortalHeader portal={portal} workshopCount={2} />,
      {
        apis: [
          [
            coreApis.translation,
            translationApiWithOverrides({
              'portalHeader.activeSessions': 'Aktive Sitzungen',
            }),
          ],
        ],
      },
    );
    expect(await screen.findByText('Aktive Sitzungen')).toBeInTheDocument();
  });
});
