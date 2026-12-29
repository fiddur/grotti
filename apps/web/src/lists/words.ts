import type { Author, Kept, ListSummary, Person, Quantity, TextKey, Touch } from '@grotti/shared'

import { doerOf, isSamePerson, showQuantities } from '@grotti/shared'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { Did } from '../kept.tsx'

import { authorOf } from '../copy/shown.ts'
import { momentOf, shortMomentOf } from '../dates.ts'
import { trips, UNTOUCHED } from './trips.ts'

export const isMe = ({ me }: Pick<Here, 'me'>, by: Author): boolean => isSamePerson(by, authorOf(me))

export const nameOf = ({ say }: Pick<Here, 'say'>, { kind, name, through }: Author): string =>
  kind === 'outside_person' && through !== null ? say('through_app', { who: name, app: through }) : name

export const whoIs = (here: Here, by: Author): string =>
  isMe(here, by) ? here.say('you_name') : nameOf(here, by)

export const amountIn = (
  { lang, copy }: Pick<Here, 'lang' | 'copy'>,
  household_id: string | null,
  quantities: readonly Quantity[],
): string => {
  const household = copy.households.find(({ id }) => id === household_id)

  return showQuantities(quantities, { lang, measures: household?.measures ?? 'kitchen' })
}

export const amountOf = (
  here: Pick<Here, 'lang' | 'copy'>,
  { list }: ShownList,
  quantities: readonly Quantity[],
): string => amountIn(here, list.household_id, quantities)

const namesNow = (here: Here, { list }: ShownList): { others: Person[]; ticking: Person | undefined } => {
  const present = here.present.find(({ list_id }) => list_id === list.id)
  const isOther = ({ id }: Person) => id !== here.me.id
  const ticking = present?.ticking ?? undefined

  return {
    others: (present?.here ?? []).filter(isOther),
    ticking: ticking !== undefined && isOther(ticking) ? ticking : undefined,
  }
}

const shoppingLately = ({ shopping = [], shopped_at = '' }: ListSummary): Person[] =>
  Date.now() - Date.parse(shopped_at) < UNTOUCHED ? shopping : []

export const othersShopping = ({ me, present }: Here, { list }: ShownList): Person[] =>
  (present.find(({ list_id }) => list_id === list.id)?.shopping ?? shoppingLately(list)).filter(
    ({ id }) => id !== me.id,
  )

export const whoShops = (here: Here, shown: ShownList): string => {
  const [other] = othersShopping(here, shown)

  return other === undefined ? here.say('shopping') : here.say('shopping_too', { name: other.name })
}

export const isCutOff = ({ contact }: Here): boolean => contact !== 'good' && contact !== 'asking'

const whatOthersDo = (here: Here, shown: ShownList, where: 'page' | 'card'): string | undefined => {
  const { say } = here
  const isShort = where === 'card'
  const [shopper] = othersShopping(here, shown)
  if (shopper !== undefined) {
    return say(isShort ? 'is_shopping_short' : 'is_shopping', { name: shopper.name })
  }
  const { others, ticking } = namesNow(here, shown)
  if (ticking !== undefined) return say(isShort ? 'ticking_short' : 'ticking_now', { name: ticking.name })
  const [other] = others
  if (other === undefined) return undefined

  return others.length === 1
    ? say('here_too', { name: other.name })
    : say('here_too_many', { name: other.name, count: others.length - 1 })
}

export const statusOf = (here: Here, shown: ShownList, where: 'page' | 'card'): string => {
  const { say, copy, me } = here
  const { list, items } = shown
  if (where === 'card' && trips.on(list.id, me.id) !== undefined) return whoShops(here, shown)
  if (isCutOff(here) && where === 'page' && copy.read_at !== null) {
    return say('last_updated', { when: momentOf(copy.read_at, here) })
  }
  const now = whatOthersDo(here, shown, where)
  if (now !== undefined) return now
  const kept = items.filter((item) => item.kept !== null).length
  if (kept > 0) return say('needs_look', { count: kept })
  if (list.people.length < 2 && where === 'card') return say('nobody_else')

  if (list.latest === null) return say('nothing_yet')

  return where === 'card'
    ? say('changed_short', { when: shortMomentOf(list.latest.at, here) })
    : say('last_changed', { when: momentOf(list.latest.at, here) })
}

export const keptBetween = (here: Here, { removal, because }: Kept): string => {
  const { say } = here
  const remover = doerOf(removal)
  const others = because.map(doerOf).filter((by) => !isSamePerson(by, remover))
  const other = others.find((by) => isMe(here, by)) ?? others[0]
  const [who, name] = [nameOf(here, remover), other === undefined ? say('someone') : nameOf(here, other)]
  if (removal.did === 'used_up') {
    return say('used_up_by_changed_by', { who: whoIs(here, remover), other: name })
  }
  if (isMe(here, remover)) return say('removed_by_you_changed_by', { other: name })

  return other !== undefined && isMe(here, other)
    ? say('removed_by_changed_by_you', { who })
    : say('removed_by_changed_by', { who, other: name })
}

const plainDeeds: Partial<Record<Touch['did'], TextKey>> = {
  removed: 'did_removed',
  cleared: 'did_cleared',
  put_away: 'did_put_away',
  details: 'did_details',
  ticked: 'did_ticked',
  unticked: 'did_unticked',
  kept: 'did_kept',
}

export const deedOf = (
  here: Here,
  shown: ShownList,
  { by, did, amount, unit, text }: Did,
  name: string,
): string => {
  const { say } = here
  const who = whoIs(here, doerOf({ by, did }))
  const how_much =
    amount === null || amount === undefined
      ? undefined
      : amountOf(here, shown, [{ amount, unit: unit ?? null }])
  if (did === 'commented') {
    return text === null || text === undefined
      ? say('did_commented_gone', { who })
      : say('did_commented', { who, text })
  }
  if (did === 'needs') return say(amount === undefined ? 'did_need_no_more' : 'did_need', { who, name })
  if (did === 'amount') {
    return how_much === undefined
      ? say('did_no_amount', { who })
      : say('did_amount', { who, amount: how_much })
  }
  if (did === 'added') {
    return how_much === undefined
      ? say('did_added_plain', { who })
      : say('did_added', { who, amount: how_much })
  }

  return say(plainDeeds[did] ?? 'did_other', { who, name })
}
