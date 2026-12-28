import type { Item, Suggestion, WrittenItem } from '@grotti/shared'

import { isSameName, nameKey } from '@grotti/shared'
import { useEffect, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { boughtBefore } from '../copy/shown.ts'

export type Known = Pick<
  Suggestion,
  'name' | 'thing_id' | 'thing_name' | 'item_id' | 'bought_every_days' | 'level' | 'at_home'
>

const MOST = 6
const PAUSE = 150

const justNamed = (name: string, item_id: string | null): Known => ({
  name,
  thing_id: null,
  item_id,
  bought_every_days: null,
  level: null,
  at_home: [],
})

const NOT_IN_WORDS = /[^\p{L}\p{N}]+/u

export const isNamed = (name: string, wanted: string): boolean => {
  const looked_for = nameKey(wanted).split(NOT_IN_WORDS).join(' ')

  return nameKey(name)
    .split(NOT_IN_WORDS)
    .some((_, at, words) => words.slice(at).join(' ').startsWith(looked_for))
}

export const knownHere = ({ copy }: Pick<Here, 'copy'>, shown: ShownList, name: string): Known[] => {
  const wanted = nameKey(name)
  if (wanted === '') return []
  const on_list = shown.items.map((item) => justNamed(item.name, item.id))
  const before = boughtBefore(copy, shown.list.id)
    .filter((one) => !on_list.some((other) => nameKey(other.name) === nameKey(one)))
    .map((one) => justNamed(one, null))

  return [...on_list, ...before].filter((one) => isNamed(one.name, wanted)).slice(0, MOST)
}

export const together = (here: readonly Known[], server: readonly Known[]): Known[] => {
  const names = new Set(server.map(({ name }) => nameKey(name)))

  return [...server, ...here.filter(({ name }) => !names.has(nameKey(name)))].slice(0, MOST)
}

interface Suggested {
  q: string
  suggestions: Suggestion[]
}

const useAsked = (
  { contact }: Here,
  { list }: ShownList,
  q: string | undefined,
  again: unknown,
): Suggested | undefined => {
  const [answer, setAnswer] = useState<Suggested>()

  useEffect(() => {
    if (q === undefined || contact !== 'good') return undefined
    const stop = new AbortController()
    const timer = setTimeout(
      () => {
        call('suggest_things', { list_id: list.id, ...(q === '' ? {} : { q }) }).then(
          ({ suggestions }) => {
            if (!stop.signal.aborted) setAnswer({ q, suggestions })
          },
          () => {},
        )
      },
      q === '' ? 0 : PAUSE,
    )

    return () => {
      clearTimeout(timer)
      stop.abort()
    }
  }, [list.id, q, contact, again])

  return q === undefined ? undefined : answer
}

export const itemOf = (items: readonly Item[], { name, thing_id }: Known): Item | undefined =>
  items.find((item) => thing_id !== null && item.thing_id === thing_id) ??
  items.find((item) => (thing_id === null || item.thing_id === null) && nameKey(item.name) === nameKey(name))

export const toldApart = (all: readonly Known[], { name, thing_name }: Known): string[] =>
  thing_name !== undefined && all.filter((one) => isSameName(one.name, name)).length > 1 ? [thing_name] : []

export const useMatching = (here: Here, shown: ShownList, { name }: WrittenItem): Known[] => {
  const q = nameKey(name)
  const asked = useAsked(here, shown, q === '' ? undefined : q, null)
  const suggestions = asked === undefined || asked.q === '' ? [] : asked.suggestions
  if (q === '') return []

  return together(
    knownHere(here, shown, name),
    asked?.q === q ? suggestions : suggestions.filter((one) => isNamed(one.name, q)),
  )
}

export const useOften = (here: Here, shown: ShownList): Suggestion[] => {
  const asked = useAsked(here, shown, '', shown.items.length)

  return (asked?.suggestions ?? [])
    .filter((known) => known.item_id === null && itemOf(shown.items, known) === undefined)
    .slice(0, MOST)
}
