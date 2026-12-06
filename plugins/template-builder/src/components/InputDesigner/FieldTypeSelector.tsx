import { useState, useMemo } from 'react';
import { Box, Button, Flex, Select, Text, TextField } from '@backstage/ui';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { templateBuilderTranslationRef } from '../../translation';

export interface FieldTypeOption {
  value: string;
  label: string;
  description?: string;
  isCustom: boolean;
}

const BUILT_IN_TYPES: FieldTypeOption[] = [
  { value: 'string', label: 'String', description: 'Text input', isCustom: false },
  { value: 'number', label: 'Number', description: 'Numeric input', isCustom: false },
  { value: 'integer', label: 'Integer', description: 'Integer input', isCustom: false },
  { value: 'boolean', label: 'Boolean', description: 'Checkbox', isCustom: false },
  { value: 'array', label: 'Array', description: 'List of items', isCustom: false },
  { value: 'object', label: 'Object', description: 'Nested object', isCustom: false },
];

const CUSTOM_OPTION_ID = '__custom__';

type FieldTypeKey =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'array'
  | 'object';

export interface FieldTypeSelectorProps {
  value: string;
  customFieldType?: string;
  availableExtensions: string[];
  onChange: (type: string, isCustom: boolean) => void;
  fullWidth?: boolean;
}

export function FieldTypeSelector(props: FieldTypeSelectorProps) {
  const { value, customFieldType, availableExtensions, onChange } = props;
  const { t } = useTranslationRef(templateBuilderTranslationRef);
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customFieldName, setCustomFieldName] = useState('');

  const displayValue = customFieldType || value;
  const isCustom = !!customFieldType;

  // Build dynamic list of custom field extensions
  const customFieldTypes = useMemo(() => {
    return availableExtensions.map(ext => ({
      value: ext,
      label: ext,
      description: t('fieldTypeSelector.customFieldExtension'),
      isCustom: true,
    }));
  }, [availableExtensions, t]);

  const handleChange = (newValue: string) => {
    if (newValue === CUSTOM_OPTION_ID) {
      setShowCustomInput(true);
      return;
    }

    const customType = customFieldTypes.find(type => type.value === newValue);
    if (customType) {
      onChange(newValue, true);
    } else {
      onChange(newValue, false);
    }
  };

  const handleCustomFieldSubmit = () => {
    if (customFieldName.trim()) {
      onChange(customFieldName.trim(), true);
      setCustomFieldName('');
      setShowCustomInput(false);
    }
  };

  if (showCustomInput) {
    return (
      <Box>
        <TextField
          label={t('fieldTypeSelector.customTypeName')}
          value={customFieldName}
          onChange={setCustomFieldName}
          size="small"
          placeholder={t('fieldTypeSelector.customTypePlaceholder')}
          description={t('fieldTypeSelector.customTypeHelp')}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              handleCustomFieldSubmit();
            }
          }}
        />
        <Flex mt="1" gap="2">
          <Button variant="primary" size="small" onPress={handleCustomFieldSubmit}>
            {t('fieldTypeSelector.add')}
          </Button>
          <Button
            variant="secondary"
            size="small"
            onPress={() => {
              setShowCustomInput(false);
              setCustomFieldName('');
            }}
          >
            {t('common.cancel')}
          </Button>
        </Flex>
      </Box>
    );
  }

  const options = [
    {
      title: t('fieldTypeSelector.basicTypes'),
      options: BUILT_IN_TYPES.map(type => ({
        id: type.value,
        label: t(`fieldTypes.${type.value as FieldTypeKey}`),
      })),
    },
    ...(customFieldTypes.length > 0
      ? [
          {
            title: t('fieldTypeSelector.availableExtensions', {
              extensionCount: String(customFieldTypes.length),
            }),
            options: customFieldTypes.map(type => ({ id: type.value, label: type.label })),
          },
        ]
      : []),
    {
      title: t('fieldTypeSelector.other'),
      options: [
        { id: CUSTOM_OPTION_ID, label: t('fieldTypeSelector.addCustomType') },
      ],
    },
  ];

  return (
    <Box>
      <Select
        label={t('fieldTypeSelector.fieldType')}
        value={displayValue}
        onChange={key => handleChange(key as string)}
        options={options}
      />
      {isCustom && (
        <Text variant="body-small" color="secondary">
          {t('fieldTypeSelector.usingCustomExtension', {
            name: customFieldType,
          })}
        </Text>
      )}
    </Box>
  );
}
