import { readdirSync } from 'node:fs'
import { expect, it } from 'vitest'

const files = readdirSync(new URL('../../../packages/shared/src/texts/', import.meta.url))
const areas = files.filter((name) => name !== 'index.ts').map((name) => name.replace('.ts', ''))

const within = (value: unknown): [string, unknown][] =>
  typeof value === 'object' && value !== null ? Object.entries(value) : []

it('has every text in one file only, so that none hides another', async () => {
  const all = await Promise.all(
    areas.map(async (area): Promise<object> => import(`../../../packages/shared/src/texts/${area}.ts`)),
  )
  const keys = all
    .flatMap((area) => within(area))
    .flatMap(([, texts]) => within(texts).filter(([lang]) => lang === 'en'))
    .flatMap(([, texts]) => within(texts).map(([key]) => key))

  expect(keys.length).toBeGreaterThan(500)
  expect(keys.filter((key, at) => keys.indexOf(key) !== at)).toEqual([])
})
