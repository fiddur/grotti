import type { Lang } from '../lang.ts'

import { navigation } from './navigation.ts'
import { setup } from './setup.ts'
import { versions } from './versions.ts'

const texts = {
  sv: { ...navigation.sv, ...setup.sv, ...versions.sv },
  en: { ...navigation.en, ...setup.en, ...versions.en },
}

export type TextKey = keyof (typeof texts)['en']

export type Say = (key: TextKey) => string

export const sayIn =
  (lang: Lang): Say =>
  (key) =>
    texts[lang][key]
