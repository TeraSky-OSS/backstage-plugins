import { screen } from '@testing-library/react';
import { TranslationRef, coreApis } from '@backstage/frontend-plugin-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import { TemplateGroupTitle } from './components/EntityScaffolderContent';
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

describe('entityScaffolderContentTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.entityScaffolderContentTranslationRef).toBeDefined();
    expect(entryPoint.entityScaffolderContentTranslationRef.id).toBe(
      'entity-scaffolder-content',
    );
  });

  it('renders the default English messages', async () => {
    await renderInTestApp(<TemplateGroupTitle group="management" />);
    expect(await screen.findByText('Management Templates')).toBeInTheDocument();
  });

  it('lets a custom translation override a message', async () => {
    await renderInTestApp(<TemplateGroupTitle group="crossplaneDay2" />, {
      apis: [
        [
          coreApis.translation,
          translationApiWithOverrides({
            'templateGroups.crossplaneDay2': 'Crossplane-Tag-2-Vorlagen',
          }),
        ],
      ],
    });
    expect(
      await screen.findByText('Crossplane-Tag-2-Vorlagen'),
    ).toBeInTheDocument();
  });
});
