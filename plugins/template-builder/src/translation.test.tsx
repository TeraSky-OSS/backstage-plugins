import { render, screen } from '@testing-library/react';
import { coreApis, TranslationApi } from '@backstage/frontend-plugin-api';
import { mockApis, TestApiProvider } from '@backstage/frontend-test-utils';
import { templateBuilderTranslationRef } from './index';
import { Toolbar } from './components/Toolbar';

const noop = () => {};

const toolbar = (
  <Toolbar
    templateName="my-template"
    hasUnsavedChanges
    canUndo
    canRedo
    onNameChange={noop}
    onDownload={noop}
    onValidate={noop}
    onUndo={noop}
    onRedo={noop}
    onHelp={noop}
  />
);

describe('templateBuilderTranslationRef', () => {
  it('is exported from the main entry point with the plugin id', () => {
    expect(templateBuilderTranslationRef.id).toBe('template-builder');
  });

  it('renders the default English messages', () => {
    render(
      <TestApiProvider apis={[mockApis.translation(), mockApis.error()]}>
        {toolbar}
      </TestApiProvider>,
    );
    expect(screen.getByText('Download YAML')).toBeInTheDocument();
    expect(screen.getByText('Unsaved Changes')).toBeInTheDocument();
  });

  it('lets a custom translation override a message', () => {
    const defaults = mockApis.translation();
    const custom: TranslationApi = {
      getTranslation: ref => {
        const snapshot = defaults.getTranslation(ref);
        const t = ((key: string, ...rest: unknown[]) =>
          key === 'toolbar.downloadYaml'
            ? 'YAML herunterladen'
            : (snapshot.t as any)(key, ...rest)) as typeof snapshot.t;
        return { ...snapshot, t };
      },
      translation$: ref => defaults.translation$(ref),
    };

    render(
      <TestApiProvider apis={[[coreApis.translation, custom], mockApis.error()]}>
        {toolbar}
      </TestApiProvider>,
    );
    expect(screen.getByText('YAML herunterladen')).toBeInTheDocument();
    expect(screen.queryByText('Download YAML')).not.toBeInTheDocument();
    expect(screen.getByText('Unsaved Changes')).toBeInTheDocument();
  });
});
