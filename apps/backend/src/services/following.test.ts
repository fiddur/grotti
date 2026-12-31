import type { Change, Item, Label, ListSummary, Notice, Section, Thing } from '@grotti/shared'

import { langs, listLangs } from '@grotti/shared'
import { eq } from 'drizzle-orm'
import { expect, it } from 'vitest'

import type { Someone } from '../testing/people.ts'

import { thing } from '../db/schema.ts'
import { openHouse } from '../testing/house.ts'
import { makeApp, makeHousehold } from '../testing/people.ts'
import { readThings } from './things.ts'

const randomFrom = (seed: number) => {
  const state = { at: seed }

  return (below: number): number => {
    state.at = (state.at * 1103515245 + 12345) % 2147483648

    return Math.floor((state.at / 2147483648) * below)
  }
}

const plainItem = ({
  id,
  list_id,
  section_id,
  label_ids,
  name,
  name_here,
  parts,
  bought,
  ticks,
  next_time,
  comments,
  kept,
  thing_id,
  to_buy,
  enough,
}: Item) => ({
  id,
  list_id,
  section_id,
  label_ids,
  name,
  name_here,
  parts,
  bought,
  ticks,
  next_time,
  comments,
  kept,
  thing_id,
  to_buy,
  enough,
})

const plainList = ({
  id,
  name,
  lang,
  seen_as,
  household_id,
  people,
  fed_by,
  shopping,
  shopped_at,
}: ListSummary) => ({
  id,
  name,
  lang,
  seen_as,
  household_id,
  people,
  shopping,
  shopped_at,
  fed_by: fed_by.map((app) => [app.name, app.address]),
})

const sorted = <One extends { id: string }>(all: Iterable<One>) =>
  [...all].toSorted((one, other) => (one.id < other.id ? -1 : 1))

const inItsWords = ({ sections, labels }: { sections: Section[]; labels?: Label[] | undefined }) => ({
  sections,
  labels,
})

