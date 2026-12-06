import { useMemo, useState } from 'react';
import {
  Accordion,
  AccordionPanel,
  AccordionTrigger,
  Box,
  Button,
  ButtonIcon,
  Checkbox,
  Flex,
  NumberField,
  Select,
  Tag,
  TagGroup,
  Text,
  TextAreaField,
  TextField,
} from '@backstage/ui';
import { RiAddLine, RiDeleteBinLine, RiEditLine } from '@remixicon/react';
import type { FieldDefinition } from '../../types';
import { FieldTypeSelector } from './FieldTypeSelector';
import styles from './FieldPropertiesForm.module.css';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { templateBuilderTranslationRef } from '../../translation';

// Widget ids map to `widgets.<id>` messages
const COMMON_WIDGETS = [
  'text',
  'textarea',
  'password',
  'email',
  'url',
  'color',
  'date',
  'datetime',
  'time',
  'radio',
  'select',
  'checkboxes',
  'range',
  'updown',
  'hidden',
] as const;

// Type ids map to `fieldTypes.<id>` messages
const NESTED_TYPES = [
  'string',
  'number',
  'integer',
  'boolean',
  'array',
  'object',
] as const;

const ITEM_TYPES = ['string', 'number', 'integer', 'boolean', 'object'] as const;

export interface FieldPropertiesFormProps {
  field: FieldDefinition;
  fieldName: string;
  fieldExtensions: string[];
  onUpdate: (updates: Partial<FieldDefinition>) => void;
}

