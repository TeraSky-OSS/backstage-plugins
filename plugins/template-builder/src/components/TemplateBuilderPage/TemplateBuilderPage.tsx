import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Progress } from '@backstage/core-components';
import { useApi, useTranslationRef } from '@backstage/frontend-plugin-api';
import { Alert, Box } from '@backstage/ui';
import { templateBuilderApiRef } from '../../api';
import { EditorLayout } from './EditorLayout';
import { useTemplateState } from './useTemplateState';
import { useFieldExtensions } from '../../hooks/useFieldExtensions';
import { yamlToState } from '../../utils/templateSerializer';
import type { AvailableAction } from '../../types';
import { templateBuilderTranslationRef } from '../../translation';

export function TemplateBuilderPage() {
  const { namespace, kind, name } = useParams<{ namespace?: string; kind?: string; name?: string }>();
  const api = useApi(templateBuilderApiRef);
  const { t } = useTranslationRef(templateBuilderTranslationRef);
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [availableActions, setAvailableActions] = useState<AvailableAction[]>([]);
  
  const { state, actions, canUndo, canRedo } = useTemplateState();
  const { extensions: fieldExtensions, loading: extensionsLoading, error: extensionsError } = useFieldExtensions();

  // Categories are stored as message keys and translated for display
  const translatedActions = useMemo(
    () =>
      availableActions.map(action => ({
        ...action,
        category: t(`actionCategories.${action.category as ActionCategoryKey}`),
      })),
    [availableActions, t],
  );

  // Load template if editing existing one
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      setError(undefined);
      setLoadFailed(false);

      try {
        // Load available actions
        const actionsData = await api.getAvailableActions();
        const formattedActions: AvailableAction[] = actionsData.map(action => ({
          id: action.id,
          name: action.description || action.id,
          description: action.description,
          category: getCategoryFromActionId(action.id),
          schema: action.schema,
        }));
        setAvailableActions(formattedActions);

        // Load existing template if editing
        if (namespace && kind && name) {
          const entityRef = `${kind}:${namespace}/${name}`;
          const templateYaml = await api.getTemplate(entityRef);
          const templateState = yamlToState(templateYaml);
          actions.setState(templateState);
        }
      } catch (err) {
        if (err instanceof Error) {
          setError(err.message);
        } else {
          setLoadFailed(true);
        }
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [namespace, kind, name, api, actions]);

  if (loading || extensionsLoading) {
    return <Progress />;
  }

  if (error || loadFailed || extensionsError) {
    return (
      <Box p="6">
        <Alert
          status="danger"
          title={t('templateBuilderPage.errorTitle')}
          description={
            error ||
            (loadFailed ? t('templateBuilderPage.loadFailed') : extensionsError)
          }
        />
        {extensionsError && (
          <Alert
            status="warning"
            description={t('templateBuilderPage.extensionsDiscoveryFailed')}
            style={{ marginTop: 'var(--bui-space-4)' }}
          />
        )}
      </Box>
    );
  }

  return (
      <EditorLayout
        state={state}
        actions={actions}
        canUndo={canUndo}
        canRedo={canRedo}
        availableActions={translatedActions}
        fieldExtensions={fieldExtensions}
      />
  );
}

type ActionCategoryKey =
  | 'fileOperations'
  | 'gitOperations'
  | 'catalogOperations'
  | 'github'
  | 'gitlab'
  | 'debugging'
  | 'other';

function getCategoryFromActionId(actionId: string): ActionCategoryKey {
  const categories: Record<string, ActionCategoryKey> = {
    'fetch:': 'fileOperations',
    'fs:': 'fileOperations',
    'publish:': 'gitOperations',
    'catalog:': 'catalogOperations',
    'github:': 'github',
    'gitlab:': 'gitlab',
    'debug:': 'debugging',
  };

  for (const [prefix, category] of Object.entries(categories)) {
    if (actionId.startsWith(prefix)) {
      return category;
    }
  }

  return 'other';
}
