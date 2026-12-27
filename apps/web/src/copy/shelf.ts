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

const HELD = 'held'
const WRITTEN = 'written'
const ORDER = 'order'
const LIST = 'list '

const PATIENCE = 4000

const openDatabase = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const asked = indexedDB.open('grotti', 1)
    setTimeout(() => reject(new Error('The database does not answer')), PATIENCE)
    asked.addEventListener('upgradeneeded', () => asked.result.createObjectStore(HELD))
    asked.addEventListener('success', () => resolve(asked.result))
    asked.addEventListener('error', () => reject(asked.error))
  })

type Records = ReadonlyMap<string, unknown>

const recordsOf = ({ lists, ...rest }: Copy): Records =>
  new Map<string, unknown>([
    ...Object.entries(rest),
    [ORDER, lists.map(({ list }) => list.id).join(' ')],
    ...lists.map((held): [string, unknown] => [`${LIST}${held.list.id}`, held]),
  ])

const write = (held: IDBObjectStore, before: Records, after: Records): boolean => {
  const changed = [...after].filter(([key, value]) => before.get(key) !== value)
  const gone = [...before.keys()].filter((key) => !after.has(key))
  for (const [key, value] of changed) held.put(value, key)
  for (const key of gone) held.delete(key)

  return changed.length > 0 || gone.length > 0
}

export const databaseShelf = (version: string, newId: () => string): Shelf => {
  const now: { database?: IDBDatabase | undefined; copy: Copy; written?: unknown; keeps: boolean } = {
    copy: opened({}, version),
    keeps: true,
  }

  const changeIn = (database: IDBDatabase, work: Work): Promise<Copy> =>
    new Promise((resolve, reject) => {
      const doing = database.transaction(HELD, 'readwrite')
      const held = doing.objectStore(HELD)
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
          run(opened({ ...Object.fromEntries(saved), lists }, version), saved)
        })
      }

      const written = held.get(WRITTEN)
      written.addEventListener('success', () => {
        done.written = written.result
        if (written.result !== undefined && written.result === now.written) run(now.copy, recordsOf(now.copy))
        else readAll()
      })
      doing.addEventListener('complete', () => {
        Object.assign(now, done)
        resolve(done.copy)
      })
      doing.addEventListener('abort', () => reject(doing.error))
    })

  const attempt = async (work: Work): Promise<Copy> => {
    now.database ??= await openDatabase()

    return changeIn(now.database, work)
  }

  return {
    change: async (work) => {
      if (!now.keeps) return Object.assign(now, { copy: work(now.copy) }).copy
      try {
        return await attempt(work)
      } catch {
        now.database = undefined
      }
      try {
        return await attempt(work)
      } catch {
        now.keeps = false

        return Object.assign(now, { copy: work(now.copy) }).copy
      }
    },
    keeps: () => now.keeps,
  }
}
