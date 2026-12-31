import type { Lang, ListLang } from './lang.ts'
import type { TextKey } from './texts/index.ts'

import { langs } from './lang.ts'
import { nameKey } from './names.ts'
import { ownText, sayIn } from './texts/index.ts'

interface Named {
  name: string
}

export const langOnList = ({ lang }: { lang?: ListLang | undefined }, reader: Lang): Lang =>
  langs.find((one) => one === lang) ?? reader

export const usualNames = (texts: readonly TextKey[]) => {
  const usual: ReadonlyMap<string, TextKey> = new Map(
    langs.flatMap((lang) =>
      texts.flatMap((key): [string, TextKey][] => {
        const name = ownText(lang, key)

        return name === undefined ? [] : [[nameKey(name), key]]
      }),
    ),
  )

  return {
    shownIn: <One extends Named>(lang: Lang, all: readonly One[]): One[] => {
      const keys = all.map(({ name }) => usual.get(nameKey(name)))

      return all.map((one, at) => {
        const key = keys[at]
        if (key === undefined || keys.filter((other) => other === key).length > 1) return one
        const name = sayIn(lang)(key)

        return nameKey(name) === nameKey(one.name) ? one : { ...one, name }
      })
    },
    named: <One extends Named>(all: readonly One[], name: string): One | undefined => {
      const key = usual.get(nameKey(name))

      return (
        all.find((one) => nameKey(one.name) === nameKey(name)) ??
        (key === undefined ? undefined : all.find((one) => usual.get(nameKey(one.name)) === key))
      )
    },
  }
}
