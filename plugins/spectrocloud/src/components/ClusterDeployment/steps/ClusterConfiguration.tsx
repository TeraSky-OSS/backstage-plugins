import { useState } from 'react';
import { Box, Button, ButtonIcon, Flex, Text, TextAreaField, TextField } from '@backstage/ui';
import { RiAddLine, RiDeleteBinLine } from '@remixicon/react';
import { spectroCloudTranslationRef } from '../../../translation';
import { useTranslationRef } from '@backstage/frontend-plugin-api';

interface ClusterConfigurationProps {
  clusterName: string;
  clusterDescription?: string;
  clusterTags: string[];
  clusterVariables: Record<string, any>;
  onUpdate: (updates: {
    clusterName?: string;
    clusterDescription?: string;
    clusterTags?: string[];
    clusterVariables?: Record<string, any>;
  }) => void;
}

export const ClusterConfiguration = ({
  clusterName,
  clusterDescription,
  clusterTags,
  onUpdate,
}: ClusterConfigurationProps) => {
  const { t } = useTranslationRef(spectroCloudTranslationRef);
  const [tags, setTags] = useState<string[]>(clusterTags || []);

  const updateTags = (tagList: string[]) => {
    const filtered = tagList.filter(tag => tag.trim() !== '');
    onUpdate({ clusterTags: filtered });
  };

  const handleAddTag = () => {
    setTags([...tags, '']);
  };

  const handleRemoveTag = (index: number) => {
    const updated = [...tags];
    updated.splice(index, 1);
    setTags(updated);
    updateTags(updated);
  };

  const handleTagChange = (index: number, value: string) => {
    const updated = [...tags];
    updated[index] = value;
    setTags(updated);
    updateTags(updated);
  };

  return (
    <Box p="4">
      <Text variant="title-medium" weight="bold" as="div">
        {t('clusterConfiguration.title')}
      </Text>
      <Box mt="1" mb="4">
        <Text variant="body-small" color="secondary">
          {t('clusterConfiguration.description')}
        </Text>
      </Box>

      <Box mb="4">
        <TextField
          label={t('clusterConfiguration.clusterNameLabel')}
          value={clusterName}
          onChange={value => onUpdate({ clusterName: value })}
          isRequired
          description={t('clusterConfiguration.clusterNameDescription')}
        />
      </Box>

      <Box mb="4">
        <TextAreaField
          label={t('clusterConfiguration.descriptionLabel')}
          value={clusterDescription || ''}
          onChange={value => onUpdate({ clusterDescription: value })}
          rows={3}
          description={t('clusterConfiguration.descriptionDescription')}
        />
      </Box>

      <Box mt="6">
        <Text variant="title-small" weight="bold" as="div">
          {t('clusterConfiguration.tagsTitle')}
        </Text>
        <Box mt="1" mb="4">
          <Text variant="body-small" color="secondary">
            {t('clusterConfiguration.tagsDescription')}
          </Text>
        </Box>

        {tags.map((tag, index) => (
          <Flex key={index} align="center" gap="2" mb="2">
            <Box style={{ flexGrow: 1 }}>
              <TextField
                label={t('clusterConfiguration.tagKeyLabel')}
                value={tag}
                onChange={value => handleTagChange(index, value)}
                size="small"
                description={t('clusterConfiguration.tagKeyDescription')}
              />
            </Box>
            <ButtonIcon
              icon={<RiDeleteBinLine />}
              onPress={() => handleRemoveTag(index)}
              size="small"
              aria-label={t('clusterConfiguration.removeTag')}
            />
          </Flex>
        ))}

        <Button iconStart={<RiAddLine />} onPress={handleAddTag} size="small">
          {t('clusterConfiguration.addTag')}
        </Button>
      </Box>
    </Box>
  );
};
