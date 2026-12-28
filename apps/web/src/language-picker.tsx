import type { Outer } from './here.ts'

import { langOptions } from './language.ts'

export const LanguagePicker = ({ outer: { lang, say, chooseLang } }: { outer: Outer }) =>
  chooseLang === undefined ? null : (
    <select
      class="language"
      aria-label={say('language')}
      value={lang}
      onChange={(event) => {
        const chosen = langOptions.find(({ value }) => value === event.currentTarget.value)
        if (chosen !== undefined) chooseLang(chosen.value)
      }}
    >
      {langOptions.map(({ value, label }) => (
        <option key={value} value={value} lang={value}>
          {label}
        </option>
      ))}
    </select>
  )