const follower = (house: ReturnType<typeof openHouse>, who: Someone) => {
  const { ask, db } = house
  const lists = new Map<string, ListSummary>()
  const items = new Map<string, Item>()
  const things = new Map<string, Thing>()
  const households = new Set<string>()
  const notices = new Map<string, Notice>()
  const sections = new Map<string, { sections: Section[]; labels: Label[] | undefined }>()
  const at = { seen: 0 }

  const thingsIn = (household_id: string) =>
    readThings(
      db,
      db
        .select({ id: thing.id })
        .from(thing)
        .where(eq(thing.household_id, household_id))
        .all()
        .map(({ id }) => id),
    )

  const forgetList = (id: string) => {
    lists.delete(id)
    sections.delete(id)
    for (const one of items.values()) if (one.list_id === id) items.delete(one.id)
  }

  const saveObject = ({ id, item, thing: found, list, household }: Change) => {
    if (item?.removed === null) items.set(id, item)
    else if (item !== null) items.delete(id)
    if (found !== null) things.set(id, found)
    if (list !== null) lists.set(id, list)
    for (const one of household === null ? [] : lists.values()) {
      if (one.household_id === id && household !== null) sections.set(one.id, inItsWords(household))
    }
  }

  const readAgain = async (id: string) => {
    forgetList(id)
    const read = await ask(who, 'get_list', { list_id: id })
    lists.set(id, read.list)
    sections.set(id, inItsWords(read))
    for (const one of read.items) items.set(one.id, one)
  }

  const forgetHousehold = (id: string) => {
    households.delete(id)
    for (const one of things.values()) if (one.household_id === id) things.delete(one.id)
  }

  const forgetMerged = ({ item, thing: found }: Change) => {
    for (const id of item?.also_ids ?? []) items.delete(id)
    for (const id of found?.also_ids ?? []) things.delete(id)
  }

  const save = async (change: Change) => {
    const { kind, id, notice } = change
    forgetMerged(change)
    saveObject(change)
    if (kind === 'notice' && notice === null) notices.delete(id)
    if (notice !== null) notices.set(id, notice)
    if (kind === 'list_gone') forgetList(id)
    if (kind === 'list_added') await readAgain(id)
    if (kind === 'household_gone') forgetHousehold(id)
    if (kind === 'household_added') {
      households.add(id)
      for (const one of thingsIn(id)) things.set(one.id, one)
    }
  }

  const follow = async (limit: number) => {
    for (;;) {
      const { changes, seen, more } = await ask(who, 'get_changes', { after: at.seen, limit })
      for (const change of changes) await save(change)
      at.seen = seen
      if (!more) return
    }
  }

  const start = async () => {
    for (const { id } of (await ask(who, 'list_lists', {})).lists) {
      const read = await ask(who, 'get_list', { list_id: id })
      lists.set(id, read.list)
      sections.set(id, inItsWords(read))
      at.seen = read.seen
    }
    for (const { id } of (await ask(who, 'list_households', {})).households) {
      households.add(id)
      for (const one of thingsIn(id)) things.set(one.id, one)
    }
  }

  const fresh = async () => {
    const found = (await ask(who, 'list_lists', {})).lists
    const read = await Promise.all(found.map(({ id }) => ask(who, 'get_list', { list_id: id })))
    const homes = (await ask(who, 'list_households', {})).households.map(({ id }) => id)

    return {
      lists: sorted(found.map(plainList)),
      sections: sorted(read.map((one) => ({ id: one.list.id, ...inItsWords(one) }))),
      items: sorted(read.flatMap((one) => one.items.map(plainItem))),
      things: sorted(homes.flatMap(thingsIn)),
      households: homes.toSorted(),
      notices: sorted((await ask(who, 'list_notices', {})).notices).map(({ id }) => id),
    }
  }

  const held = () => ({
    lists: sorted([...lists.values()].map(plainList)),
    sections: sorted([...sections].map(([id, its]) => ({ id, ...its }))),
    items: sorted([...items.values()].map(plainItem)),
    things: sorted(things.values()),
    households: [...households].toSorted(),
    notices: sorted(notices.values()).map(({ id }) => id),
  })

  return { start, follow, fresh, held }
}

