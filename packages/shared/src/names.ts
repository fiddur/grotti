import type { Lang } from './lang.ts'

import { langs } from './lang.ts'

const MOST_KEPT = 20_000

const kept = new Map<string, string>()

const makeKey = (name: string): string =>
  name.normalize('NFC').trim().replaceAll(/\s+/g, ' ').toLocaleLowerCase('sv')

export const nameKey = (name: string): string => {
  const known = kept.get(name)
  if (known !== undefined) return known
  if (kept.size >= MOST_KEPT) kept.clear()
  const key = makeKey(name)
  kept.set(name, key)

  return key
}

export const isSameName = (one: string, other: string): boolean => nameKey(one) === nameKey(other)

interface NameInLang {
  lang: string
  name: string
}

export const namesBeside = ({
  other_names = [],
  lang_names = [],
}: {
  other_names?: readonly string[] | undefined
  lang_names?: readonly NameInLang[] | undefined
}): string[] => [
  ...new Map(
    [...other_names, ...lang_names.map(({ name }) => name)]
      .filter((name) => name !== '')
      .map((name) => [nameKey(name), name]),
  ).values(),
]

const langsOf = (names: readonly NameInLang[], name: string): string[] =>
  names.flatMap((one) => (isSameName(one.name, name) ? [one.lang] : []))

export interface WithNames {
  name: string
  other_names?: readonly string[] | undefined
  lang_names?: readonly NameInLang[] | undefined
  former_names?: readonly (Pick<NameInLang, 'name'> & { lang?: string | undefined })[] | undefined
}

const formerlyIn = ({ former_names = [] }: WithNames): NameInLang[] =>
  former_names.flatMap(({ lang, name }) => (lang === undefined ? [] : [{ lang, name }]))

const isNameOf = (thing: WithNames, name: string): boolean =>
  [thing.name, ...namesBeside(thing)].some((one) => isSameName(one, name))

export const isFormerName = (thing: WithNames, name: string): boolean =>
  !isNameOf(thing, name) && (thing.former_names ?? []).some((one) => isSameName(one.name, name))

const hasBeenMain = ({ former_names = [] }: WithNames, name: string): boolean =>
  former_names.some((one) => one.lang === undefined && isSameName(one.name, name))

export const wasMainName = (thing: WithNames, name: string): boolean =>
  isFormerName(thing, name) && langsOf(formerlyIn(thing), name).length === 0

const nameNow = (thing: WithNames, written: string): string => {
  if (isNameOf(thing, written)) return written
  if (wasMainName(thing, written)) return thing.name
  const [lang] = langsOf(formerlyIn(thing), written)

  return lang === undefined
    ? written
    : (thing.lang_names?.find((one) => one.lang === lang)?.name ?? thing.name)
}

export const nameIn = (lang: string, thing: WithNames, written: string): string => {
  const { name, lang_names = [] } = thing
  const now = nameNow(thing, written)
  const isMain = isSameName(now, name)
  const known = langsOf(lang_names, now)
  const own = known.length > 0 || isMain ? known : langsOf(formerlyIn(thing), now)
  const isAnotherName = own.length === 0 && !isMain && !hasBeenMain(thing, now)
  if (own.includes(lang) || isAnotherName) return now
  const wanted = lang_names.find((one) => one.lang === lang)?.name
  if (wanted !== undefined) return wanted

  return own.length > 0 && langsOf(lang_names, name).length === 0 ? name : now
}

export const nameHere = ({
  name,
  name_here = name,
}: {
  name: string
  name_here?: string | undefined
}): string => name_here

export const ICA_SPEAKS: Lang = 'sv'

export const isInWordsOfIca = (lang: string | null | undefined): boolean =>
  lang === ICA_SPEAKS || !langs.some((one) => one === lang)
