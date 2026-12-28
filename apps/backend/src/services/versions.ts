import type { AndroidApp, Changelog, VersionInfo } from '@grotti/shared'

import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

import type { Deps } from '../deps.ts'

import { releases } from '../changelog.ts'
import { oldestApp } from '../version.ts'

export const readAndroidApp = (file: string): AndroidApp | null => {
  if (!existsSync(file)) return null

  const content = readFileSync(file)

  return { size: content.length, sha256: createHash('sha256').update(content).digest('hex') }
}

export const getVersion = ({ config, android_app }: Deps): VersionInfo => ({
  version: config.version,
  build: config.build,
  oldest_app: oldestApp,
  android_app,
  source_url: config.source_url,
})

export const getChangelog = (): Changelog => ({ releases })
