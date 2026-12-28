import type { Item, Lang, LangName, ListSummary, Thing } from '@grotti/shared'

import { hasId, isSameName, langs, namesBeside } from '@grotti/shared'

const ICA_SPEAKS: Lang = 'sv'

export const langName = (lang: Lang, spoken: Lang): string =>
  new Intl.DisplayNames([spoken], { type: 'language' }).of(lang) ?? lang

export const langOptions = (all: readonly Lang[], spoken: Lang): { value: Lang; label: string }[] =>
  all.map((value) => {
    const name = langName(value, spoken)

    return { value, label: `${name.slice(0, 1).toLocaleUpperCase(spoken)}${name.slice(1)}` }
  })

type AboutNames = Pick<ListSummary, 'household_id' | 'lang' | 'ica_name'>

const isUsedOn = (list: AboutNames, lang: Lang): boolean =>
  list.lang === lang || (lang === ICA_SPEAKS && list.ica_name !== null)

export const namesToAskFor = (
  { household_id, lang_names = [] }: Pick<Thing, 'household_id' | 'lang_names'>,
  lists: readonly AboutNames[],
): LangName[] =>
  langs.flatMap((lang) => {
    const known = lang_names.find((one) => one.lang === lang)
    const isUsed = lists.some((list) => list.household_id === household_id && isUsedOn(list, lang))
    if (known !== undefined) return [known]

    return isUsed ? [{ lang, name: '' }] : []
  })

export const namesChanged = (before: readonly LangName[], now: readonly LangName[]): LangName[] =>
  now
    .map(({ lang, name }) => ({ lang, name: name.trim() }))
    .filter(({ lang, name }) => name !== (before.find((one) => one.lang === lang)?.name ?? ''))

const isCalled = (thing: Thing, name: string): boolean =>
  [thing.name, ...namesBeside(thing)].some((one) => isSameName(one, name))

interface Naming {
  thing: Thing
  lang: Lang
  is_first: boolean
}

export const canBeNamed = (
  things: readonly Thing[],
  list: Pick<ListSummary, 'lang'>,
  { thing_id }: Pick<Item, 'thing_id'>,
  name: string,
): Naming | undefined => {
  const lang = langs.find((one) => one === list.lang)
  const thing = thing_id === null ? undefined : things.find((one) => hasId(one, thing_id))
  if (lang === undefined || thing === undefined || name.trim() === '' || isCalled(thing, name)) {
    return undefined
  }

  return { thing, lang, is_first: !(thing.lang_names ?? []).some((one) => one.lang === lang) }
}
