import path from 'node:path'

import { packageVersion } from './version.ts'

export interface Config {
  port: number
  data_dir: string
  web_dist: string
  apk_file: string
  apk_id: string
  version: string
  build: string
  source_url: string
}

type Env = Record<string, string | undefined>

const root = path.join(import.meta.dirname, '..', '..', '..')

const withoutEmpty = (env: Env): Env =>
  Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''))

export const readConfig = (given: Env): Config => {
  const env = withoutEmpty(given)
  const port = Number(env.PORT ?? 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`PORT must be a port number, got "${env.PORT}"`)
  }

  return {
    port,
    data_dir: path.resolve(env.DATA_DIR ?? './data'),
    web_dist: path.resolve(env.WEB_DIST ?? path.join(root, 'apps', 'web', 'dist')),
    apk_file: path.resolve(env.APK_FILE ?? path.join(root, 'apk', 'grotti.apk')),
    apk_id: env.APK_ID ?? 'io.github.fiddur.grotti',
    version: env.GROTTI_VERSION ?? packageVersion,
    build: env.BUILD_SHA ?? 'dev',
    source_url: env.SOURCE_URL ?? 'https://github.com/fiddur/grotti',
  }
}
