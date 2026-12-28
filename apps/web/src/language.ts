import type { Lang, LangChoice, Me, NewLang } from '@grotti/shared'

import { langNames, langs, pickLang } from '@grotti/shared'

const KEPT = 'grotti_lang'

export const langOptions = langs
  .map((value) => ({ value, label: langNames[value] }))
  .toSorted((one, other) => one.label.localeCompare(other.label))

const isLang = (value: string | null): value is Lang => langs.some((lang) => lang === value)

export const langHere = (): Lang => pickLang(navigator.languages)

export const chosenHere = (): Lang | undefined => {
  const kept = sessionStorage.getItem(KEPT)

  return isLang(kept) ? kept : undefined
}

export const keepChosen = (lang: Lang): void => sessionStorage.setItem(KEPT, lang)

export const forgetChosen = (): void => sessionStorage.removeItem(KEPT)

export const newLang = (): NewLang => {
  const own_lang = chosenHere()

  return { lang: langHere(), ...(own_lang === undefined ? {} : { own_lang }) }
}

export const langFor = ({
  me,
  chosen,
  server = 'auto',
  device,
}: {
  me: Pick<Me, 'lang' | 'lang_from'> | null
  chosen: Lang | undefined
  server: LangChoice | undefined
  device: Lang
}): Lang => {
  if (me !== null && me.lang_from === 'person') return me.lang
  if (chosen !== undefined) return chosen
  if (me !== null) return me.lang_from === 'device' ? device : me.lang

  return server === 'auto' ? device : server
}
