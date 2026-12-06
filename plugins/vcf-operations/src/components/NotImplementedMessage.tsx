import { FC } from 'react';
import { Alert, Badge, Box, Card, CardBody, CardHeader, Flex, Text } from '@backstage/ui';
import { RiTimeLine } from '@remixicon/react';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { vcfOperationsTranslationRef } from '../translation';

interface NotImplementedMessageProps {
  entityType: string;
  entityKind?: string;
  reason: string;
}

export const NotImplementedMessage: FC<NotImplementedMessageProps> = ({
  entityType,
  entityKind,
  reason,
}) => {
  const { t } = useTranslationRef(vcfOperationsTranslationRef);
  return (
    <Box p="4">
      <Alert
        status="info"
        title={t('notImplemented.title')}
        description={
          entityKind
            ? t('notImplemented.descriptionWithKind', {
                entityType: <strong>{entityType}</strong>,
                entityKind: <strong>{entityKind}</strong>,
              })
            : t('notImplemented.description', {
                entityType: <strong>{entityType}</strong>,
              })
        }
      />

      <Card style={{ marginTop: 'var(--bui-space-4)', textAlign: 'center' }}>
        <CardHeader>
          <Flex align="center" justify="center" gap="2">
            <RiTimeLine size={32} style={{ color: 'var(--bui-fg-secondary)' }} />
            <Text weight="bold">{t('notImplemented.featureInDevelopment')}</Text>
          </Flex>
        </CardHeader>
        <CardBody>
          <Text style={{ color: 'var(--bui-fg-secondary)', display: 'block', marginBottom: 'var(--bui-space-2)' }}>
            {reason}
          </Text>
          <Badge icon={<RiTimeLine />}>{t('notImplemented.comingSoon')}</Badge>
        </CardBody>
      </Card>
    </Box>
  );
};
