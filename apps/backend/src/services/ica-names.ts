import type { Item, ListLang, Thing } from '@grotti/shared'

import { ICA_SPEAKS, isInWordsOfIca, nameHere, wasMainName } from '@grotti/shared'
import { eq, inArray } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { icaLink, list } from '../db/schema.ts'
import { nameOn } from './items.ts'
import { readThings } from './things.ts'

const nameAtIca = (lang: ListLang | undefined, written: string, thing: Thing | undefined): string =>
  nameOn(
    { lang: ICA_SPEAKS },
    written,
    thing !== undefined && lang === 'as_written' && wasMainName(thing, written)
      ? { ...thing, name: written }
      : thing,
  )

export const namedForIca = (db: Database, list_id: string, items: readonly Item[]) => {
  const lang = db.select({ lang: list.lang }).from(list).where(eq(list.id, list_id)).get()?.lang
  const things = new Map(
    readThings(
      db,
      items.flatMap(({ thing_id }) => thing_id ?? []),
    ).map((one) => [one.id, one]),
  )

  return items.map((one) => {
    const thing = things.get(one.thing_id ?? '')
    const name_there = nameAtIca(lang, one.name, thing)
    const isNamedOnList = isInWordsOfIca(lang) && name_there === nameHere(one)

    return { one, name_there, thing_id: thing?.removed === null && !isNamedOnList ? thing.id : null }
  })
}

export const namesAtIca = (db: Database, items: readonly Item[]): Map<string, string> => {
  const on_lists = items.map(({ list_id }) => list_id)
  const linked = db
    .select({ list_id: icaLink.list_id })
    .from(icaLink)
    .where(inArray(icaLink.list_id, on_lists))
    .all()

  return new Map(
    linked.flatMap(({ list_id }) =>
      namedForIca(
        db,
        list_id,
        items.filter((one) => one.list_id === list_id),
      ).map(({ one, name_there }): [string, string] => [one.id, name_there]),
    ),
  )
}
