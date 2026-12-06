import { useState } from 'react';
import {
  Box,
  Button,
  ButtonIcon,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  List,
  ListRow,
  Text,
  TextAreaField,
  TextField,
} from '@backstage/ui';
import { RiAddLine, RiDeleteBinLine, RiEditLine } from '@remixicon/react';
import type { OutputLink } from '../../types';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { templateBuilderTranslationRef } from '../../translation';

export interface OutputConfigProps {
  links?: OutputLink[];
  onUpdateLinks: (links: OutputLink[]) => void;
}

export function OutputConfig(props: OutputConfigProps) {
  const { links = [], onUpdateLinks } = props;
  const { t } = useTranslationRef(templateBuilderTranslationRef);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [currentLink, setCurrentLink] = useState<OutputLink>({
    title: '',
    url: '',
  });

  const handleAddClick = () => {
    setCurrentLink({ title: '', url: '' });
    setEditingIndex(null);
    setDialogOpen(true);
  };

  const handleEditClick = (index: number) => {
    setCurrentLink(links[index]);
    setEditingIndex(index);
    setDialogOpen(true);
  };

  const handleSave = () => {
    const newLinks = [...links];
    if (editingIndex !== null) {
      newLinks[editingIndex] = currentLink;
    } else {
      newLinks.push(currentLink);
    }
    onUpdateLinks(newLinks);
    setDialogOpen(false);
  };

  const handleDelete = (index: number) => {
    const newLinks = links.filter((_, i) => i !== index);
    onUpdateLinks(newLinks);
  };

  const linkItems = links.map((link, index) => ({ ...link, id: index }));

  return (
    <Box style={{ padding: 'var(--bui-space-4)' }}>
      <Box style={{ marginBottom: 'var(--bui-space-6)' }}>
        <Flex justify="between" align="center" style={{ marginBottom: 'var(--bui-space-2)' }}>
          <Text as="p" variant="title-x-small" weight="bold">
            {t('outputConfig.title')}
          </Text>
          <Button size="small" iconStart={<RiAddLine />} onPress={handleAddClick} variant="secondary">
            {t('outputConfig.addLink')}
          </Button>
        </Flex>

        {links.length > 0 ? (
          <List items={linkItems}>
            {link => (
              <ListRow
                key={link.id}
                id={link.id}
                textValue={link.title || t('outputConfig.untitledLink')}
                description={link.url}
                customActions={
                  <Flex gap="1">
                    <ButtonIcon
                      aria-label={t('outputConfig.editLink')}
                      icon={<RiEditLine />}
                      size="small"
                      variant="tertiary"
                      onPress={() => handleEditClick(link.id)}
                    />
                    <ButtonIcon
                      aria-label={t('outputConfig.deleteLink')}
                      icon={<RiDeleteBinLine />}
                      size="small"
                      variant="tertiary"
                      onPress={() => handleDelete(link.id)}
                    />
                  </Flex>
                }
              >
                {link.title || t('outputConfig.untitledLink')}
              </ListRow>
            )}
          </List>
        ) : (
          <Box style={{ padding: 'var(--bui-space-6)', textAlign: 'center' }}>
            <Text as="p" variant="body-small" color="secondary">
              {t('outputConfig.noLinks')}
            </Text>
          </Box>
        )}
      </Box>

      <Dialog isOpen={dialogOpen} onOpenChange={isOpen => !isOpen && setDialogOpen(false)} width="500px">
        <DialogHeader>
          {editingIndex !== null
            ? t('outputConfig.editDialogTitle')
            : t('outputConfig.addDialogTitle')}
        </DialogHeader>
        <DialogBody>
          <Flex direction="column" gap="4">
            <TextField
              label={t('outputConfig.linkTitle')}
              value={currentLink.title || ''}
              onChange={val => setCurrentLink({ ...currentLink, title: val })}
              placeholder={t('outputConfig.linkTitlePlaceholder')}
            />
            <TextAreaField
              label={t('outputConfig.linkUrl')}
              value={currentLink.url || ''}
              onChange={val => setCurrentLink({ ...currentLink, url: val })}
              placeholder="${{ steps.publish.output.remoteUrl }}"
              description={t('outputConfig.linkUrlHelp', { syntax: '${{ }}' })}
              rows={2}
            />
            <TextField
              label={t('outputConfig.linkIcon')}
              value={currentLink.icon || ''}
              onChange={val => setCurrentLink({ ...currentLink, icon: val })}
              placeholder="github"
            />
          </Flex>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onPress={() => setDialogOpen(false)}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" onPress={handleSave}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </Dialog>
    </Box>
  );
}
