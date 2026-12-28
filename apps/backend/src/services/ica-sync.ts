import type { Change, Item, ListLang, Thing } from '@grotti/shared'

import { isSamePerson, rights, wasMainName } from '@grotti/shared'
import { eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { Agreed, Face, IcaRow, Ours, Sending, Step, Theirs, ThingNamed } from './ica-rules.ts'

import { account, list } from '../db/schema.ts'
import { listsSeenBy } from './access.ts'
import { asAuthor, authorOf } from './authors.ts'
import { lastSeq } from './changes.ts'
import {
  howItStands,
  isForIca,
  isNothing,
  isUnreadable,
  notPlacedIn,
  oursOf,
  sendOut,
  settle,
  takeIn,
  theirsIn,
  withAdded,
} from './ica-rules.ts'
import { icaFailed } from './ica.ts'
import { itemIdsNamed, itemsOn, nameOn, readItems } from './items.ts'
import { addItems, changeItem, removeItem, setItemAmount, updateItem } from './list-items.ts'
import { settingsOf } from './settings.ts'
import { readThings, thingNamed } from './things.ts'

export interface IcaReading {
  name: string
  rows: IcaRow[] | undefined
}

export interface IcaList {
  read: () => Promise<IcaReading | 'gone'>
  send: (sending: Sending) => Promise<void>
}

export interface Linked {
  list_id: string
  account_id: string
  agreed: () => Agreed | undefined
  save: (agreed: Agreed, not_placed?: string[]) => void
}

export type Synced =
  | 'gone'
  | 'cannot_see'
  | 'paused'
  | 'stopped'
  | { name: string; is_in_step: boolean; has_more: boolean; has_sent: boolean; seen: number }

const ICA = 'ica'

const ICA_SPEAKS = { lang: 'sv' } as const

const callThrough = (deps: Deps, account_id: string, now: Date): SignedInCall | undefined => {
  const found = deps.db.select().from(account).where(eq(account.id, account_id)).get()
  if (found === undefined || found.paused_at !== null || !settingsOf(deps.db).ica_on) return undefined

  return {
    deps,
    now,
    viewer: {
      account: found,
      rights: rights.filter((right) => right === 'lists:read' || right === 'lists:write'),
      connection: {
        id: ICA,
        kind: 'app',
        client_id: ICA,
        name: 'ICA',
        every_list: true,
        every_household: false,
        lists: [],
        households: [],
      },
    },
    made: { at: now.toISOString(), seen: 0 },
    acting_for: null,
  }
}

const nameAtIca = (lang: ListLang | undefined, written: string, thing: Thing | undefined): string =>
  nameOn(
    ICA_SPEAKS,
    written,
    thing !== undefined && lang === 'as_written' && wasMainName(thing, written)
      ? { ...thing, name: written }
      : thing,
  )

const oursOn = (db: Database, list_id: string): Ours[] => {
  const lang = db.select({ lang: list.lang }).from(list).where(eq(list.id, list_id)).get()?.lang
  const items = itemsOn(db, list_id, null).filter(isForIca)
  const things = new Map(
    readThings(
      db,
      items.flatMap(({ thing_id }) => thing_id ?? []),
    ).map((one) => [one.id, one]),
  )

  return items.map((one) => ({
    ...oursOf(one),
    name: nameAtIca(lang, one.name, things.get(one.thing_id ?? '')),
  }))
}

const thingNamedOn = (db: Database, list_id: string): ThingNamed => {
  const household_id = db.select().from(list).where(eq(list.id, list_id)).get()?.household_id ?? null

  return (name) => (household_id === null ? null : thingNamed(db, household_id, name))
}

const withSeen = (call: SignedInCall, seen: number): SignedInCall => ({
  ...call,
  made: { ...call.made, seen },
})

const seenBefore = (call: SignedInCall, item: Item, seen: number): number => {
  const by = asAuthor(authorOf(call.deps.db, call))
  const isAskedAgain = item.kept !== null && isSamePerson(item.kept.removal.by, by)
  if (item.ticks.length > 0 || isAskedAgain) return seen
  const others = item.comments.filter((one) => !isSamePerson(one.by, by)).map((one) => one.seq - 1)

  return Math.min(seen, ...others)
}

const change = (call: SignedInCall, list_id: string, item_id: string, to: Partial<Face>): void => {
  const which = { list_id, item_id }
  if (to.name !== undefined) updateItem(call, { ...which, name: to.name })
  if (to.quantity !== undefined) {
    setItemAmount(call, { ...which, amount: to.quantity?.amount ?? null, unit: to.quantity?.unit ?? null })
  }
  if (to.is_ticked !== undefined) changeItem(call, which, { did: to.is_ticked ? 'ticked' : 'unticked' })
}

const itemNow = (db: Database, list_id: string, item_id: string): Item | undefined =>
  readItems(db, itemIdsNamed(db, list_id, item_id), null)[0]

const itemIn = ([written]: readonly Change[]): string | undefined => written?.item?.id

const follow = (
  call: SignedInCall,
  { list_id, theirs }: { list_id: string; theirs: readonly Theirs[] },
  agreed: Agreed,
  step: Step,
): Agreed => {
  if (step.do === 'add') {
    const { name, quantity } = step.row
    const item = {
      name,
      ...(quantity === null ? {} : { amount: quantity.amount }),
      ...(quantity?.unit == null ? {} : { unit: quantity.unit }),
    }
    const id = itemIn(addItems(withSeen(call, agreed.seen), { list_id, items: [item] }).changes)

    return id === undefined ? agreed : withAdded(agreed, step.row, { item_id: id, theirs })
  }

  const item = itemNow(call.deps.db, list_id, step.item_id)
  const isMerged = item !== undefined && item.id !== step.item_id
  if (item === undefined || isMerged) return agreed
  if (step.do === 'change') change(withSeen(call, step.seen), list_id, item.id, step.to)
  else if (item.removed === null) {
    const { made } = withSeen(call, seenBefore(call, item, step.seen))
    removeItem(
      { ...call, made: { ...made, joins_seen: step.seen, at: step.at ?? made.at } },
      { list_id, item_id: item.id },
    )
  }

  return agreed
}

export const syncOnce = async (
  deps: Deps,
  { list_id, account_id, agreed: agreedNow, save }: Linked,
  ica: IcaList,
): Promise<Synced> => {
  const { db } = deps
  const read = async () => {
    const at = deps.now().toISOString()
    const reading = await ica.read()

    return reading === 'gone' ? reading : { ...reading, at }
  }
  const readable = (rows: IcaRow[] | undefined, agreed: Agreed, ours: readonly Ours[]): Theirs[] => {
    const theirs = rows === undefined ? undefined : theirsIn(rows, agreed, ours)
    if (isUnreadable(agreed, theirs)) throw icaFailed('the lists: something that was there is left out')

    return theirs ?? []
  }

  const callNow = () => callThrough(deps, account_id, deps.now())
  if (callNow() === undefined) return 'paused'
  const first = await read()
  if (first === 'gone') return 'gone'
  const call = callNow()
  const takeAndAgree = () => {
    if (call === undefined) return 'paused'
    if (listsSeenBy(db, account_id, list_id).length === 0) return 'cannot_see'
    const known = agreedNow()
    if (known === undefined) return 'stopped'
    const mine = oursOn(db, list_id)
    const before = readable(first.rows, known, mine)
    const { agreed, steps } = takeIn(known, {
      ours: mine,
      theirs: before,
      now: call.now,
      thingNamed: thingNamedOn(db, list_id),
    })
    const on = { list_id, theirs: before }
    const taken = steps.reduce((so_far, step) => follow(call, on, so_far, step), agreed)
    const ours = oursOn(db, list_id)
    const out = sendOut(taken, { ours, theirs: before })
    save(out.agreed)

    return { ...out, ours, before, seen: lastSeq(db) }
  }
  const ready = db.transaction(takeAndAgree, { behavior: 'immediate' })
  if (typeof ready === 'string') return ready
  deps.live.wake()

  const { ours, before, sending, agreed, seen } = ready
  const has_sent = !isNothing(sending)
  if (has_sent) await ica.send(sending)
  const last = has_sent ? await read() : first
  if (last === 'gone') return 'gone'
  const after = readable(last.rows, agreed, ours)
  const settled = settle(agreed, { ours, before, after, seen, read_at: last.at })
  save(settled, notPlacedIn(settled, last.rows))
  const stands = howItStands(settled, { ours, theirs: after })
  const is_in_step = stands.is_in_step && callNow() !== undefined

  return { name: last.name, ...stands, is_in_step, has_sent, seen }
}
