import type { Deed } from '@grotti/shared'

import { nameKey } from '@grotti/shared'
import { eq } from 'drizzle-orm'

import type { Deps } from '../deps.ts'
import type { Someone } from './people.ts'

import {
  comment,
  household,
  invite,
  item,
  itemPart,
  itemTick,
  list,
  member,
  passkey,
  place,
  section,
  stock,
  thing,
  thingName,
} from '../db/schema.ts'
import { authorOf } from '../services/authors.ts'
import { logChange } from '../services/changes.ts'
import { mintToken, newId } from '../tokens.ts'
import { makeList, makePerson } from './people.ts'

const MINUTE = 60 * 1000

const DAY = 24 * 60 * MINUTE

const sectionNames = [
  'Frukt och grönt',
  'Mejeri och ägg',
  'Skafferivaror',
  'Fryst',
  'Städ och papper',
] as const

type SectionName = (typeof sectionNames)[number]

const rooms = {
  Kitchen: ['Fridge', 'Larder', 'Spice rack'],
  Cellar: ['Cellar shelf', 'Freezer', 'Root cellar'],
} as const

type PlaceName = (typeof rooms)[keyof typeof rooms][number]

interface Said {
  by: Someone
  days?: number
  text: string
}

interface Kept {
  name: string
  section: SectionName
  other_names?: string[]
  always_at_home?: true
  skips_pantry?: true
  grams_per_dl?: number
  at?: Partial<Record<PlaceName, 'plenty' | 'some' | 'out' | readonly [amount: number, unit: string | null]>>
  spots?: Partial<Record<PlaceName, string>>
  by?: Someone
  days?: number
  said?: Said[]
}

interface Part {
  by: Someone
  amount?: number
  unit?: string
  recipe?: string
}

interface Wanted {
  name: string
  parts: Part[]
  minutes?: number
  ticked?: { by: Someone; minutes: number }
  said?: Said[]
}

export interface Ekbacken {
  people: Record<'elin' | 'olle' | 'maja' | 'gun' | 'nils', Someone>
  households: { ekbacken: string; sommarstugan: string }
  lists: Record<
    'veckohandling' | 'byggvaror' | 'nyarsmiddag' | 'presenter' | 'handla_till_stugan' | 'baten_i_var',
    string
  >
  invitation: string
}

