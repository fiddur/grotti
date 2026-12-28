import type { Copy } from './copy.ts'

import { opened } from './copy.ts'

export type Work = (before: Copy) => Copy

export interface Shelf {
  change: (work: Work) => Promise<Copy>
  keeps: () => boolean
}

export const memoryShelf = (first: Copy): Shelf => {
  const held = { copy: first }

  return {
    change: async (work) => {
      held.copy = work(held.copy)

      return held.copy
    },
    keeps: () => false,
  }
}

export interface DatabaseShelf extends Shelf {
  rest: () => void
  wake: () => void
}

const HELD = 'held'
const WRITTEN = 'written'
const ORDER = 'order'
const LIST = 'list '
const PANTRY = 'pantry '

const PATIENCE = 4000

const openDatabase = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const asked = indexedDB.open('grotti', 1)
    asked.addEventListener('upgradeneeded', () => asked.result.createObjectStore(HELD))
    asked.addEventListener('success', () => resolve(asked.result))
    asked.addEventListener('error', () => reject(asked.error))
  })

const LATE = 'late'

const inTime = <Result>(work: Promise<Result>): Promise<Result | typeof LATE> =>
  Promise.race([
    work,
    new Promise<typeof LATE>((resolve) => {
      setTimeout(() => resolve(LATE), PATIENCE)
    }),
  ])

const stop = (doing: IDBTransaction): void => {
  try {
    doing.abort()
  } catch {
    return
  }
}

type Records = ReadonlyMap<string, unknown>

const recordsOf = ({ lists, pantries, ...rest }: Copy): Records =>
  new Map<string, unknown>([
    ...Object.entries(rest),
    [ORDER, lists.map(({ list }) => list.id).join(' ')],
    ...lists.map((held): [string, unknown] => [`${LIST}${held.list.id}`, held]),
    ...pantries.map((held): [string, unknown] => [`${PANTRY}${held.household_id}`, held]),
  ])

const write = (held: IDBObjectStore, before: Records, after: Records): boolean => {
  const changed = [...after].filter(([key, value]) => before.get(key) !== value)
  const gone = [...before.keys()].filter((key) => !after.has(key))
  for (const [key, value] of changed) held.put(value, key)
  for (const key of gone) held.delete(key)

  return changed.length > 0 || gone.length > 0
}

export const databaseShelf = (version: string, newId: () => string): DatabaseShelf => {
  const now: {
    database?: IDBDatabase | undefined
    copy: Copy
    written?: unknown
    keeps: boolean
    answers: boolean
    doing: Set<IDBTransaction>
    open: Set<IDBDatabase>
    rest?: { over: Promise<void>; end: () => void } | undefined
  } = {
    copy: opened({}, version),
    keeps: true,
    answers: false,
    doing: new Set(),
    open: new Set(),
  }

  const changeIn = (database: IDBDatabase, work: Work): Promise<Copy> =>
    new Promise((resolve, reject) => {
      const doing = database.transaction(HELD, 'readwrite')
      const held = doing.objectStore(HELD)
      now.doing.add(doing)
      const done = { copy: now.copy, written: now.written }

      const run = (before: Copy, saved: Records) => {
        try {
          done.copy = work(before)
          if (write(held, saved, recordsOf(done.copy))) {
            done.written = newId()
            held.put(done.written, WRITTEN)
          }
        } catch (failure) {
          reject(failure)
          doing.abort()
        }
      }

      const readAll = () => {
        const keys = held.getAllKeys()
        const values = held.getAll()
        values.addEventListener('success', () => {
          const saved = new Map(
            keys.result.flatMap((key, at) =>
              typeof key === 'string' ? [[key, values.result[at]] as const] : [],
            ),
          )
          saved.delete(WRITTEN)
          const ids = String(saved.get(ORDER) ?? '').split(' ')
          const lists = ids.flatMap((id) => saved.get(`${LIST}${id}`) ?? [])
          const pantries = [...saved].flatMap(([key, value]) => (key.startsWith(PANTRY) ? [value] : []))
          const rest = [...saved].filter(([key]) => ![ORDER, LIST, PANTRY].some((own) => key.startsWith(own)))
          run(opened({ ...Object.fromEntries(rest), lists, pantries }, version), saved)
        })
      }

      const written = held.get(WRITTEN)
      written.addEventListener('success', () => {
        done.written = written.result
        if (written.result !== undefined && written.result === now.written) run(now.copy, recordsOf(now.copy))
        else readAll()
      })
      doing.addEventListener('complete', () => {
        now.doing.delete(doing)
        if (now.keeps) Object.assign(now, done, { answers: true })
        resolve(done.copy)
      })
      doing.addEventListener('abort', () => {
        now.doing.delete(doing)
        reject(doing.error)
      })
    })

  const attempt = async (work: Work): Promise<Copy> => {
    const database = now.database ?? (await openDatabase())
    if (now.rest !== undefined) {
      database.close()
      throw new Error('The page is being left')
    }
    now.database = database
    now.open.add(database)

    return changeIn(database, work)
  }

  const inMemory = (work: Work): Copy => {
    now.keeps = false
    now.copy = work(now.copy)

    return now.copy
  }

  const change = async (work: Work): Promise<Copy> => {
    if (now.rest !== undefined) await now.rest.over
    if (!now.keeps) return inMemory(work)
    for (const _ of ['once', 'again']) {
      try {
        const copy = await (now.answers ? attempt(work) : inTime(attempt(work)))
        if (copy === LATE) break

        return copy
      } catch {
        now.database = undefined
        if (now.rest !== undefined) return change(work)
      }
    }

    return inMemory(work)
  }

  return {
    change,
    keeps: () => now.keeps,
    rest: () => {
      if (now.rest !== undefined) return
      const waiting: (() => void)[] = []
      const over = new Promise<void>((resolve) => waiting.push(resolve))
      now.rest = { over, end: () => waiting.forEach((goOn) => goOn()) }
      for (const doing of now.doing) stop(doing)
      for (const database of now.open) database.close()
      now.open.clear()
      now.database = undefined
    },
    wake: () => {
      now.rest?.end()
      now.rest = undefined
    },
  }
}
