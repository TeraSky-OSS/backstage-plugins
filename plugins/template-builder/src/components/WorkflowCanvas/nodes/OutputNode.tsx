import { Handle, Position } from '@xyflow/react';
import { Badge, Box, Text } from '@backstage/ui';
import { RiArrowRightUpLine } from '@remixicon/react';
import styles from './nodes.module.css';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { templateBuilderTranslationRef } from '../../../translation';

export interface OutputNodeData {
  type: 'output';
  stepId: string;
  stepName: string;
  outputKeys: string[];
  usageCount: number;
}

export interface OutputNodeProps {
  data: OutputNodeData;
  selected: boolean;
}

export function OutputNode({ data }: OutputNodeProps) {
  const { t } = useTranslationRef(templateBuilderTranslationRef);
  return (
    <Box className={styles.outputNode}>
      <Handle
        type="target"
        position={Position.Top}
        id="input"
        style={{ background: '#4caf50' }}
        isConnectable={false}
      />

      <Box className={styles.nodeHeader}>
        <RiArrowRightUpLine style={{ fontSize: '0.9rem', color: 'var(--bui-fg-positive)' }} />
        <Text variant="body-small" weight="bold">
          {t('nodes.output')}
        </Text>
      </Box>

      <Text variant="body-small" color="secondary" truncate title={data.stepId}>
        {data.stepName}
      </Text>

      {data.outputKeys.length > 0 && (
        <Box mt="1">
          <Badge>{t('nodes.fieldCount', { count: data.outputKeys.length })}</Badge>
        </Box>
      )}

      {data.usageCount > 0 && (
        <Box mt="1">
          <Badge>
            {t('nodes.usedTimes', { usageCount: String(data.usageCount) })}
          </Badge>
        </Box>
      )}

      <Handle
        type="source"
        position={Position.Bottom}
        id="output"
        style={{ background: '#4caf50' }}
        isConnectable={false}
      />
    </Box>
  );
}

export default OutputNode;
