import { useState } from 'react';
import {
  Box,
  Flex,
  Text,
  TextField,
  TextAreaField,
  NumberField,
  Tag,
  TagGroup,
  ToggleButton,
  ToggleButtonGroup,
} from '@backstage/ui';
import { RiCodeLine, RiFunctionLine, RiText } from '@remixicon/react';
import { VariablePicker, Variable } from './VariablePicker';
import styles from './ExpressionBuilder.module.css';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { templateBuilderTranslationRef } from '../../translation';

type ExpressionMode = 'static' | 'variable' | 'expression';

export interface ExpressionBuilderProps {
  value?: any;
  onChange: (value: any) => void;
  availableVariables: Variable[];
  propertyType?: string | string[];
}

export function ExpressionBuilder(props: ExpressionBuilderProps) {
  const { value, onChange, availableVariables, propertyType } = props;
  const { t } = useTranslationRef(templateBuilderTranslationRef);

  // Determine mode from value
  const getInitialMode = (): ExpressionMode => {
    if (typeof value === 'string') {
      if (value.startsWith('${{') && value.endsWith('}}')) {
        const inner = value.slice(3, -2).trim();
        // Check if it's a simple variable reference
        if (/^[a-zA-Z0-9._]+$/.test(inner)) {
          return 'variable';
        }
        return 'expression';
      }
    }
    return 'static';
  };

  const [mode, setMode] = useState<ExpressionMode>(getInitialMode());

  const handleModeChange = (newMode: ExpressionMode) => {
    setMode(newMode);

    // Clear value when changing modes
    if (newMode === 'static') {
      onChange('');
    } else if (newMode === 'variable') {
      onChange('');
    } else if (newMode === 'expression') {
      onChange('${{  }}');
    }
  };

  const handleStaticChange = (newValue: string) => {
    if (propertyType === 'boolean') {
      onChange(newValue.toLowerCase() === 'true');
    } else {
      onChange(newValue);
    }
  };

  const handleVariableSelect = (variableValue: string) => {
    onChange(variableValue);
  };

  const renderInput = () => {
    switch (mode) {
      case 'static':
        if (propertyType === 'number' || propertyType === 'integer') {
          return (
            <NumberField
              value={typeof value === 'number' ? value : undefined}
              onChange={n => onChange(n)}
              placeholder={t('expressionBuilder.staticPlaceholder')}
            />
          );
        }
        return (
          <TextField
            value={typeof value === 'string' ? value : ''}
            onChange={handleStaticChange}
            placeholder={t('expressionBuilder.staticPlaceholder')}
          />
        );

      case 'variable':
        return (
          <>
            <VariablePicker
              variables={availableVariables}
              value={value}
              onChange={handleVariableSelect}
              placeholder={t('expressionBuilder.variablePlaceholder')}
            />
            {value && (
              <Box className={styles.expressionPreview}>
                <Text variant="body-small" color="secondary">
                  {t('expressionBuilder.expressionLabel')}
                </Text>
                <Text variant="body-medium">{value}</Text>
              </Box>
            )}
          </>
        );

      case 'expression':
        return (
          <>
            <TextAreaField
              value={value || '${{  }}'}
              onChange={onChange}
              placeholder="${{ expression }}"
              rows={2}
              description={t('expressionBuilder.expressionHelp', { syntax: '${{ }}' })}
            />
            <Box mt="2">
              <Text variant="body-small" color="secondary">
                {t('expressionBuilder.quickInsert')}
              </Text>
              <Box mt="1">
                <TagGroup
                  items={availableVariables
                    .slice(0, 5)
                    .map(v => ({ id: v.value, label: v.label }))}
                >
                  {item => (
                    <Tag id={item.id} onPress={() => onChange(String(item.id))}>
                      {item.label}
                    </Tag>
                  )}
                </TagGroup>
              </Box>
            </Box>
          </>
        );

      default:
        return null;
    }
  };

  return (
    <Flex direction="column" gap="2">
      <ToggleButtonGroup
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[mode]}
        onSelectionChange={keys => {
          const [newMode] = Array.from(keys) as ExpressionMode[];
          if (newMode) {
            handleModeChange(newMode);
          }
        }}
      >
        <ToggleButton id="static" iconStart={<RiText />}>
          {t('expressionBuilder.modeStatic')}
        </ToggleButton>
        <ToggleButton id="variable" iconStart={<RiFunctionLine />}>
          {t('expressionBuilder.modeVariable')}
        </ToggleButton>
        <ToggleButton id="expression" iconStart={<RiCodeLine />}>
          {t('expressionBuilder.modeExpression')}
        </ToggleButton>
      </ToggleButtonGroup>

      {renderInput()}
    </Flex>
  );
}
