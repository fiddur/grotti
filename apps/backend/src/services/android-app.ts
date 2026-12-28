import type { AndroidApp } from '@grotti/shared'

import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

import type { Deps } from '../deps.ts'

import { settingsOf } from './settings.ts'
import { withAddress } from './signing-block.ts'

interface AppFile {
  about: AndroidApp
  content: Buffer
}

export type CarriedApp = (address: string | null) => AppFile

const read = (file: string, address: string | null): AppFile => {
  const built = readFileSync(file)
  const content = address === null ? built : withAddress(built, address)

  return {
    about: { size: content.length, sha256: createHash('sha256').update(content).digest('hex') },
    content,
  }
}

export const carryApp = (file: string): CarriedApp | null => {
  if (!existsSync(file)) return null
  let last: { address: string | null; app: AppFile } | undefined

  return (address) => {
    if (last?.address !== address) last = { address, app: read(file, address) }

    return last.app
  }
}

export const androidAppOf = ({ db, android_app }: Pick<Deps, 'db' | 'android_app'>): AppFile | null =>
  android_app === null ? null : android_app(settingsOf(db).address)
