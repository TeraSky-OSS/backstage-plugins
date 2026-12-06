import { Flex, Link, Tooltip, TooltipTrigger } from '@backstage/ui';
import { useTranslationRef } from '@backstage/frontend-plugin-api';
import { educatesTranslationRef } from '../translation';
import { EDUCATES_LINKS } from './educatesLinks';

export const EducatesHeaderActions = () => {
  const { t } = useTranslationRef(educatesTranslationRef);
  return (
    <Flex gap="2" align="center">
      {EDUCATES_LINKS.map(({ href, labelKey, Icon }) => (
        <TooltipTrigger key={href}>
          <Link href={href} target="_blank" rel="noopener noreferrer" aria-label={t(labelKey)}>
            <Icon size={18} />
          </Link>
          <Tooltip>{t(labelKey)}</Tooltip>
        </TooltipTrigger>
      ))}
    </Flex>
  );
};
