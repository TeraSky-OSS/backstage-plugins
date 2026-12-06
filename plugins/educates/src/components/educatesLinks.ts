import { RiHomeLine, RiBookLine, RiCompassLine, RiGithubLine } from '@remixicon/react';

/** Links to the Educates project, shown in the page footer and header actions. */
export const EDUCATES_LINKS = [
  {
    href: 'https://educates.dev',
    labelKey: 'links.homepage',
    Icon: RiHomeLine,
  },
  {
    href: 'https://docs.educates.dev/en/stable',
    labelKey: 'links.documentation',
    Icon: RiBookLine,
  },
  {
    href: 'https://hub.educates.dev/?type=Workshop',
    labelKey: 'links.hub',
    Icon: RiCompassLine,
  },
  {
    href: 'https://github.com/educates/educates-training-platform',
    labelKey: 'links.githubRepository',
    Icon: RiGithubLine,
  },
] as const;
