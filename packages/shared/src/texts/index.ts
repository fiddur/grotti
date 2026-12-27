import type { Lang } from '../lang.ts'

import { apps } from './apps.ts'
import { navigation } from './navigation.ts'
import { setup } from './setup.ts'
import { versions } from './versions.ts'

const texts = {
  sv: { ...apps.sv, ...navigation.sv, ...setup.sv, ...versions.sv },
  en: { ...apps.en, ...navigation.en, ...setup.en, ...versions.en },
}

export type TextKey = keyof (typeof texts)['en']

export type Say = (key: TextKey, values?: Record<string, string | number>) => string

export const sayIn =
  (lang: Lang): Say =>
  (key, values = {}) =>
    texts[lang][key].replaceAll(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole))
