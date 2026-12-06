import { Handle, Position } from '@xyflow/react';
import { Box, Text } from '@backstage/ui';
import { RiPlayLine } from '@remixicon/react';
import styles from './nodes.module.css';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { templateBuilderTranslationRef } from '../../../translation';

export function StartNode() {
  const { t } = useTranslationRef(templateBuilderTranslationRef);
  return (
    <Box className={styles.startNode}>
      <Box className={styles.startNodeIcon}>
        <RiPlayLine />
      </Box>
      <Text variant="body-small" weight="bold">
        {t('nodes.start')}
      </Text>
      <Handle
        type="source"
        position={Position.Right}
        id="start-output"
        style={{ background: '#555' }}
        isConnectable={false}
      />
    </Box>
  );
}

export default StartNode;
