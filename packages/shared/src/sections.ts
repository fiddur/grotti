import type { Lang } from './lang.ts'

import { langs } from './lang.ts'
import { nameKey } from './names.ts'
import { ownText, sayIn } from './texts/index.ts'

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

type UsualSection = (typeof usualSections)[number]

const usual: ReadonlyMap<string, UsualSection> = new Map(
  langs.flatMap((lang) =>
    usualSections.flatMap((key): [string, UsualSection][] => {
      const name = ownText(lang, key)

      return name === undefined ? [] : [[nameKey(name), key]]
    }),
  ),
)

export const sectionIn = (lang: Lang, name: string): string => {
  const key = usual.get(nameKey(name))

  return key === undefined ? name : sayIn(lang)(key)
}

export const sectionWith = <Named extends { name: string }>(
  sections: readonly Named[],
  name: string,
): Named | undefined => {
  const key = usual.get(nameKey(name))

  return (
    sections.find((one) => nameKey(one.name) === nameKey(name)) ??
    (key === undefined ? undefined : sections.find((one) => usual.get(nameKey(one.name)) === key))
  )
}
