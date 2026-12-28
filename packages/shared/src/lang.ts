export const langs = ['sv', 'en'] as const

export type Lang = (typeof langs)[number]

export const listLangs = ['as_written', ...langs] as const

export type ListLang = (typeof listLangs)[number]

export const pickLang = (wanted: readonly string[]): Lang =>
  wanted
    .map((tag) => tag.toLowerCase().split('-')[0])
    .flatMap((base) => langs.filter((lang) => lang === base))[0] ?? 'en'
