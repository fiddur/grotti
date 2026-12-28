import type { Areas } from './areas.ts'
import type { Names } from './message.ts'

import { categoriesIn, namesIn, readMessage, shownBy } from './message.ts'

const without = (all: readonly string[], those: readonly string[]): string[] =>
  all.filter((one) => !those.includes(one))

const isWritten = (text: string | undefined): text is string => text !== undefined && text !== ''

const leftOut = (text: string, { shown, counted }: Names): string[] => {
  const forms = categoriesIn(text)
  if (forms.length === 0) return without(shown, shownBy(text, 'other')).map((name) => `leaves out {${name}}`)

  return forms.flatMap((form) =>
    without(shown, [...shownBy(text, form), ...(form === 'other' ? [] : counted)]).map(
      (name) => `leaves out {${name}} in the form ${form}`,
    ),
  )
}

const wrongIn = (text: string, english: string, categories: readonly string[]): string[] => {
  if (readMessage(text) === undefined) return ['has a { or } that does not belong, or a plural without other']
  const [own, theirs] = [namesIn(text), namesIn(english)]

  return [
    ...(text.trim() === text ? [] : ['starts or ends with a space']),
    ...(text.includes("'") ? ['has a straight apostrophe, which other tools read as a sign. Write ’'] : []),
    ...without(own.shown, theirs.shown).map((name) => `has {${name}}, which is not given to it`),
    ...leftOut(text, theirs),
    ...without(own.counted, theirs.counted).map((name) => `has a plural for {${name}}, but English has none`),
    ...(own.counted.length > 1 ? ['has more than one plural'] : []),
    ...without(categoriesIn(text), categories).map(
      (form) => `has the form ${form}, which the language lacks`,
    ),
  ]
}

export interface Checked {
  wrong: string[]
  missing: string[]
}

export const isTag = (lang: string): boolean => {
  try {
    return Intl.getCanonicalLocales(lang)[0] === lang
  } catch {
    return false
  }
}

const checkText = (
  key: string,
  text: string | undefined,
  english: string,
  forms: readonly string[],
): Checked => {
  if (!isWritten(text)) return { wrong: [], missing: [key] }
  const wrong = wrongIn(text, english, forms).map((what) => `${key} ${what}`)
  const written = categoriesIn(text)
  const missing = written.length === 0 ? [] : without(forms, written).map((form) => `${key} (${form})`)

  return { wrong, missing }
}

export const checkLanguage = (lang: string, areas: Areas, english: Areas): Checked => {
  if (!isTag(lang)) return { wrong: [`${lang} is not a language tag, such as de or pt-BR`], missing: [] }
  const forms = new Intl.PluralRules(lang).resolvedOptions().pluralCategories
  const checked = Object.entries(english).flatMap(([area, texts]) =>
    Object.entries(texts).map(([key, text]) => checkText(key, areas[area]?.[key], text, forms)),
  )
  const strange = Object.entries(areas).flatMap(([area, texts]) =>
    without(Object.keys(texts), Object.keys(english[area] ?? {})).map(
      (key) => `${area}.${key} is not in en.json`,
    ),
  )

  return {
    wrong: [
      ...(isWritten(areas['language']?.['language_name']) ? [] : ['language_name has to be there']),
      ...strange,
      ...checked.flatMap(({ wrong }) => wrong),
    ],
    missing: checked.flatMap(({ missing }) => missing),
  }
}

export const withMissing = (areas: Areas, english: Areas): Areas =>
  Object.fromEntries(
    Object.entries(english).map(([area, texts]) => [
      area,
      Object.fromEntries(Object.keys(texts).map((key) => [key, areas[area]?.[key] ?? ''])),
    ]),
  )
