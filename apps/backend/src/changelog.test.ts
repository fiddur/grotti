import { ReleaseSchema } from '@grotti/shared/schemas'
import { expect, it } from 'vitest'

import { releases } from './changelog.ts'
import { oldestApp, packageVersion } from './version.ts'

const compare = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true })

it('starts with the version in package.json', () => {
  expect(releases[0]?.version).toBe(packageVersion)
})

it('has the newest release first and each version once', () => {
  const versions = releases.map((release) => release.version)

  expect([...new Set(versions)].toSorted(compare).toReversed()).toEqual(versions)
})

it('has a date and notes in both languages for each release', () => {
  for (const release of releases) expect(ReleaseSchema.safeParse(release).success).toBe(true)
})

it('asks for a newer app only with a new minor version, since the last number of a build of develop counts builds', () => {
  expect(oldestApp).toMatch(/\.0$/)
})

it('does not ask for a newer app than the one it comes with', () => {
  expect(compare(oldestApp, packageVersion)).toBeLessThanOrEqual(0)
})
