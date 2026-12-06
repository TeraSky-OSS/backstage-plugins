import { Component, ReactNode } from 'react';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { templateBuilderTranslationRef } from '../../translation';

function MonacoErrorFallback() {
  const { t } = useTranslationRef(templateBuilderTranslationRef);
  return <div>{t('yamlEditor.editorError')}</div>;
}

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class MonacoErrorBoundary extends Component<Props, State> {
  static getDerivedStateFromError(error: any) {
    // Check if this is a Monaco hit test error
    const errorStr = String(error?.message || '');
    const stackStr = String(error?.stack || '');
    
    if (errorStr.includes('offsetNode') || 
        errorStr.includes('doHitTest') ||
        stackStr.includes('_doHitTestWithCaretPositionFromPoint') ||
        stackStr.includes('monaco-editor')) {
      // Suppress Monaco hit test errors - don't update state
      return null; // Don't update state, continue rendering
    }
    
    // For other errors, show error state
    return { hasError: true };
  }

  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  componentDidCatch(error: any, _errorInfo: any) {
    const errorStr = String(error?.message || '');
    const stackStr = String(error?.stack || '');
    
    // Suppress Monaco hit test errors
    if (errorStr.includes('offsetNode') || 
        errorStr.includes('doHitTest') ||
        stackStr.includes('_doHitTestWithCaretPositionFromPoint')) {
      return;
    }
    
    // Error logged internally
  }

  render() {
    if (this.state.hasError) {
      return <MonacoErrorFallback />;
    }

    return this.props.children;
  }
}
