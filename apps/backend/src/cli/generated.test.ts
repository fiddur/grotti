import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

import { oldestApp } from '../version.ts'
import { generated } from './generated.ts'

it('is up to date. If not, run pnpm generate', () => {
  for (const { file, content } of generated()) {
    expect([path.basename(file), readFileSync(file, 'utf8') === content]).toEqual([path.basename(file), true])
  }
})

it('is compared with the oldest app that the server syncs with', () => {
  const oldest = readFileSync(path.join(import.meta.dirname, '../../../../openapi-oldest.json'), 'utf8')

  expect(JSON.parse(oldest).info.version).toBe(oldestApp)
})