export const seedEkbacken = (deps: Pick<Deps, 'db' | 'now'>): Ekbacken => {
  const { db } = deps
  const now = deps.now().getTime()
  const ago = (time: number) => new Date(now - time).toISOString()

  const elin = makePerson(deps, 'Elin Ek', 'superadmin')
  const olle = makePerson(deps, 'Olle Ek', 'admin')
  const maja = makePerson(deps, 'Maja Ek')
  const gun = makePerson(deps, 'Greta Lindh')
  const nils = makePerson(deps, 'Nils Berg')

  for (const [who, name, days] of [
    [elin, 'Pixel 8', 0],
    [elin, 'MacBook Air', 6],
    [olle, 'iPhone', 0],
    [maja, 'Galaxy S24', 2],
    [gun, 'iPad', 1],
    [nils, 'ThinkPad', 12],
  ] as const) {
    const id = newId()
    db.insert(passkey)
      .values({
        id,
        account_id: who.id,
        credential_id: id,
        rp_id: 'localhost',
        public_key: 'made-up',
        name,
        created_at: ago(200 * DAY),
        last_used_at: ago(days * DAY + 40 * MINUTE),
      })
      .run()
  }

  const authorId = (someone: Someone) => authorOf(db, { viewer: someone.viewer(), acting_for: null }).id

  const startHousehold = (name: string, people: { who: Someone; role: 'runs' | 'member' }[]) => {
    const id = newId()
    db.insert(household)
      .values({ id, name, created_at: ago(300 * DAY) })
      .run()
    for (const { who, role } of people) {
      db.insert(member)
        .values({ household_id: id, account_id: who.id, role, joined_at: ago(300 * DAY) })
        .run()
    }
    const sections = sectionNames.map((section_name, position) => {
      const section_id = newId()
      db.insert(section).values({ id: section_id, household_id: id, name: section_name, position }).run()

      return [section_name, section_id] as const
    })

    return { id, sections: new Map<string, string>(sections) }
  }

  const ekbacken = startHousehold('Ekbacken', [
    { who: elin, role: 'runs' },
    { who: olle, role: 'runs' },
    { who: maja, role: 'member' },
    { who: gun, role: 'member' },
  ])
  const sommarstugan = startHousehold('Summer cabin', [
    { who: gun, role: 'runs' },
    { who: elin, role: 'member' },
    { who: nils, role: 'member' },
  ])

  const places = new Map<string, string>(
    Object.entries(rooms)
      .flatMap(([room, names]) => names.map((name) => ({ room, name })))
      .map(({ room, name }, position) => {
        const id = newId()
        db.insert(place).values({ id, household_id: ekbacken.id, name, room, position }).run()

        return [name, id]
      }),
  )

  const say = (on: { item_id: string } | { thing_id: string }, { by, days = 0, text }: Said, seq: number) =>
    db
      .insert(comment)
      .values({ id: newId(), ...on, seq, by: authorId(by), at: ago(days * DAY), text })
      .run()

  const keep = (wanted: Kept) => {
    const { by = olle, days = 5, at = {}, spots = {}, said = [], other_names = [] } = wanted
    const spotIn = new Map<string, string>(Object.entries(spots))
    const id = newId()
    const seq = logChange(db, {
      at: ago(days * DAY),
      made_at: ago(days * DAY),
      by: authorId(by),
      kind: 'thing',
      object_id: id,
      household_id: ekbacken.id,
      did: 'added',
    })
    db.insert(thing)
      .values({
        id,
        seq,
        household_id: ekbacken.id,
        name: wanted.name,
        name_key: nameKey(wanted.name),
        section_id: ekbacken.sections.get(wanted.section),
        always_at_home: wanted.always_at_home,
        skips_pantry: wanted.skips_pantry,
        grams_per_dl: wanted.grams_per_dl,
        written: {},
      })
      .run()
    for (const [position, name] of other_names.entries()) {
      db.insert(thingName)
        .values({ thing_id: id, name, name_key: nameKey(name), position })
        .run()
    }
    for (const [name, held] of Object.entries(at)) {
      const counted =
        typeof held === 'string'
          ? { level: held }
          : { level: 'some' as const, amount: held[0], unit: held[1] }
      db.insert(stock)
        .values({
          id: newId(),
          thing_id: id,
          place_id: places.get(name),
          ...counted,
          spot: spotIn.get(name) ?? '',
          counted_by: authorId(by),
          counted_at: ago(days * DAY),
        })
        .run()
    }
    for (const one of said) say({ thing_id: id }, { days, ...one }, seq)

    return id
  }

  const things: Kept[] = [
    { name: 'Eggs', section: 'Mejeri och ägg', at: { Fridge: [8, null] } },
    { name: 'Butter', section: 'Mejeri och ägg', at: { Fridge: [250, 'g'] } },
    { name: 'Milk', section: 'Mejeri och ägg', at: { Fridge: [3, 'dl'] }, days: 1 },
    { name: 'Mustard', section: 'Skafferivaror', at: { Fridge: 'some' } },
    {
      name: 'Pudding rice',
      section: 'Skafferivaror',
      other_names: ['short-grain rice'],
      grams_per_dl: 85,
      at: { Larder: [300, 'g'], 'Cellar shelf': [1, 'kg'] },
      spots: { 'Cellar shelf': 'A' },
      by: elin,
      days: 3,
      said: [{ by: olle, days: 15, text: 'Keep the one in the cellar closed until this one is empty.' }],
    },
    {
      name: 'Crushed tomatoes',
      section: 'Skafferivaror',
      at: { Larder: [2, 'burk'], 'Cellar shelf': [10, 'burk'] },
      spots: { 'Cellar shelf': 'B' },
      by: gun,
      days: 24,
    },
    { name: 'Almond flour', section: 'Skafferivaror', at: { Larder: [100, 'g'] }, days: 7 },
    { name: 'Rapeseed oil', section: 'Skafferivaror', at: { Larder: [5, 'dl'] } },
    { name: 'Baking powder', section: 'Skafferivaror', at: { Larder: [1, 'burk'] } },
    { name: 'Psyllium husk', section: 'Skafferivaror', at: { Larder: 'some' } },
    { name: 'Cinnamon sticks', section: 'Skafferivaror', at: { 'Spice rack': 'some' } },
    {
      name: 'Cardamom',
      section: 'Skafferivaror',
      at: { 'Spice rack': [1, 'burk'] },
      said: [{ by: gun, text: 'Whole, not ground' }],
    },
    { name: 'Cloves', section: 'Skafferivaror', at: { 'Spice rack': 'some' } },
    { name: 'Bay leaves', section: 'Skafferivaror', at: { 'Spice rack': 'some' } },
    {
      name: 'Wheat flour',
      section: 'Skafferivaror',
      at: { 'Cellar shelf': [4, 'kg'] },
      spots: { 'Cellar shelf': 'A' },
      grams_per_dl: 60,
    },
    { name: 'Lingonberries', section: 'Fryst', at: { Freezer: [2, 'kg'] } },
    { name: 'Peas', section: 'Fryst', at: { Freezer: [500, 'g'] } },
    { name: 'Cinnamon buns', section: 'Fryst', at: { Freezer: [12, null] }, by: maja },
    {
      name: 'Potatoes',
      section: 'Frukt och grönt',
      at: { 'Root cellar': [10, 'kg'] },
      said: [{ by: olle, text: 'Eat the small ones first' }],
    },
    { name: 'Carrots', section: 'Frukt och grönt', at: { 'Root cellar': [3, 'kg'] } },
    { name: 'Water', section: 'Skafferivaror', always_at_home: true },
    { name: 'Salt', section: 'Skafferivaror', always_at_home: true },
    { name: 'Black pepper', section: 'Skafferivaror', always_at_home: true },
    { name: 'Yellow onions', section: 'Frukt och grönt', at: { 'Root cellar': 'out' } },
    { name: 'Apples', section: 'Frukt och grönt' },
    { name: 'Dill', section: 'Frukt och grönt' },
    { name: 'Bananas', section: 'Frukt och grönt' },
    { name: 'Whipping cream', section: 'Mejeri och ägg' },
    { name: 'Vanilla powder', section: 'Skafferivaror' },
    { name: 'Coffee', section: 'Skafferivaror', at: { Larder: 'out' } },
    { name: 'Dish soap', section: 'Städ och papper', skips_pantry: true },
    { name: 'Toilet paper', section: 'Städ och papper', skips_pantry: true },
  ]
  const kept = new Map(
    things.map((one) => [one.name, { id: keep(one), section_id: ekbacken.sections.get(one.section) }]),
  )

  const addPart = (item_id: string, part: Part, seq: number, minutes: number) =>
    db
      .insert(itemPart)
      .values({
        id: newId(),
        item_id,
        seq,
        kind: part.recipe === undefined ? 'added' : 'recipe',
        by: authorId(part.by),
        at: ago(minutes * MINUTE),
        amount: part.amount,
        unit: part.unit,
        label: part.recipe,
      })
      .run()

  const fill = (list_id: string, wanted: Wanted[]) => {
    const household_id = db
      .select()
      .from(list)
      .all()
      .find((one) => one.id === list_id)?.household_id
    for (const { name, parts, minutes = 120, ticked, said = [] } of wanted) {
      const [first] = parts
      if (first === undefined) throw new Error(`${name} has no parts`)
      const id = newId()
      const known = household_id === ekbacken.id ? kept.get(name) : undefined
      const log = (by: Someone, time: number, did: Deed) =>
        logChange(db, {
          at: ago(time),
          made_at: ago(time),
          by: authorId(by),
          kind: 'item',
          object_id: id,
          list_id,
          household_id,
          did,
        })
      const added = log(first.by, minutes * MINUTE, 'added')
      const seqs = [
        added,
        ...said.map((one) => log(one.by, (one.days ?? 0) * DAY, 'commented')),
        ...(ticked === undefined ? [] : [log(ticked.by, ticked.minutes * MINUTE, 'ticked')]),
      ]
      const seq = seqs.at(-1) ?? added
      db.insert(item)
        .values({
          id,
          list_id,
          seq,
          name,
          name_key: nameKey(name),
          thing_id: known?.id,
          section_id: known?.section_id,
          added_by: authorId(first.by),
          added_at: ago(minutes * MINUTE),
          written: {},
        })
        .run()
      for (const part of parts) addPart(id, part, added, minutes)
      for (const [index, one] of said.entries()) say({ item_id: id }, one, seqs[index + 1] ?? added)
      if (ticked !== undefined) {
        db.insert(itemTick)
          .values({ item_id: id, by: authorId(ticked.by), at: ago(ticked.minutes * MINUTE), seq })
          .run()
      }
    }
  }

  const makeListFor = (name: string, maker: Someone, household_id?: string, guests?: Someone[]) => {
    const id = makeList(deps, { name, maker, household_id, guests })
    const seq = logChange(db, {
      at: ago(30 * DAY),
      made_at: ago(30 * DAY),
      by: authorId(maker),
      kind: 'list',
      object_id: id,
      list_id: id,
      household_id,
    })
    db.update(list).set({ seq }).where(eq(list.id, id)).run()

    return id
  }

  const lists = {
    veckohandling: makeListFor('Weekly shop', elin, ekbacken.id, [nils]),
    byggvaror: makeListFor('Hardware store', olle, ekbacken.id),
    nyarsmiddag: makeListFor('New Year dinner', olle, ekbacken.id),
    presenter: makeListFor('Presents', elin),
    handla_till_stugan: makeListFor('Cabin groceries', gun, sommarstugan.id),
    baten_i_var: makeListFor('Boat in spring', nils, sommarstugan.id),
  }

  const porridge = 'Slow cooker rice porridge'
  const scones = 'Gluten-free almond scones'
  fill(lists.veckohandling, [
    { name: 'Yellow onions', parts: [{ by: elin, amount: 1, unit: 'kg' }] },
    { name: 'Apples', parts: [{ by: maja, amount: 6 }] },
    { name: 'Dill', parts: [{ by: gun }], said: [{ by: gun, text: 'Fresh, not frozen.' }] },
    {
      name: 'Milk',
      parts: [
        { by: elin, amount: 7, unit: 'dl', recipe: porridge },
        { by: olle, amount: 1, unit: 'l' },
      ],
    },
    { name: 'Whipping cream', parts: [{ by: elin, amount: 5, unit: 'dl' }] },
    { name: 'Almond flour', parts: [{ by: elin, amount: 58, unit: 'g', recipe: scones }] },
    { name: 'Vanilla powder', parts: [{ by: elin, amount: 1, unit: 'krm', recipe: scones }] },
    { name: 'Dish soap', parts: [{ by: olle }] },
    { name: 'Toilet paper', parts: [{ by: olle, amount: 1, unit: 'pkt' }] },
    { name: 'Bananas', parts: [{ by: maja, amount: 6 }], ticked: { by: olle, minutes: 4 } },
    { name: 'Coffee', parts: [{ by: gun, amount: 2, unit: 'pkt' }], ticked: { by: olle, minutes: 2 } },
  ])
  fill(lists.byggvaror, [
    { name: 'Screws 5x80', parts: [{ by: olle, amount: 1, unit: 'pkt' }], minutes: 3000 },
    { name: 'Decking oil', parts: [{ by: olle, amount: 5, unit: 'l' }], minutes: 3000 },
    { name: 'Sandpaper', parts: [{ by: elin }], minutes: 2900 },
  ])
  fill(lists.nyarsmiddag, [
    { name: 'Butter', parts: [{ by: olle, amount: 500, unit: 'g' }] },
    { name: 'Eggs', parts: [{ by: olle, amount: 12 }] },
    { name: 'Beef tenderloin', parts: [{ by: olle, amount: 1.5, unit: 'kg' }] },
    { name: 'Sparkling wine', parts: [{ by: elin, amount: 3, unit: 'flaska' }] },
  ])
  fill(lists.presenter, [
    { name: 'Book for Maja', parts: [{ by: elin }] },
    { name: 'Wool socks', parts: [{ by: elin, amount: 2, unit: 'par' }] },
  ])
  fill(lists.handla_till_stugan, [
    { name: 'Lighter fluid', parts: [{ by: nils }] },
    { name: 'Coffee', parts: [{ by: gun, amount: 1, unit: 'pkt' }] },
  ])
  fill(lists.baten_i_var, [{ name: 'Antifouling paint', parts: [{ by: nils, amount: 2.5, unit: 'l' }] }])

  const { token, token_hash } = mintToken()
  db.insert(invite)
    .values({
      id: newId(),
      token_hash,
      to: 'list',
      list_id: lists.nyarsmiddag,
      email: 'ida@example.org',
      made_by: olle.id,
      created_at: ago(DAY),
      expires_at: ago(-6 * DAY),
    })
    .run()

  return {
    people: { elin, olle, maja, gun, nils },
    households: { ekbacken: ekbacken.id, sommarstugan: sommarstugan.id },
    lists,
    invitation: token,
  }
}
