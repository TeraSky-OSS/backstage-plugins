import {
  Badge,
  Box,
  Button,
  ButtonIcon,
  Flex,
  TextField,
  Tooltip,
  TooltipTrigger,
} from '@backstage/ui';
import {
  RiCheckboxCircleLine,
  RiDownloadLine,
  RiQuestionLine,
  RiArrowGoBackLine,
  RiArrowGoForwardLine,
} from '@remixicon/react';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { templateBuilderTranslationRef } from '../../translation';

export interface ToolbarProps {
  templateName: string;
  hasUnsavedChanges: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onNameChange: (name: string) => void;
  onDownload: () => void;
  onValidate: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onHelp: () => void;
}

export function Toolbar(props: ToolbarProps) {
  const {
    templateName,
    hasUnsavedChanges,
    canUndo,
    canRedo,
    onNameChange,
    onDownload,
    onValidate,
    onUndo,
    onRedo,
    onHelp,
  } = props;
  const { t } = useTranslationRef(templateBuilderTranslationRef);

  return (
    <Flex
      align="center"
      gap="4"
      style={{
        backgroundColor: 'var(--bui-bg-neutral-1)',
        borderBottom: '1px solid var(--bui-border-1)',
        padding: 'var(--bui-space-2) var(--bui-space-4)',
      }}
    >
      <Box style={{ minWidth: 250 }}>
        <TextField
          label={t('toolbar.templateName')}
          value={templateName}
          onChange={onNameChange}
          size="small"
        />
      </Box>

      {hasUnsavedChanges && (
        <Badge style={{ color: 'var(--bui-fg-warning)' }}>{t('toolbar.unsavedChanges')}</Badge>
      )}

      <div style={{ flexGrow: 1 }} />

      <TooltipTrigger>
        <ButtonIcon
          aria-label={t('toolbar.undo')}
          icon={<RiArrowGoBackLine />}
          size="small"
          onPress={onUndo}
          isDisabled={!canUndo}
        />
        <Tooltip>{t('toolbar.undo')}</Tooltip>
      </TooltipTrigger>

      <TooltipTrigger>
        <ButtonIcon
          aria-label={t('toolbar.redo')}
          icon={<RiArrowGoForwardLine />}
          size="small"
          onPress={onRedo}
          isDisabled={!canRedo}
        />
        <Tooltip>{t('toolbar.redo')}</Tooltip>
      </TooltipTrigger>

      <Button
        variant="secondary"
        iconStart={<RiCheckboxCircleLine />}
        onPress={onValidate}
        size="small"
      >
        {t('toolbar.validate')}
      </Button>

      <Button
        variant="primary"
        iconStart={<RiDownloadLine />}
        onPress={onDownload}
        size="small"
      >
        {t('toolbar.downloadYaml')}
      </Button>

      <TooltipTrigger>
        <ButtonIcon
          aria-label={t('toolbar.help')}
          icon={<RiQuestionLine />}
          size="small"
          onPress={onHelp}
        />
        <Tooltip>{t('toolbar.help')}</Tooltip>
      </TooltipTrigger>
    </Flex>
  );
}
