import { screen } from '@testing-library/react';
import { TranslationRef, coreApis } from '@backstage/frontend-plugin-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import { CrdDefinitionWidget } from './components/CrdDefinitionWidget';
import * as entryPoint from './index';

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

describe('apiDocsModuleCrdTranslationRef', () => {
  it('is exported from the main entry point with its id', () => {
    expect(entryPoint.apiDocsModuleCrdTranslationRef).toBeDefined();
    expect(entryPoint.apiDocsModuleCrdTranslationRef.id).toBe(
      'api-docs-module-crd',
    );
  });

  it('renders the default English messages', async () => {
    await renderInTestApp(<CrdDefinitionWidget definition="not: [valid" />);
    expect(
      await screen.findByText('Failed to parse CRD definition'),
    ).toBeInTheDocument();
  });

  it('lets a custom translation override a message', async () => {
    await renderInTestApp(<CrdDefinitionWidget definition="not: [valid" />, {
      apis: [
        [
          coreApis.translation,
          translationApiWithOverrides({
            'widget.parseFailed': 'CRD-Definition konnte nicht gelesen werden',
          }),
        ],
      ],
    });
    expect(
      await screen.findByText('CRD-Definition konnte nicht gelesen werden'),
    ).toBeInTheDocument();
  });
});
