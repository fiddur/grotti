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

export const nameIn = (
  lang: string,
  { name, lang_names = [] }: { name: string; lang_names?: readonly NameInLang[] | undefined },
  written: string,
): string => {
  const own = langsOf(lang_names, written)
  const isAnotherName = own.length === 0 && !isSameName(written, name)
  if (own.includes(lang) || isAnotherName) return written
  const wanted = lang_names.find((one) => one.lang === lang)?.name
  if (wanted !== undefined) return wanted

  return own.length > 0 && langsOf(lang_names, name).length === 0 ? name : written
}

export const nameHere = ({
  name,
  name_here = name,
}: {
  name: string
  name_here?: string | undefined
}): string => name_here
