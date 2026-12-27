import type { Lang } from '../lang.ts'

import { mails } from './mails.ts'
import { navigation } from './navigation.ts'
import { sections } from './sections.ts'
import { setup } from './setup.ts'
import { versions } from './versions.ts'

const texts = {
  sv: { ...mails.sv, ...navigation.sv, ...sections.sv, ...setup.sv, ...versions.sv },
  en: { ...mails.en, ...navigation.en, ...sections.en, ...setup.en, ...versions.en },
}

export type TextKey = keyof (typeof texts)['en']

export type Say = (key: TextKey, values?: Record<string, string | number>) => string

export const sayIn =
  (lang: Lang): Say =>
  (key, values = {}) =>
    texts[lang][key].replaceAll(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole))
