import type { Lang } from '../lang.ts'

import { account } from './account.ts'
import { admin } from './admin.ts'
import { apps } from './apps.ts'
import { forms } from './forms.ts'
import { home } from './home.ts'
import { household } from './household.ts'
import { ica } from './ica.ts'
import { join } from './join.ts'
import { legal } from './legal.ts'
import { lists } from './lists.ts'
import { mails } from './mails.ts'
import { merging } from './merging.ts'
import { navigation } from './navigation.ts'
import { pantry } from './pantry.ts'
import { recipes } from './recipes.ts'
import { sections } from './sections.ts'
import { signIn } from './sign-in.ts'
import { versions } from './versions.ts'

const texts = {
  sv: {
    ...account.sv,
    ...admin.sv,
    ...apps.sv,
    ...forms.sv,
    ...home.sv,
    ...household.sv,
    ...ica.sv,
    ...join.sv,
    ...legal.sv,
    ...lists.sv,
    ...mails.sv,
    ...merging.sv,
    ...navigation.sv,
    ...pantry.sv,
    ...recipes.sv,
    ...sections.sv,
    ...signIn.sv,
    ...versions.sv,
  },
  en: {
    ...account.en,
    ...admin.en,
    ...apps.en,
    ...forms.en,
    ...home.en,
    ...household.en,
    ...ica.en,
    ...join.en,
    ...legal.en,
    ...lists.en,
    ...mails.en,
    ...merging.en,
    ...navigation.en,
    ...pantry.en,
    ...recipes.en,
    ...sections.en,
    ...signIn.en,
    ...versions.en,
  },
}

export type TextKey = keyof (typeof texts)['en']

export type Say = (key: TextKey, values?: Record<string, string | number>) => string

export const sayIn =
  (lang: Lang): Say =>
  (key, values = {}) =>
    texts[lang][key].replaceAll(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole))
