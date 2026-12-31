import type {
  Change,
  HouseholdSummary,
  InputOf,
  Kept,
  Me,
  OperationName,
  OutputOf,
  RefusalCode,
  SignInState,
  Written,
} from '@grotti/shared'

import { doerOf, isSamePerson, nameHere } from '@grotti/shared'

import type { Copy, Known, ReadHousehold } from './copy.ts'
import type { Store } from './store.ts'
import type { Sendable, Waiting } from './waiting.ts'

import { codeOf } from '../api.ts'
import {
  cleared,
  unsentIn,
  withChange,
  withEverything,
  withHousehold,
  withKnown,
  withList,
  withoutWaiting,
  withRefused,
} from './copy.ts'
import { authorOf } from './shown.ts'
import { changesSomething } from './waiting.ts'

export type Contact = 'good' | 'no_connection' | 'trouble' | 'signed_out'

export interface KeptAnyway {
  path: string
  name: string
  who: string | null
  is_used_up: boolean
}

export interface Sent {
  count: number
  kept: KeptAnyway[]
  lists_gone: string[]
}

export interface Outcome {
  contact: Contact
  sent: Sent
}

export interface Server {
  call: <Name extends OperationName>(name: Name, input: InputOf<Name>) => Promise<OutputOf<Name>>
  send: (waiting: Waiting) => Promise<Written>
  signInState: () => Promise<SignInState>
}

const ends: readonly (RefusalCode | undefined)[] = [
  'bad_request',
  'not_allowed',
  'not_found',
  'conflict',
  'deleted',
  'too_large',
]

const OFTEN = 30 * 1000

const TRIES = 5

const AHEAD = 10

const contactAfter = (failure: unknown): Contact => {
  const code = codeOf(failure)
  if (code === undefined) return 'no_connection'

  return code === 'not_signed_in' ? 'signed_out' : 'trouble'
}

const isAboutIt = (failure: unknown): boolean => {
  const code = codeOf(failure)

  return code === 'failed' || ends.includes(code)
}

const isGone = (failure: unknown): boolean => ['not_found', 'deleted'].includes(codeOf(failure) ?? '')

const removing: readonly Sendable[] = ['remove_item', 'clear_ticked', 'put_away', 'remove_thing', 'use_up']

const placeOf = ({ item, thing }: Change): { path: string; name: string; kept: Kept | null }[] => {
  if (item !== null) {
    return [{ path: `/lists/${item.list_id}/${item.id}`, name: nameHere(item), kept: item.kept }]
  }

  return thing === null ? [] : [{ path: `/pantry/things/${thing.id}`, name: thing.name, kept: thing.kept }]
}

const keptIn = (copy: Copy, { operation }: Waiting, changes: readonly Change[]): KeptAnyway[] => {
  const me = copy.person === null ? null : authorOf(copy.person)
  if (me === null || !removing.includes(operation)) return []

  return changes.flatMap(placeOf).flatMap(({ path, name, kept }) =>
    kept !== null && isSamePerson(doerOf(kept.removal), me)
      ? [
          {
            path,
            name,
            who: kept.because.map(doerOf).find((by) => !isSamePerson(by, me))?.name ?? null,
            is_used_up: kept.removal.did === 'used_up',
          },
        ]
      : [],
  )
}

const nameOfList = ({ lists }: Copy, id: string): string[] =>
  lists.flatMap(({ list }) => (list.id === id ? [list.name] : []))

const everyHousehold = (kind: Change['kind']): boolean =>
  kind === 'household' || kind === 'household_added' || kind === 'household_gone'

