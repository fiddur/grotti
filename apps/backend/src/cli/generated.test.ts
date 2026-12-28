import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { z } from 'zod'

import { oldestApp } from '../version.ts'
import { generated } from './generated.ts'

const DocumentSchema = z.object({
  components: z.object({
    schemas: z.record(z.string(), z.object({ required: z.array(z.string()).default([]) })),
  }),
})

it('is up to date. If not, run pnpm generate', () => {
  for (const { file, content } of generated()) {
    expect([path.basename(file), readFileSync(file, 'utf8') === content]).toEqual([path.basename(file), true])
  }
})

it('has no new field that an answer must have, so that a new app can read an older server', () => {
  const requiredIn = (file: string): Map<string, string[]> => {
    const text = readFileSync(path.join(import.meta.dirname, '../../../../', file), 'utf8')
    const { components } = DocumentSchema.parse(JSON.parse(text))

    return new Map(Object.entries(components.schemas).map(([name, { required }]) => [name, required]))
  }
  const now = requiredIn('openapi.json')
  const added = [...requiredIn('openapi-oldest.json')].flatMap(([name, before]) =>
    (now.get(name) ?? []).filter((field) => !before.includes(field)).map((field) => `${name}.${field}`),
  )

  expect(added).toEqual([])
})

it('is compared with the oldest app that the server syncs with', () => {
  const oldest = readFileSync(path.join(import.meta.dirname, '../../../../openapi-oldest.json'), 'utf8')

  expect(JSON.parse(oldest).info.version).toBe(oldestApp)
})
