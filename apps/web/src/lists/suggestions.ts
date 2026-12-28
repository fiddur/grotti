import type { Suggestion, WrittenItem } from '@grotti/shared'

import { nameKey } from '@grotti/shared'
import { useEffect, useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { boughtBefore } from '../copy/shown.ts'

export type Known = Pick<
  Suggestion,
  'name' | 'thing_id' | 'item_id' | 'bought_every_days' | 'level' | 'at_home'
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

  return [...server, ...here.filter(({ name }) => !names.has(nameKey(name)))]
}

export interface Matching {
  q: string
  same: Known | undefined
  others: Known[]
}

export const matchingAfter = (before: Matching | undefined, q: string, known: readonly Known[]): Matching => {
  const same = known.find(({ name }) => nameKey(name) === q)
  const now = new Map(known.filter((one) => one !== same).map((one) => [nameKey(one.name), one]))
  const there = before?.q === q ? before.others : []
  const names = new Set(there.map(({ name }) => nameKey(name)))
  const more = [...now].filter(([name]) => !names.has(name)).map(([, one]) => one)

  return {
    q,
    same,
    others: [...there.map((one) => now.get(nameKey(one.name)) ?? one), ...more].slice(0, MOST),
  }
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

export const useMatching = (here: Here, shown: ShownList, { name }: WrittenItem): Matching => {
  const before = useRef<Matching>()
  const q = nameKey(name)
  const asked = useAsked(here, shown, q === '' ? undefined : q, null)
  const suggestions = asked === undefined || asked.q === '' ? [] : asked.suggestions
  const known = together(
    knownHere(here, shown, name),
    asked?.q === q ? suggestions : suggestions.filter((one) => isNamed(one.name, q)),
  )
  before.current = matchingAfter(before.current, q, q === '' ? [] : known)

  return before.current
}

export interface Often {
  known: Suggestion
  is_on_list: boolean
}

export const oftenAfter = (
  before: readonly Suggestion[],
  suggestions: readonly Suggestion[],
  isOnList: (known: Suggestion) => boolean,
): Suggestion[] =>
  before.some((known) => !isOnList(known))
    ? [...before]
    : suggestions.filter((known) => known.item_id === null && !isOnList(known)).slice(0, MOST)

export const useOften = (here: Here, shown: ShownList): Often[] => {
  const before = useRef<Suggestion[]>([])
  const on_list = new Set(shown.items.map(({ name }) => nameKey(name)))
  const isOnList = ({ name }: Suggestion) => on_list.has(nameKey(name))
  const asked = useAsked(here, shown, '', shown.items.length)
  before.current = oftenAfter(before.current, asked?.suggestions ?? [], isOnList)

  return before.current.map((known) => ({ known, is_on_list: isOnList(known) }))
}