export const createSync = ({
  store,
  server: { call, send, signInState },
  build,
  now,
  alone,
}: {
  store: Store
  server: Server
  build: string
  now: () => Date
  alone: <Result>(work: () => Promise<Result>) => Promise<Result>
}) => {
  const checked = { is: false }
  const failures = new Map<string, number>()
  const names_gone = new Map<string, string>()

  const knownNow = async (): Promise<Known> => {
    const state = await signInState()
    if (!state.signed_in) return { state, me: null, households: [] }
    const [me, { households }]: [Me, { households: HouseholdSummary[] }] = await Promise.all([
      call('get_me', {}),
      call('list_households', {}),
    ])

    return { state, me, households }
  }

  const checkWho = async (): Promise<boolean> => {
    checked.is = true
    const known = await knownNow()
    await store.change((copy) => withKnown(copy, known))
    if (known.me === null) checked.is = false

    return known.me !== null
  }

  const refuse = (waiting: Waiting, failure: unknown) =>
    store.change((copy) =>
      changesSomething(waiting)
        ? withRefused(copy, waiting.id, codeOf(failure) ?? 'failed')
        : withoutWaiting(copy, [waiting.id]),
    )

  const note = (sent: Sent, waiting: Waiting, changes: readonly Change[]): void => {
    const gone = changes.flatMap(({ kind, id }) => (kind === 'list_gone' ? [id] : []))
    for (const id of gone) for (const name of nameOfList(store.now(), id)) names_gone.set(id, name)
    if (!changesSomething(waiting)) return
    sent.lists_gone.push(...gone.flatMap((id) => names_gone.get(id) ?? []))
    sent.kept.push(...keptIn(store.now(), waiting, changes))
    sent.count += 1
  }

  const sendOne = async (next: Waiting, sent: Sent): Promise<unknown> => {
    try {
      const { changes } = await send(next)
      note(sent, next, changes)
      await store.change((copy) => withoutWaiting(changes.reduce(withChange, copy), [next.id]))

      return undefined
    } catch (failure) {
      return failure
    }
  }

  const doesOneGetThrough = async (later: readonly Waiting[], sent: Sent): Promise<boolean> => {
    for (const next of later.slice(0, AHEAD)) {
      const failure = await sendOne(next, sent)
      if (failure === undefined) return true
      if (!isAboutIt(failure)) return false
    }

    return false
  }

  const sendAll = async (sent: Sent): Promise<Contact> => {
    for (;;) {
      const [first, ...later] = unsentIn(store.now())
      if (first === undefined) return 'good'
      const failure = await sendOne(first, sent)
      if (failure === undefined) continue
      if (!isAboutIt(failure)) return contactAfter(failure)
      if (codeOf(failure) !== 'failed') {
        await refuse(first, failure)
        continue
      }
      const times = (failures.get(first.id) ?? 0) + 1
      failures.set(first.id, times)
      if (times < TRIES || !(await doesOneGetThrough(later, sent))) return 'trouble'
      const again = await sendOne(first, sent)
      if (again === undefined) continue
      if (!isAboutIt(again)) return contactAfter(again)
      await refuse(first, again)
    }
  }

  const found = async <Read>(read: Promise<Read>): Promise<Read[]> => {
    try {
      return [await read]
    } catch (failure) {
      if (isGone(failure)) return []
      throw failure
    }
  }

  const readLists = async (ids: readonly string[]) =>
    (await Promise.all(ids.map((list_id) => found(call('get_list', { list_id }))))).flat()

  const readHousehold = async (household_id: string): Promise<ReadHousehold> => {
    const [household, pantry] = await Promise.all([
      call('get_household', { household_id }),
      call('get_pantry', { household_id }),
    ])

    return { household, pantry }
  }

  const readHouseholds = async (ids: readonly string[]) =>
    (await Promise.all(ids.map((household_id) => found(readHousehold(household_id))))).flat()

  const readEverything = async () => {
    const { seen } = await call('get_changes', { after: Number.MAX_SAFE_INTEGER })
    const [{ lists }, { households }, { notices }] = await Promise.all([
      call('list_lists', {}),
      call('list_households', {}),
      call('list_notices', {}),
    ])
    const everything = {
      seen,
      notices,
      lists: await readLists(lists.map(({ id }) => id)),
      households: await readHouseholds(households.map(({ id }) => id)),
    }
    await store.change((copy) => withEverything(copy, build, everything))
  }

  const readChanges = async () => {
    for (;;) {
      const after = store.now().seen
      const { changes, seen, more, start_over } = await call('get_changes', { after })
      if (start_over || seen < after) {
        await readEverything()
        continue
      }
      const added = (kind: Change['kind']) => changes.filter((one) => one.kind === kind).map(({ id }) => id)
      const lists = await readLists(added('list_added'))
      const households = await readHouseholds(added('household_added'))
      if (seen > after || changes.length > 0) {
        await store.change((copy) => ({
          ...lists.reduce(withList, households.reduce(withHousehold, changes.reduce(withChange, copy))),
          seen,
        }))
      }
      if (changes.some(({ kind }) => everyHousehold(kind))) await checkWho()
      if (!more) return
    }
  }

  const talk = async (sent: Sent): Promise<Contact> => {
    try {
      await store.look()
      if (!checked.is && !(await checkWho())) return 'signed_out'
      const contact = await sendAll(sent)
      if (contact === 'signed_out' || contact === 'no_connection') return contact
      if (store.now().read_by !== build) await readEverything()
      await readChanges()
      if (now().getTime() - Date.parse(store.now().read_at ?? '') < OFTEN) return contact
      const read_at = now().toISOString()
      await store.change((copy) => ({ ...copy, read_at }))

      return contact
    } catch (failure) {
      return contactAfter(failure)
    }
  }

  const catchUp = (): Promise<Outcome> =>
    alone(async () => {
      const sent: Sent = { count: 0, kept: [], lists_gone: [] }
      const contact = await talk(sent)
      if (contact !== 'good') checked.is = false

      return { contact, sent }
    })

  const clear = (): Promise<Copy> =>
    alone(() => {
      checked.is = false

      return store.change(cleared)
    })

  const doubt = (): void => {
    checked.is = false
  }

  return { catchUp, clear, doubt }
}

export type Sync = ReturnType<typeof createSync>
