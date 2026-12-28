import type { Areas } from '@grotti/shared/languages'

import { namesIn } from '@grotti/shared/languages'
import { globSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'

import { readLanguage, root } from './languages.ts'

export type Arguments = Readonly<Record<string, readonly string[]>>

const USED = /\bR\.(?:string|plurals)\.(\w+)|@string\/(\w+)/g

export const usedInAndroid = (folder: string): ReadonlySet<string> =>
  new Set(
    globSync('**/*.{kt,xml}', { cwd: folder }).flatMap((file) =>
      [...readFileSync(path.join(folder, file), 'utf8').matchAll(USED)].flatMap(([, kotlin, xml]) =>
        [kotlin, xml].filter((key) => key !== undefined),
      ),
    ),
  )

const isSame = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((name) => other.includes(name))

export const argumentsFor = (english: Areas, used: ReadonlySet<string>, before: Arguments): Arguments =>
  Object.fromEntries(
    Object.values(english)
      .flatMap((texts) => Object.entries(texts))
      .filter(([key]) => used.has(key))
      .toSorted(([one], [other]) => (one < other ? -1 : 1))
      .flatMap(([key, text]) => {
        const { shown } = namesIn(text)
        const known = before[key]
        if (known !== undefined && !isSame(known, shown)) {
          throw new Error(
            `${key} is given ${shown.join(', ') || 'nothing'} now, but arguments.json has ${known.join(', ')}. Write them there in the order that the Android app gives them, or take ${key} out if it gives one or none.`,
          )
        }

        return shown.length < 2 ? [] : [[key, known ?? shown]]
      }),
  )

const android = path.join(root, 'apps', 'android')
const ArgumentsSchema = z.record(z.string(), z.array(z.string()))

export const androidArguments = (): { file: string; content: string } => {
  const file = path.join(android, 'arguments.json')
  const before = ArgumentsSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
  const used = usedInAndroid(path.join(android, 'app', 'src', 'main'))

  return { file, content: `${JSON.stringify(argumentsFor(readLanguage('en'), used, before), null, 2)}\n` }
}
