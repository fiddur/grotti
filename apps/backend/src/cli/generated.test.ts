import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

import { generated } from './generated.ts'

it('is up to date. If not, run pnpm generate', () => {
  for (const { file, content } of generated()) {
    expect([path.basename(file), readFileSync(file, 'utf8') === content]).toEqual([path.basename(file), true])
  }
})