export function FieldPropertiesForm(props: FieldPropertiesFormProps) {
  const { field, fieldName, fieldExtensions, onUpdate } = props;
  const { t } = useTranslationRef(templateBuilderTranslationRef);

  const widgetOptions = useMemo(
    () => [
      { id: '', label: t('widgets.default') },
      ...COMMON_WIDGETS.map(widget => ({
        id: widget,
        label: t(`widgets.${widget}`),
      })),
    ],
    [t],
  );
  const nestedTypeOptions = useMemo(
    () => NESTED_TYPES.map(type => ({ id: type, label: t(`fieldTypes.${type}`) })),
    [t],
  );
  const itemTypeOptions = useMemo(
    () => ITEM_TYPES.map(type => ({ id: type, label: t(`fieldTypes.${type}`) })),
    [t],
  );
  const [enumInput, setEnumInput] = useState('');
  const [editingNestedField, setEditingNestedField] = useState<string | null>(null);
  const [nestedFieldDialog, setNestedFieldDialog] = useState(false);

  const handleTypeChange = (type: string, isCustom: boolean) => {
    if (isCustom) {
      onUpdate({ type: 'string', uiField: type });
    } else {
      onUpdate({ type, uiField: undefined });
    }
  };

  const handleUiOptionsChange = (key: string, value: any) => {
    const currentOptions = field.uiOptions || {};
    onUpdate({
      uiOptions: {
        ...currentOptions,
        [key]: value,
      },
    });
  };

  const handleAddEnumValue = () => {
    if (enumInput.trim()) {
      const currentEnum = field.enum || [];
      onUpdate({ enum: [...currentEnum, enumInput.trim()] });
      setEnumInput('');
    }
  };

  const handleRemoveEnumValue = (index: number) => {
    const currentEnum = field.enum || [];
    onUpdate({ enum: currentEnum.filter((_, i) => i !== index) });
  };

  const handleAddNestedProperty = () => {
    const newKey = `property_${Object.keys(field.properties || {}).length + 1}`;
    const currentProperties = field.properties || {};
    onUpdate({
      properties: {
        ...currentProperties,
        [newKey]: {
          title: 'New Property',
          type: 'string',
        },
      },
    });
  };

  const handleUpdateNestedProperty = (key: string, updates: Partial<FieldDefinition>) => {
    const currentProperties = field.properties || {};
    onUpdate({
      properties: {
        ...currentProperties,
        [key]: { ...currentProperties[key], ...updates },
      },
    });
  };

  const handleDeleteNestedProperty = (key: string) => {
    const currentProperties = field.properties || {};
    const { [key]: _, ...rest } = currentProperties;
    onUpdate({ properties: rest });
  };

  const handleUpdateArrayItems = (updates: Partial<FieldDefinition>) => {
    const currentItems = field.items || { title: '', type: 'string' };
    onUpdate({
      items: { ...currentItems, ...updates } as FieldDefinition,
    });
  };

  const enumTagItems = (field.enum || []).map((value, index) => ({
    id: String(index),
    value: String(value),
  }));

  return (
    <Box style={{ paddingTop: 'var(--bui-space-2)' }}>
      <Text as="div" variant="body-small" color="secondary">
        {t('fieldPropertiesForm.fieldKey', { fieldName })}
      </Text>

      <Box mt="2" mb="2">
        <Text as="div" variant="title-x-small" weight="bold" style={{ marginBottom: 'var(--bui-space-1)' }}>
          {t('fieldPropertiesForm.basicInformation')}
        </Text>
        <TextField
          label={t('fieldPropertiesForm.fieldTitle')}
          value={field.title}
          onChange={value => onUpdate({ title: value })}
          size="small"
        />
        <Box mt="1">
          <TextAreaField
            label={t('common.description')}
            value={field.description || ''}
            onChange={value => onUpdate({ description: value })}
            rows={2}
          />
        </Box>
        <Box mt="1">
          <FieldTypeSelector
            value={field.type}
            customFieldType={field.uiField}
            availableExtensions={fieldExtensions}
            onChange={handleTypeChange}
          />
        </Box>
      </Box>

      <hr className={styles.divider} />

      {/* Enum/Options for Select/Radio */}
      {(field.type === 'string' || field.type === 'number') && (
        <>
          <Box mt="2" mb="2">
            <Text as="div" variant="title-x-small" weight="bold" style={{ marginBottom: 'var(--bui-space-1)' }}>
              {t('fieldPropertiesForm.enumOptions')}
            </Text>
            <Text as="div" variant="body-small" color="secondary">
              {t('fieldPropertiesForm.enumOptionsDescription')}
            </Text>

            <Flex mt="1" gap="2">
              <Box style={{ flex: 1 }}>
                <TextField
                  label={t('fieldPropertiesForm.addOption')}
                  value={enumInput}
                  onChange={setEnumInput}
                  size="small"
                  placeholder={t('fieldPropertiesForm.addOptionPlaceholder')}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddEnumValue();
                    }
                  }}
                />
              </Box>
            </Flex>

            {enumTagItems.length > 0 && (
              <Box mt="1">
                <TagGroup
                  items={enumTagItems}
                  onRemove={keys => {
                    const [key] = keys;
                    if (typeof key === 'string') {
                      handleRemoveEnumValue(Number(key));
                    }
                  }}
                >
                  {item => (
                    <Tag id={item.id} textValue={item.value}>
                      {item.value}
                    </Tag>
                  )}
                </TagGroup>
              </Box>
            )}
          </Box>
          <hr className={styles.divider} />
        </>
      )}

      <Box mt="2" mb="2">
        <Text as="div" variant="title-x-small" weight="bold" style={{ marginBottom: 'var(--bui-space-1)' }}>
          {t('fieldPropertiesForm.validation')}
        </Text>

        {(field.type === 'string' && !field.uiField) && (
          <Flex direction="column" gap="1">
            <TextField
              label={t('fieldPropertiesForm.pattern')}
              value={field.pattern || ''}
              onChange={value => onUpdate({ pattern: value })}
              size="small"
              placeholder="^[a-z]+$"
            />
            <NumberField
              label={t('fieldPropertiesForm.minLength')}
              value={field.minLength}
              onChange={value => onUpdate({ minLength: Number.isNaN(value) ? undefined : value })}
              size="small"
            />
            <NumberField
              label={t('fieldPropertiesForm.maxLength')}
              value={field.maxLength}
              onChange={value => onUpdate({ maxLength: Number.isNaN(value) ? undefined : value })}
              size="small"
            />
          </Flex>
        )}

        {(field.type === 'number' || field.type === 'integer') && (
          <Flex direction="column" gap="1">
            <NumberField
              label={t('fieldPropertiesForm.minimum')}
              value={field.minimum}
              onChange={value => onUpdate({ minimum: Number.isNaN(value) ? undefined : value })}
              size="small"
            />
            <NumberField
              label={t('fieldPropertiesForm.maximum')}
              value={field.maximum}
              onChange={value => onUpdate({ maximum: Number.isNaN(value) ? undefined : value })}
              size="small"
            />
          </Flex>
        )}
      </Box>

      <hr className={styles.divider} />

      <Box mt="2" mb="2">
        <Text as="div" variant="title-x-small" weight="bold" style={{ marginBottom: 'var(--bui-space-1)' }}>
          {t('fieldPropertiesForm.defaultValue')}
        </Text>
        {field.type === 'boolean' ? (
          <Checkbox
            isSelected={field.default === true}
            onChange={isSelected => onUpdate({ default: isSelected })}
          >
            {t('fieldPropertiesForm.defaultValueCheckbox')}
          </Checkbox>
        ) : (
          <TextField
            label={t('fieldPropertiesForm.defaultValue')}
            value={field.default ?? ''}
            onChange={value => onUpdate({ default: value })}
            size="small"
          />
        )}
      </Box>

      <hr className={styles.divider} />

      <Box mt="2">
        <Accordion>
          <AccordionTrigger>
            <Text variant="title-x-small" weight="bold">{t('fieldPropertiesForm.uiOptions')}</Text>
          </AccordionTrigger>
          <AccordionPanel>
            <Box width="100%">
              <Select
                label={t('fieldPropertiesForm.widget')}
                value={field.uiWidget || ''}
                onChange={key => onUpdate({ uiWidget: key as string })}
                options={widgetOptions}
              />

              <Box mt="1">
                <TextField
                  label={t('fieldPropertiesForm.placeholder')}
                  value={field.uiPlaceholder || ''}
                  onChange={value => onUpdate({ uiPlaceholder: value })}
                  size="small"
                />
              </Box>

              <Box mt="1">
                <TextAreaField
                  label={t('fieldPropertiesForm.helpText')}
                  value={field.uiHelp || ''}
                  onChange={value => onUpdate({ uiHelp: value })}
                  rows={2}
                />
              </Box>

              <Box mt="1">
                <NumberField
                  label={t('fieldPropertiesForm.rows')}
                  value={(field.uiOptions as any)?.rows ?? undefined}
                  onChange={value =>
                    handleUiOptionsChange('rows', Number.isNaN(value) ? undefined : value)
                  }
                  size="small"
                />
              </Box>

              <Box mt="1">
                <TextField
                  label={t('fieldPropertiesForm.emptyValue')}
                  value={(field.uiOptions as any)?.emptyValue || ''}
                  onChange={value => handleUiOptionsChange('emptyValue', value)}
                  size="small"
                  description={t('fieldPropertiesForm.emptyValueHelp')}
                />
              </Box>

              <Box mt="2">
                <Checkbox
                  isSelected={field.uiAutofocus || false}
                  onChange={isSelected => onUpdate({ uiAutofocus: isSelected })}
                >
                  {t('fieldPropertiesForm.autofocus')}
                </Checkbox>
              </Box>

              <Checkbox
                isSelected={field.uiDisabled || false}
                onChange={isSelected => onUpdate({ uiDisabled: isSelected })}
              >
                {t('fieldPropertiesForm.disabled')}
              </Checkbox>

              <Checkbox
                isSelected={field.uiReadonly || false}
                onChange={isSelected => onUpdate({ uiReadonly: isSelected })}
              >
                {t('fieldPropertiesForm.readonly')}
              </Checkbox>
            </Box>
          </AccordionPanel>
        </Accordion>
      </Box>

      {/* Custom Field Options */}
      {field.uiField && (
        <Box mt="2">
          <Accordion>
            <AccordionTrigger>
              <Text variant="title-x-small" weight="bold">
                {t('fieldPropertiesForm.customOptionsTitle', {
                  fieldExtension: field.uiField,
                })}
              </Text>
            </AccordionTrigger>
            <AccordionPanel>
              <Box width="100%">
                <Text as="div" variant="body-small" color="secondary">
                  {t('fieldPropertiesForm.customOptionsDescription', {
                    fieldExtension: field.uiField,
                  })}
                </Text>
                <Text as="div" variant="body-small" color="secondary">
                  • <strong>allowedHosts:</strong>{' '}
                  {t('fieldPropertiesForm.optionAllowedHosts')}
                  <br />
                  • <strong>allowedOwners:</strong>{' '}
                  {t('fieldPropertiesForm.optionAllowedOwners')}
                  <br />
                  • <strong>catalogFilter:</strong>{' '}
                  {t('fieldPropertiesForm.optionCatalogFilter')}
                  <br />
                  • <strong>requestUserCredentials:</strong>{' '}
                  {t('fieldPropertiesForm.optionRequestUserCredentials')}
                </Text>

                <Box mt="1">
                  <TextAreaField
                    value={field.uiOptions ? JSON.stringify(field.uiOptions, null, 2) : '{}'}
                    onChange={value => {
                      try {
                        const parsed = JSON.parse(value);
                        onUpdate({ uiOptions: parsed });
                      } catch {
                        // Invalid JSON, don't update
                      }
                    }}
                    rows={8}
                    placeholder={`{
  "allowedHosts": ["github.com"],
  "requestUserCredentials": true
}`}
                    description={t('fieldPropertiesForm.customOptionsHelp')}
                  />
                </Box>
              </Box>
            </AccordionPanel>
          </Accordion>
        </Box>
      )}

      {/* Nested Object Properties */}
      {field.type === 'object' && (
        <Box mt="2">
          <Accordion defaultExpanded>
            <AccordionTrigger>
              <Text variant="title-x-small" weight="bold">{t('fieldPropertiesForm.objectProperties')}</Text>
            </AccordionTrigger>
            <AccordionPanel>
              <Box width="100%">
                <Text as="div" variant="body-small" color="secondary">
                  {t('fieldPropertiesForm.objectPropertiesDescription')}
                </Text>

                <Box mt="1" mb="1">
                  <Button
                    size="small"
                    iconStart={<RiAddLine />}
                    onPress={handleAddNestedProperty}
                    variant="secondary"
                    style={{ width: '100%' }}
                  >
                    {t('fieldPropertiesForm.addProperty')}
                  </Button>
                </Box>

                {field.properties && Object.keys(field.properties).length > 0 ? (
                  <Box>
                    {Object.entries(field.properties).map(([key, prop]) => (
                      <Box key={key} className={styles.nestedPropertyRow}>
                        <Box style={{ flex: 1, minWidth: 0 }}>
                          <Text as="div" variant="body-small">{`${key}: ${prop.title || key}`}</Text>
                          <Text as="div" variant="body-small" color="secondary">
                            {prop.description
                              ? t('fieldPropertiesForm.propertyTypeWithDescription', {
                                  type: prop.type,
                                  description: prop.description,
                                })
                              : t('fieldPropertiesForm.propertyType', { type: prop.type })}
                          </Text>
                        </Box>
                        <Flex gap="1">
                          <ButtonIcon
                            aria-label={t('fieldPropertiesForm.editProperty', { key })}
                            icon={<RiEditLine />}
                            size="small"
                            variant="tertiary"
                            onPress={() => {
                              setEditingNestedField(key);
                              setNestedFieldDialog(true);
                            }}
                          />
                          <ButtonIcon
                            aria-label={t('fieldPropertiesForm.deleteProperty', { key })}
                            icon={<RiDeleteBinLine />}
                            size="small"
                            variant="tertiary"
                            onPress={() => handleDeleteNestedProperty(key)}
                          />
                        </Flex>
                      </Box>
                    ))}
                  </Box>
                ) : (
                  <Text as="div" variant="body-small" color="secondary" style={{ marginTop: 'var(--bui-space-1)' }}>
                    {t('fieldPropertiesForm.noProperties')}
                  </Text>
                )}

                {/* Nested Field Editor - Simplified inline editor */}
                {editingNestedField && field.properties?.[editingNestedField] && nestedFieldDialog && (
                  <Box className={styles.nestedFieldEditor}>
                    <Text as="div" variant="title-x-small" weight="bold" style={{ marginBottom: 'var(--bui-space-1)' }}>
                      {t('fieldPropertiesForm.editPropertyTitle', {
                        key: editingNestedField,
                      })}
                    </Text>

                    <TextField
                      label={t('fieldPropertiesForm.propertyKey')}
                      value={editingNestedField}
                      size="small"
                      isDisabled
                      description={t('fieldPropertiesForm.propertyKeyHelp')}
                    />

                    <Box mt="1">
                      <TextField
                        label={t('fieldPropertiesForm.title')}
                        value={field.properties[editingNestedField].title}
                        onChange={value => handleUpdateNestedProperty(editingNestedField, { title: value })}
                        size="small"
                      />
                    </Box>

                    <Box mt="1">
                      <TextAreaField
                        label={t('common.description')}
                        value={field.properties[editingNestedField].description || ''}
                        onChange={value => handleUpdateNestedProperty(editingNestedField, { description: value })}
                        rows={2}
                      />
                    </Box>

                    <Box mt="1">
                      <Select
                        label={t('fieldPropertiesForm.type')}
                        value={field.properties[editingNestedField].type}
                        onChange={key => handleUpdateNestedProperty(editingNestedField, { type: key as string })}
                        options={nestedTypeOptions}
                      />
                    </Box>

                    {field.properties[editingNestedField].type === 'string' && (
                      <>
                        <Box mt="1">
                          <TextField
                            label={t('fieldPropertiesForm.defaultValue')}
                            value={field.properties[editingNestedField].default || ''}
                            onChange={value => handleUpdateNestedProperty(editingNestedField, { default: value })}
                            size="small"
                          />
                        </Box>
                        <Box mt="1">
                          <TextField
                            label={t('fieldPropertiesForm.enumValues')}
                            value={field.properties[editingNestedField].enum?.join(', ') || ''}
                            onChange={value => {
                              const values = value.split(',').map(v => v.trim()).filter(Boolean);
                              handleUpdateNestedProperty(editingNestedField, { enum: values.length > 0 ? values : undefined });
                            }}
                            size="small"
                            description={t('fieldPropertiesForm.enumValuesHelp')}
                          />
                        </Box>
                      </>
                    )}

                    <Box mt="2">
                      <Button
                        size="small"
                        variant="primary"
                        onPress={() => {
                          setEditingNestedField(null);
                          setNestedFieldDialog(false);
                        }}
                      >
                        {t('fieldPropertiesForm.done')}
                      </Button>
                    </Box>
                  </Box>
                )}
              </Box>
            </AccordionPanel>
          </Accordion>
        </Box>
      )}

      {/* Array Items Configuration */}
      {field.type === 'array' && (
        <Box mt="2">
          <Accordion defaultExpanded>
            <AccordionTrigger>
              <Text variant="title-x-small" weight="bold">{t('fieldPropertiesForm.arrayItems')}</Text>
            </AccordionTrigger>
            <AccordionPanel>
              <Box width="100%">
                <Text as="div" variant="body-small" color="secondary">
                  {t('fieldPropertiesForm.arrayItemsDescription')}
                </Text>

                <Box mt="1">
                  <Select
                    label={t('fieldPropertiesForm.itemType')}
                    value={field.items?.type || 'string'}
                    onChange={key => handleUpdateArrayItems({ type: key as string })}
                    options={itemTypeOptions}
                  />
                </Box>

                {field.items?.type === 'string' && (
                  <Box mt="1">
                    <TextField
                      label={t('fieldPropertiesForm.allowedValues')}
                      value={field.items.enum?.join(', ') || ''}
                      onChange={value => {
                        const values = value.split(',').map(v => v.trim()).filter(Boolean);
                        handleUpdateArrayItems({ enum: values.length > 0 ? values : undefined });
                      }}
                      size="small"
                      description={t('fieldPropertiesForm.allowedValuesHelp')}
                    />
                  </Box>
                )}

                <Box mt="1">
                  <NumberField
                    label={t('fieldPropertiesForm.minItems')}
                    value={field.minLength}
                    onChange={value => onUpdate({ minLength: Number.isNaN(value) ? undefined : value })}
                    size="small"
                  />
                </Box>

                <Box mt="1">
                  <NumberField
                    label={t('fieldPropertiesForm.maxItems')}
                    value={field.maxLength}
                    onChange={value => onUpdate({ maxLength: Number.isNaN(value) ? undefined : value })}
                    size="small"
                  />
                </Box>

                <Box mt="2">
                  <Checkbox
                    isSelected={(field.uiOptions as any)?.uniqueItems || false}
                    onChange={isSelected => handleUiOptionsChange('uniqueItems', isSelected)}
                  >
                    {t('fieldPropertiesForm.uniqueItems')}
                  </Checkbox>
                </Box>
              </Box>
            </AccordionPanel>
          </Accordion>
        </Box>
      )}
    </Box>
  );
}
