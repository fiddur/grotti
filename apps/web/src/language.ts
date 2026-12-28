import type { Lang, LangFrom, NewLang } from '@grotti/shared'

import { langs, nameOfLang, pickLang } from '@grotti/shared'

const KEPT = 'grotti_lang'

export const langOptions = langs
  .map((value) => ({ value, label: nameOfLang(value) }))
  .toSorted((one, other) => one.label.localeCompare(other.label))

export const knownLang = (tag: string | null | undefined): Lang | undefined =>
  langs.find((lang) => lang === tag)

export const langHere = (): Lang => pickLang(navigator.languages)

export const chosenHere = (): Lang | undefined => knownLang(sessionStorage.getItem(KEPT))

export const keepChosen = (lang: Lang): void => sessionStorage.setItem(KEPT, lang)

export const forgetChosen = (): void => sessionStorage.removeItem(KEPT)

export const newLang = (): NewLang => {
  const own_lang = chosenHere()

  return { lang: langHere(), ...(own_lang === undefined ? {} : { own_lang }) }
}

export const langFor = ({
  me,
  chosen,
  server,
  device,
}: {
  me: { lang: string; lang_from?: LangFrom | undefined } | null
  chosen: Lang | undefined
  server: string | undefined
  device: Lang
}): Lang => {
  const theirs = me === null || me.lang_from === 'device' ? undefined : knownLang(me.lang)
  if (me?.lang_from === 'person') return theirs ?? device

  return chosen ?? (me === null ? knownLang(server) : theirs) ?? device
}
