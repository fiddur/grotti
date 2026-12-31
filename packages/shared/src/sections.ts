import type { Lang, ListLang } from './lang.ts'

import { langOnList, usualNames } from './usual.ts'

export const usualSections = [
  'section_fruit',
  'section_bread',
  'section_dairy',
  'section_meat',
  'section_dry',
  'section_frozen',
  'section_drinks',
  'section_cleaning',
] as const

export const { shownIn: sectionsIn, named: sectionWith } = usualNames(usualSections)

export const sectionsOn = <Named extends { name: string }>(
  list: { lang?: ListLang | undefined },
  sections: readonly Named[],
  reader: Lang,
): Named[] => sectionsIn(langOnList(list, reader), sections)
