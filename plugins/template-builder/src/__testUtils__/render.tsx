import { ReactElement, ReactNode } from 'react';
import {
  render as rtlRender,
  RenderOptions,
  RenderResult,
} from '@testing-library/react';
import { mockApis, TestApiProvider } from '@backstage/frontend-test-utils';

/**
 * Provides the APIs `useTranslationRef` needs (translation and error), so
 * components render with the default English messages.
 */
export function TranslationTestProvider(props: { children?: ReactNode }) {
  return (
    <TestApiProvider apis={[mockApis.translation(), mockApis.error()]}>
      {props.children}
    </TestApiProvider>
  );
}

/** Drop-in replacement for `render` from `@testing-library/react`. */
export function render(
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>,
): RenderResult {
  return rtlRender(ui, { wrapper: TranslationTestProvider, ...options });
}
