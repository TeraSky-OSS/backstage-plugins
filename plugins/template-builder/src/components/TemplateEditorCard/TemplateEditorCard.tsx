import { Button, Card, CardBody, CardHeader, Flex, Text } from '@backstage/ui';
import { RiHammerLine } from '@remixicon/react';
import { useEntity } from '@backstage/plugin-catalog-react';
import { useNavigate } from 'react-router-dom';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { templateBuilderTranslationRef } from '../../translation';

export function TemplateEditorCard() {
  const { t } = useTranslationRef(templateBuilderTranslationRef);
  const { entity } = useEntity();
  const navigate = useNavigate();

  const handleOpenEditor = () => {
    const { namespace = 'default', kind, name } = entity.metadata;
    const kindStr = typeof kind === 'string' ? kind.toLowerCase() : 'template';
    const path = `/template-builder/edit/${namespace}/${kindStr}/${name}`;
    navigate(path);
  };

  return (
    <Card>
      <CardHeader>
        <Text as="p" variant="title-small" weight="bold">
          {t('templateEditorCard.title')}
        </Text>
      </CardHeader>
      <CardBody>
        <Flex direction="column">
          <Text as="p" variant="body-small" color="secondary" style={{ marginBottom: 'var(--bui-space-4)' }}>
            {t('templateEditorCard.description')}
          </Text>
          <Button variant="primary" iconStart={<RiHammerLine />} onPress={handleOpenEditor} style={{ width: '100%' }}>
            {t('templateEditorCard.openButton')}
          </Button>
        </Flex>
      </CardBody>
    </Card>
  );
}
