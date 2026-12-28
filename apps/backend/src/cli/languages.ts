import type { Areas } from '@grotti/shared/languages'

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'

export const root = path.join(import.meta.dirname, '..', '..', '..', '..')

const folder = path.join(root, 'languages')

export const fileOf = (lang: string): string => path.join(folder, `${lang}.json`)

const AreasSchema = z.record(z.string(), z.record(z.string(), z.string()))
const ApiSchema = z.object({
  components: z.object({ schemas: z.object({ Lang: z.object({ enum: z.array(z.string()) }) }) }),
})

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))

export const readLanguage = (lang: string): Areas =>
  existsSync(fileOf(lang)) ? AreasSchema.parse(readJson(fileOf(lang))) : {}

export const langsThere = (): string[] => {
  const there = readdirSync(folder)
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -'.json'.length))
  const before = ApiSchema.parse(readJson(path.join(root, 'openapi.json'))).components.schemas.Lang.enum

  return [
    ...before.filter((lang) => there.includes(lang)),
    ...there.filter((lang) => !before.includes(lang)).toSorted(),
  ]
}

const nameOf = (lang: string): string => lang.replaceAll('-', '_')

export const languagesFile = (langs: readonly string[]): { file: string; content: string } => ({
  file: path.join(root, 'packages', 'shared', 'src', 'generated', 'languages.ts'),
  content: [
    '// Made by pnpm generate from the files in languages. Change those instead.',
    ...langs.map(
      (lang) => `import ${nameOf(lang)} from '../../../../languages/${lang}.json' with { type: 'json' }`,
    ),
    '',
    `export const langs = [${langs.map((lang) => `'${lang}'`).join(', ')}] as const`,
    '',
    'export const languages = {',
    ...langs.map((lang) => `  '${lang}': ${nameOf(lang)},`),
    '}',
    '',
  ].join('\n'),
})
