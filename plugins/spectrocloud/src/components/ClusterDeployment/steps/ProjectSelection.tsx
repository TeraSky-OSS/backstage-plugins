import { useEffect, useState } from 'react';
import type { Key } from 'react';
import { Alert, Box, Combobox, Text } from '@backstage/ui';
import { Progress } from '@backstage/core-components';
import { useApi, useTranslationRef } from '@backstage/frontend-plugin-api';
import { spectroCloudApiRef } from '../../../api';
import { SpectroCloudProject } from '../../../api/SpectroCloudApi';
import { spectroCloudTranslationRef } from '../../../translation';

interface ProjectSelectionProps {
  selectedProjectUid?: string;
  onSelect: (projectUid: string, projectName: string) => void;
}

export const ProjectSelection = ({
  selectedProjectUid,
  onSelect,
}: ProjectSelectionProps) => {
  const { t } = useTranslationRef(spectroCloudTranslationRef);
  const spectroCloudApi = useApi(spectroCloudApiRef);
  const [projects, setProjects] = useState<SpectroCloudProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message?: string }>();

  useEffect(() => {
    const fetchProjects = async () => {
      try {
        setLoading(true);
        const result = await spectroCloudApi.getProjects();
        // Sort projects alphabetically
        const sortedProjects = result.sort((a, b) =>
          a.metadata.name.localeCompare(b.metadata.name)
        );
        setProjects(sortedProjects);
        setError(undefined);
      } catch (err) {
        setError({ message: err instanceof Error ? err.message : undefined });
      } finally {
        setLoading(false);
      }
    };

    fetchProjects();
  }, [spectroCloudApi]);

  if (loading) {
    return (
      <Box display="flex" style={{ justifyContent: 'center', alignItems: 'center' }} minHeight="200px">
        <Progress />
      </Box>
    );
  }

  if (error) {
    return (
      <Box p="4">
        <Alert
          status="danger"
          description={error.message ?? t('projectSelection.loadError')}
        />
      </Box>
    );
  }

  return (
    <Box p="4">
      <Text variant="title-medium" weight="bold" as="div">
        {t('projectSelection.title')}
      </Text>
      <Box mt="1" mb="4">
        <Text variant="body-small" color="secondary">
          {t('projectSelection.description')}
        </Text>
      </Box>

      <Combobox
        options={projects.map(p => ({
          id: p.metadata.uid,
          label: p.metadata.name,
          description: p.spec?.description,
        }))}
        label={t('projectSelection.projectLabel')}
        isRequired
        description={t('projectSelection.projectsAvailable', {
          count: projects.length,
        })}
        value={selectedProjectUid ?? null}
        onChange={(key: Key | null) => {
          if (key !== null) {
            const project = projects.find(p => p.metadata.uid === key);
            if (project) {
              onSelect(project.metadata.uid, project.metadata.name);
            }
          }
        }}
      />
    </Box>
  );
};
