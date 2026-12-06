import { render, screen } from '@testing-library/react';
import { TranslationRef, coreApis } from '@backstage/frontend-plugin-api';
import { TestApiProvider, mockApis } from '@backstage/frontend-test-utils';
import { NotImplementedMessage } from './components/NotImplementedMessage';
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

describe('vcfOperationsTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(entryPoint.vcfOperationsTranslationRef).toBeDefined();
    expect(entryPoint.vcfOperationsTranslationRef.id).toBe('vcf-operations');
  });

  it('lets a custom translation override a message', () => {
    render(
      <TestApiProvider
        apis={[
          [
            coreApis.translation,
            translationApiWithOverrides({
              'notImplemented.comingSoon': 'Demnächst verfügbar',
            }),
          ],
          mockApis.error(),
        ]}
      >
        <NotImplementedMessage entityType="Test" reason="Test reason" />
      </TestApiProvider>,
    );
    expect(screen.getByText('Demnächst verfügbar')).toBeInTheDocument();
    // Messages that are not overridden keep their English text.
    expect(screen.getByText('Feature In Development')).toBeInTheDocument();
  });
});
