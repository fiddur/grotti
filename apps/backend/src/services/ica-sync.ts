import type { Change, Item } from '@grotti/shared'

import { isSamePerson, rights } from '@grotti/shared'
import { eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'
import type { Deps } from '../deps.ts'
import type { SignedInCall } from '../gateway/handler.ts'
import type { Agreed, Face, IcaRow, Sending, Step, Theirs } from './ica-rules.ts'

import { account } from '../db/schema.ts'
import { listsSeenBy } from './access.ts'
import { asAuthor, authorOf } from './authors.ts'
import { lastSeq } from './changes.ts'
import {
  isForIca,
  isInStep,
  isNothing,
  oursOf,
  sendOut,
  settle,
  takeIn,
  theirsOf,
  withAdded,
} from './ica-rules.ts'
import { itemIdsNamed, itemsOn, readItems } from './items.ts'
import { addItems, changeItem, removeItem, setItemAmount, updateItem } from './list-items.ts'

export interface IcaList {
  read: () => Promise<IcaRow[] | 'gone'>
  send: (sending: Sending) => Promise<void>
}

export interface Linked {
  list_id: string
  account_id: string
  agreed: () => Agreed | undefined
  save: (agreed: Agreed) => void
}

export type Synced =
  | 'gone'
  | 'cannot_see'
  | 'paused'
  | 'stopped'
  | { is_in_step: boolean; has_sent: boolean; seen: number }

const ICA = 'ica'

const callThrough = (deps: Deps, account_id: string, now: Date): SignedInCall | undefined => {
  const found = deps.db.select().from(account).where(eq(account.id, account_id)).get()
  if (found === undefined || found.paused_at !== null) return undefined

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

const oursOn = (db: Database, list_id: string) => itemsOn(db, list_id, null).filter(isForIca).map(oursOf)

const theirsIn = (rows: readonly IcaRow[]): Theirs[] => rows.flatMap((row) => theirsOf(row) ?? [])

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

const follow = (call: SignedInCall, list_id: string, agreed: Agreed, step: Step): Agreed => {
  if (step.do === 'add') {
    const { name, quantity } = step.row
    const item = {
      name,
      ...(quantity === null ? {} : { amount: quantity.amount }),
      ...(quantity?.unit == null ? {} : { unit: quantity.unit }),
    }
    const id = itemIn(addItems(withSeen(call, agreed.seen), { list_id, items: [item] }).changes)

    return id === undefined ? agreed : withAdded(agreed, step.row, id)
  }

  const item = itemNow(call.deps.db, list_id, step.item_id)
  const isMerged = item !== undefined && item.id !== step.item_id
  if (item === undefined || isMerged) return agreed
  if (step.do === 'change') change(withSeen(call, step.seen), list_id, item.id, step.to)
  else if (item.removed === null) {
    removeItem(withSeen(call, seenBefore(call, item, step.seen)), { list_id, item_id: item.id })
  }

  return agreed
}

export const syncOnce = async (
  deps: Deps,
  { list_id, account_id, agreed: agreedNow, save }: Linked,
  ica: IcaList,
): Promise<Synced> => {
  const { db } = deps
  const first = await ica.read()
  if (first === 'gone') return 'gone'
  const before = theirsIn(first)
  const call = callThrough(deps, account_id, deps.now())
  const takeAndAgree = () => {
    if (call === undefined) return 'paused'
    if (listsSeenBy(db, account_id, list_id).length === 0) return 'cannot_see'
    const known = agreedNow()
    if (known === undefined) return 'stopped'
    const { agreed, steps } = takeIn(known, { ours: oursOn(db, list_id), theirs: before, now: call.now })
    const taken = steps.reduce((so_far, step) => follow(call, list_id, so_far, step), agreed)
    const ours = oursOn(db, list_id)
    const out = sendOut(taken, { ours, theirs: before })
    save(out.agreed)

    return { ...out, ours, seen: lastSeq(db) }
  }
  const ready = db.transaction(takeAndAgree, { behavior: 'immediate' })
  if (typeof ready === 'string') return ready
  deps.live.wake()

  const { ours, sending, agreed, seen } = ready
  const has_sent = !isNothing(sending)
  if (has_sent) await ica.send(sending)
  const last = has_sent ? await ica.read() : first
  if (last === 'gone') return 'gone'
  const after = theirsIn(last)
  const settled = settle(agreed, { ours, before, after, seen })
  save(settled)

  return { is_in_step: isInStep(settled, { ours, theirs: after }), has_sent, seen }
}