const play = async (seed: number) => {
  const random = randomFrom(seed)
  const pick = <One>(all: readonly One[]): One => {
    const found = all[random(all.length)]
    if (found === undefined) throw new Error('Nothing to pick from')

    return found
  }
  const house = openHouse()
  const { ask, db, deps, elin, maja, nils, household_id, list_id } = house
  const other = makeHousehold(deps, { name: 'Stugan', runs: [elin], members: [nils] })
  for (const [at, home] of [household_id, other].entries()) {
    db.insert(thing)
      .values({
        id: `thing-${at}`,
        household_id: home,
        seq: 0,
        name: 'Mjölk',
        name_key: 'mjölk',
        written: {},
      })
      .run()
  }
  await ask(elin, 'add_place', { household_id, name: 'Hyllan' })
  const rights = ['lists:read' as const, 'pantry:read' as const, 'households:write' as const]
  const picking = makeApp(deps, maja, { rights, lists: [list_id], households: [household_id] })
  const having = makeApp(deps, elin, { rights, lists: 'every', households: 'every' })
  const followers = [elin, maja, nils, picking, having].map((who) => follower(house, who))
  for (const one of followers) await one.start()

  const itemOn = async (list: string) => {
    const { items } = await ask(elin, 'get_list', { list_id: list })

    return items.length === 0 ? undefined : pick(items).id
  }
  const listNow = async () =>
    pick([list_id, ...(await ask(elin, 'list_lists', {})).lists.map(({ id }) => id)])
  const late = async (list: string) => ({
    id: crypto.randomUUID(),
    made_at: new Date().toISOString(),
    seen: Math.max(0, (await ask(elin, 'get_list', { list_id: list })).seen - random(12)),
  })
  const reach = () =>
    pick([
      { every_list: true },
      { list_ids: [] },
      { list_ids: [list_id] },
      { every_household: true },
      { household_ids: [] },
      { rights: ['lists:read' as const, 'households:write' as const] },
      { rights },
    ])

  const joins = async (who: Someone, to: { list_id: string } | { household_id: string }) => {
    const { token } = await ask(
      elin,
      'create_invite',
      'list_id' in to ? { to: 'list', ...to } : { to: 'household', ...to },
    )
    await ask(who, 'accept_invite', { token })
  }

  const inPantry = async () => {
    const who = pick([elin, maja])
    const { things, places } = await ask(who, 'get_pantry', { household_id })
    const name = pick(['Mjölk', 'Te', 'Ost'])
    const stock = [{ amount: 1 + random(3), unit: pick(['l', 'kg']) }]
    const thing_ids = ['thing-0', ...things.map(({ id }) => id)]
    const which = { thing_id: pick(thing_ids), place_id: null }
    await pick([
      () => ask(who, 'add_things', { household_id, things: [{ name, stock }] }),
      () => ask(who, 'add_things', { household_id, things: [{ name, other_names: ['Smör'] }] }),
      () => ask(who, 'update_thing', { thing_id: which.thing_id, name }),
      () => ask(who, 'update_thing', { thing_id: which.thing_id, lang_names: [{ lang: pick(langs), name }] }),
      () => ask(who, 'remove_thing', { thing_id: which.thing_id }),
      () => ask(who, 'restore_thing', { thing_id: which.thing_id }),
      () => ask(who, 'use_up', which),
      () => ask(who, 'merge_things', { thing_id: which.thing_id, other_id: pick(thing_ids) }),
      () => ask(who, 'set_stock', { ...which, place_id: places[0]?.id ?? null, level: 'plenty' }),
    ])()
  }
  const putsAway = async () => {
    const list = await listNow()
    const item_id = await itemOn(list)
    if (item_id === undefined) return
    const items = [{ item_id, ...pick([{ amount: 1, unit: 'l' }, { skip_pantry: true }, {}]) }]
    const change = random(2) === 0 ? undefined : await late(list)
    await ask(pick([elin, maja]), 'put_away', { list_id: list, items, change })
  }

  const sageBurner = makeApp(deps, elin, { rights: ['lists:write'], lists: 'every', name: 'Sage Burner' })
  const plansMeals = async () => {
    const names = ['Mjölk', 'Te', 'Ost'].filter(() => random(3) > 0)
    const needs = names.map((name) => ({
      key: `${name}/${random(2)}`,
      name: pick([name, name, 'Bröd']),
      ...pick([{}, { amount: 1 + random(4), unit: 'l' }]),
    }))
    await ask(sageBurner, 'replace_needs', { list_id: await listNow(), needs })
  }
  const maySend = async () => {
    const reaches = [{ list_ids: [] }, { every_list: true }, { rights: ['lists:read' as const] }]
    const app_id = sageBurner.id
    await ask(elin, 'update_connected_app', { app_id, rights: ['lists:write'], ...pick(reaches) })
  }

  const actions = [
    async () => {
      const home = pick([household_id, other])
      const { sections: now } = await ask(elin, 'get_household', { household_id: home })
      const sections = [...now.slice(random(2)), { name: pick(['Mejeri', 'Bröd', 'Frukt']) }]
      await ask(elin, 'set_store_order', { household_id: home, sections })
    },
    async () => {
      const list = await listNow()
      const { sections } = await ask(elin, 'get_list', { list_id: list })
      const item_id = await itemOn(list)
      if (item_id === undefined || sections.length === 0) return
      await ask(elin, 'update_item', { list_id: list, item_id, section_id: pick(sections).id })
    },
    async () => {
      const home = pick([household_id, other])
      const { labels: now = [] } = await ask(elin, 'get_household', { household_id: home })
      const labels = [
        ...now.slice(random(2)),
        { name: pick(['Behövs nu', 'Om det finns', 'Till festen']), emoji: pick(['❗', null]) },
      ]
      await ask(elin, 'set_labels', { household_id: home, labels })
    },
    async () => {
      const list = await listNow()
      const { labels = [] } = await ask(elin, 'get_list', { list_id: list })
      const item_id = await itemOn(list)
      if (item_id === undefined || labels.length === 0) return
      const which = { list_id: list, item_id, change: await late(list) }
      const ids = [pick(labels).id]
      const wanted = pick([{ add_labels: ids }, { add_labels: ids }, { remove_labels: ids }])
      await ask(pick([elin, maja, nils]), 'update_item', { ...which, ...wanted })
    },
    async () =>
      ask(pick([elin, maja]), 'add_items', { list_id, items: [{ name: pick(['Mjölk', 'Te', 'Ost']) }] }),
    async () => {
      const list = await listNow()
      const item_id = await itemOn(list)
      if (item_id === undefined) return
      const which = { list_id: list, item_id, change: await late(list) }
      const who = pick([elin, elin, maja, nils])
      await pick([
        () => ask(who, 'tick_item', which),
        () => ask(who, 'untick_item', which),
        () => ask(who, 'put_off_item', which),
        () => ask(who, 'bring_back_item', which),
        () => ask(who, 'remove_item', which),
        () => ask(who, 'add_comment', { item_id, text: 'Hej', change: which.change }),
        () => ask(who, 'resolve_kept', { item_id, keep: pick([true, false]) }),
        () => ask(who, 'clear_ticked', { list_id: list }),
      ])()
    },
    async () => {
      const list = await listNow()
      const [item_id, other_id] = [await itemOn(list), await itemOn(list)]
      if (item_id === undefined || other_id === undefined) return
      const in_pantry_too = random(2) === 0
      await ask(pick([elin, maja, nils]), 'merge_items', { list_id: list, item_id, other_id, in_pantry_too })
    },
    async () => ask(pick([elin, nils]), 'update_list', { list_id: await listNow(), lang: pick(listLangs) }),
    async () => ask(pick([elin, maja]), 'delete_list', { list_id }),
    async () => ask(elin, 'restore_list', { list_id }),
    async () => ask(elin, 'set_list_household', { list_id, household_id: pick([household_id, other, null]) }),
    async () => ask(elin, 'remove_guest', { list_id, account_id: nils.id }),
    async () => joins(nils, { list_id }),
    async () => ask(elin, 'remove_member', { household_id, account_id: maja.id }),
    async () => joins(maja, { household_id }),
    async () => ask(elin, 'create_list', { name: 'Ny', household_id: pick([household_id, other]) }),
    async () => ask(elin, 'add_comment', { thing_id: pick(['thing-0', 'thing-1']), text: 'Hej' }),
    async () => ask(maja, 'update_connected_app', { app_id: picking.id, ...reach() }),
    async () => ask(elin, 'update_connected_app', { app_id: having.id, ...reach() }),
  ]

  const usual = [...actions, actions[0], actions[1], actions[1], actions[1]]
  const meals = [plansMeals, plansMeals, plansMeals, plansMeals, maySend, maySend]
  const all = [...usual, inPantry, inPantry, inPantry, putsAway, putsAway, ...meals]
  for (let step = 0; step < 60; step += 1) {
    await pick(all.filter((one) => one !== undefined))().catch((failure: unknown) => {
      if (typeof failure !== 'object' || failure === null || !('refusal' in failure)) throw failure
    })
    if (random(3) === 0) await pick(followers).follow(1 + random(6))
  }
  await ask(maja, 'update_connected_app', { app_id: picking.id, rights })
  await ask(elin, 'update_connected_app', { app_id: having.id, rights })

  return { followers }
}

it('gives everyone who follows the changes the same as reading everything again', async () => {
  for (let seed = 1; seed <= 10; seed += 1) {
    const { followers } = await play(seed * 7919)
    for (const [at, one] of followers.entries()) {
      await one.follow(3)
      expect([seed, at, one.held()]).toEqual([seed, at, await one.fresh()])
    }
  }
}, 60_000)
