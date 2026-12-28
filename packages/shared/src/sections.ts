import type { Lang, ListLang } from './lang.ts'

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

export const sectionsIn = <Named extends { name: string }>(
  lang: Lang,
  sections: readonly Named[],
): Named[] => {
  const keys = sections.map(({ name }) => usual.get(nameKey(name)))

  return sections.map((section, at) => {
    const key = keys[at]
    if (key === undefined || keys.filter((one) => one === key).length > 1) return section
    const name = sayIn(lang)(key)

    return nameKey(name) === nameKey(section.name) ? section : { ...section, name }
  })
}

export const sectionsOn = <Named extends { name: string }>(
  { lang }: { lang?: ListLang | undefined },
  sections: readonly Named[],
  reader: Lang,
): Named[] => sectionsIn(langs.find((one) => one === lang) ?? reader, sections)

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
