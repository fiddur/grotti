import type { Changelog, VersionInfo } from '@grotti/shared'

import type { Deps } from '../deps.ts'

import { releases } from '../changelog.ts'
import { oldestApp } from '../version.ts'
import { androidAppOf } from './android-app.ts'

export const getVersion = (deps: Deps): VersionInfo => ({
  version: deps.config.version,
  build: deps.config.build,
  oldest_app: oldestApp,
  android_app: androidAppOf(deps)?.about ?? null,
  source_url: deps.config.source_url,
})

export const getChangelog = (): Changelog => ({ releases })
