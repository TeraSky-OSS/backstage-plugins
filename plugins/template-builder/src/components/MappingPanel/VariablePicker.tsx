import { Combobox } from '@backstage/ui';
import type { Key } from 'react';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { templateBuilderTranslationRef } from '../../translation';

export interface Variable {
  label: string;
  value: string;
  group: string;
}

export interface VariablePickerProps {
  variables: Variable[];
  value?: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
}

export function VariablePicker(props: VariablePickerProps) {
  const {
    variables,
    value,
    onChange,
    label,
    placeholder,
  } = props;
  const { t } = useTranslationRef(templateBuilderTranslationRef);

  const groups = new Map<string, Variable[]>();
  for (const variable of variables) {
    const group = groups.get(variable.group) ?? [];
    group.push(variable);
    groups.set(variable.group, group);
  }
  const options = Array.from(groups.entries()).map(([title, groupVariables]) => ({
    title,
    options: groupVariables.map(v => ({ id: v.value, label: v.label })),
  }));

  return (
    <Combobox
      options={options}
      label={label ?? t('variablePicker.label')}
      placeholder={placeholder ?? t('variablePicker.placeholder')}
      value={value ?? null}
      onChange={(key: Key | null) => {
        if (key !== null) {
          onChange(String(key));
        }
      }}
    />
  );
}
