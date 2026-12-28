// Made by pnpm generate from the files in languages. Change those instead.
import sv from '../../../../languages/sv.json' with { type: 'json' }
import en from '../../../../languages/en.json' with { type: 'json' }

export const langs = ['sv', 'en'] as const

export const languages = {
  'sv': sv,
  'en': en,
}
