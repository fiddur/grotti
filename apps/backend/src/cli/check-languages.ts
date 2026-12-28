import { checkLanguage, isTag, mixedUpUnits, withMissing } from '@grotti/shared/languages'
import { writeFileSync } from 'node:fs'

import { fileOf, langsThere, readLanguage } from './languages.ts'

const english = readLanguage('en')
const asked = process.argv.slice(2)

const tell = (lang: string, isAsked: boolean): boolean => {
  if (!isTag(lang)) {
    console.error(`${lang} is not a language tag, such as de or pt-BR`)

    return false
  }
  const own = readLanguage(lang)
  const { wrong: wrongTexts, missing } = checkLanguage(lang, own, english)
  const wrong = [...wrongTexts, ...mixedUpUnits(own, langsThere().map(readLanguage))]

  console.info(`${lang}: ${missing.length === 0 ? 'has every text' : `${missing.length} left to translate`}`)
  for (const key of isAsked ? missing : []) console.info(`  ${key}`)
  for (const what of wrong) console.error(`  Wrong: ${what}`)

  return wrong.length === 0
}

for (const lang of asked.filter(isTag)) {
  writeFileSync(fileOf(lang), `${JSON.stringify(withMissing(readLanguage(lang), english), null, 2)}\n`)
}

const all = asked.length === 0 ? langsThere() : asked
if (!all.map((lang) => tell(lang, asked.length > 0)).every(Boolean)) process.exitCode = 1
