import { describe, expect, it } from 'vitest'

import type { Author, Item, Thing } from '../types.ts'
import type { AtHomeForItem, ItemChange, ItemDeed, Made, ThingDeed } from './index.ts'

import itemCases from '../../../../merge-cases/items.json' with { type: 'json' }
import joinedCases from '../../../../merge-cases/joined.json' with { type: 'json' }
import putAwayCases from '../../../../merge-cases/put-away.json' with { type: 'json' }
import sameThingCases from '../../../../merge-cases/same-thing.json' with { type: 'json' }
import thingCases from '../../../../merge-cases/things.json' with { type: 'json' }
import { langs } from '../lang.ts'
import { isSamePerson } from '../people.ts'
import { ItemSchema, stockLevels, ThingSchema } from '../schemas/index.ts'
import {
  isPutAwayAlready,
  joinedParts,
  mergeItem,
  mergeThing,
  newThing,
  thingToAddTo,
  thingToPutIn,
  toBuyOfBoth,
  withTotals,
} from './index.ts'
import {
  ItemCasesSchema,
  JoinedCasesSchema,
  PutAwayCasesSchema,
  SameThingCasesSchema,
  ThingCasesSchema,
} from './testing.ts'

const LIST = 'list'
const NOTHING_AT_HOME = { stock: [], grams_per_dl: null }

const timeOf = (minute: number): string => new Date(Date.UTC(2026, 11, 27, 12, minute)).toISOString()

const personOf = (people: Record<string, Author>, name: string): Author => {
  const found = people[name]
  if (found === undefined) throw new Error(`There is no ${name}`)

  return found
}

const withItem = (
  items: readonly Item[],
  made: Made,
  change: ItemChange,
  home: AtHomeForItem | null = NOTHING_AT_HOME,
): Item[] => {
  const merged = mergeItem(items, made, change)
  if (merged === null) return [...items]

  return [...items.filter(({ id }) => id !== merged.id), withTotals(merged, home)]
}

describe('the cases for items', () => {
  const { people, cases } = ItemCasesSchema.parse(itemCases)

  it.each(cases)('$about', ({ sees_pantry, changes, items: expected }) => {
    const home = sees_pantry === false ? null : NOTHING_AT_HOME
    const items = changes.reduce<Item[]>((all, { seq, seen, by, at, item_id, deed }) => {
      const made = { seq, seen, by: personOf(people, by), at }

      return deed.did === 'added'
        ? withItem(all, made, { list_id: LIST, deed }, home)
        : withItem(all, made, { list_id: LIST, item_id: item_id ?? '', deed }, home)
    }, [])

    for (const item of items) expect(ItemSchema.strict().parse(item)).toEqual(item)
    expect(Object.fromEntries(items.map((item) => [item.id, item]))).toMatchObject(expected)
    expect(items.map(({ id }) => id).toSorted()).toEqual(Object.keys(expected).toSorted())
  })
})

describe('the cases for things', () => {
  const { people, cases } = ThingCasesSchema.parse(thingCases)
  const created = { seq: 1, seen: 0, by: personOf(people, 'anna'), at: timeOf(0) }

  it.each(cases)('$about', ({ changes, thing: expected }) => {
    const thing = changes.reduce(
      (one, { seq, seen, by, at, deed }) =>
        mergeThing(one, { seq, seen, by: personOf(people, by), at }, deed),
      newThing('household', created, { id: 'rice', name: 'Grötris' }),
    )

    expect(ThingSchema.strict().parse(thing)).toEqual(thing)
    expect(thing).toMatchObject(expected)
  })
})

describe('the cases for which thing is the same', () => {
  const { people, adding, putting_away } = SameThingCasesSchema.parse(sameThingCases)
  type MadeHere = Omit<Made, 'by'> & { by: string }
  const madeBy = ({ seq, seen, by, at }: MadeHere): Made => ({ seq, seen, by: personOf(people, by), at })
  const thingsIn = (things: (typeof adding)[number]['things']): Thing[] =>
    Object.entries(things).map(([id, { also_ids = [], removed, ...named }]) => ({
      ...newThing(
        'household',
        { ...madeBy({ seq: 1, seen: 0, by: 'anna', at: timeOf(0) }) },
        { id, ...named },
      ),
      also_ids,
      removed: removed === undefined ? null : { ...madeBy(removed), did: 'removed', place_id: null },
    }))

  it.each(adding)('adding: $about', ({ things, added: { id, name, ...details }, same, ...made }) => {
    const found = thingToAddTo(thingsIn(things), madeBy(made), { id, name, details })

    expect(found?.id ?? null).toBe(same)
  })

  it.each(putting_away)('putting away: $about', ({ things, item, same, ...made }) => {
    expect(thingToPutIn(thingsIn(things), madeBy(made), item)?.id ?? null).toBe(same)
  })
})

const milk = (): Item => {
  const made = { seq: 1, seen: 0, by: account('anna'), at: timeOf(0) }
  const [bought] = withItem([], made, {
    list_id: LIST,
    deed: {
      did: 'added',
      id: 'milk',
      name: 'Mjölk',
      thing_id: null,
      section_id: null,
      part: { id: 'part', kind: 'added', amount: null, unit: null, label: null, url: null },
    },
  })
  if (bought === undefined) throw new Error('There is no item')

  return bought
}
describe('the cases for two rows that become one', () => {
  const made: Made = { seq: 1, seen: 0, by: account('anna'), at: timeOf(0) }

  it.each(JoinedCasesSchema.parse(joinedCases))('$about', ({ at_home, parts, to_buy, ...rows }) => {
    const home: AtHomeForItem = {
      stock: [{ level: at_home.length === 0 ? 'out' : 'some', amounts: at_home }],
      grams_per_dl: null,
    }
    const rowOf = (id: 'one' | 'other'): Item => {
      const [item] = withItem([], made, {
        list_id: LIST,
        deed: {
          did: 'added',
          id,
          name: id,
          thing_id: null,
          section_id: null,
          part: { id: 'part', kind: 'added', amount: null, unit: null, label: null, url: null },
        },
      })
      if (item === undefined) throw new Error('There is no item')
      const own = rows[id].map((part) => ({
        ...part,
        seq: 1,
        by: made.by,
        at: made.at,
        label: null,
        url: null,
      }))

      return withTotals({ ...item, parts: own }, home)
    }
    const [one, other] = [rowOf('one'), rowOf('other')]

    const joined = joinedParts(one, other).map(({ id, kind, amount, unit }) =>
      [id, kind, amount, unit].filter((text) => text !== null).join(' '),
    )
    expect(joined).toEqual(parts)
    expect(toBuyOfBoth(one, other, home)).toEqual(to_buy)
  })
})

describe('the cases for what is put away already', () => {
  const by = account('anna')
  const bought = milk()

  it.each(PutAwayCasesSchema.parse(putAwayCases))(
    '$about',
    ({ removals, ticks, at, seen, off_the_list, already }) => {
      const all = removals.map((one) => ({ ...one, seen: 1, by, place_id: null }))
      const item: Item = {
        ...bought,
        removals: all,
        removed: off_the_list ? (all.at(-1) ?? null) : null,
        ticks: ticks.map((tick) => ({ seq: 2, by, at: tick })),
      }

      expect(isPutAwayAlready(item, { at, seen })).toBe(already)
    },
  )
})

it('forgets what an item is called in the language of its list when it gets another name', () => {
  const item = { ...milk(), name_here: 'Milk' }
  const after = (deed: ItemDeed) =>
    mergeItem(
      [item],
      { seq: 2, seen: 1, by: account('olle'), at: timeOf(1) },
      { list_id: LIST, item_id: 'milk', deed },
    )

  expect(after({ did: 'ticked' })).toHaveProperty('name_here', 'Milk')
  expect(after({ did: 'details', name: 'Oat milk' })).not.toHaveProperty('name_here')
})

const TIME_LIMIT = 30_000

const randomOf = (seed: number) => {
  let state = seed
  const upTo = (limit: number): number => {
    state = (state * 48_271) % 2_147_483_647

    return state % limit
  }
  const oneOf = <One>(all: readonly [One, ...One[]]): One => all[upTo(all.length)] ?? all[0]

  return { upTo, oneOf }
}

type Random = ReturnType<typeof randomOf>

const account = (id: string, account_id: string | null = id, through: string | null = null): Author => ({
  id,
  name: id,
  kind: account_id === null ? 'outside_person' : 'person',
  account_id,
  through,
})

const people: [Author, ...Author[]] = [
  account('anna'),
  account('olle'),
  account('maja'),
  account('ada', null, 'Sage Burner'),
  account('bo', null, 'Sage Burner'),
]

interface Wish<Deed> {
  by: Author
  at: string
  deed: Deed
}

const mixed = <Deed>(random: Random, queues: readonly (readonly Wish<Deed>[])[]): Wish<Deed>[] => {
  const waiting = queues.map((queue) => [...queue])
  const all: Wish<Deed>[] = []
  while (waiting.some((queue) => queue.length > 0)) {
    const next = waiting[random.upTo(waiting.length)]?.shift()
    if (next !== undefined) all.push(next)
  }

  return all
}

const wishes = <Deed>(random: Random, deedOf: (id: string) => Deed): Wish<Deed>[][] =>
  people.slice(0, 2 + random.upTo(people.length - 1)).map((by) =>
    Array.from({ length: 1 + random.upTo(3) }, () => 20 + random.upTo(12))
      .toSorted((one, other) => one - other)
      .map((minute, at) => ({ by, at: timeOf(minute), deed: deedOf(`${by.id}-${at}`) })),
  )

const withoutNumbers = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (key, held: unknown) => (key === 'seq' ? undefined : held)))

const described = (orders: Wish<unknown>[][]): string =>
  orders
    .map((order) =>
      order.map(({ by, at, deed }) => `${by.id} ${at.slice(14, 16)} ${JSON.stringify(deed)}`).join('\n'),
    )
    .join('\n\n')

const units = [null, 'dl', 'l', 'pkt'] as const

const itemDeed = (random: Random, id: string): ItemChange['deed'] => {
  const amount = random.oneOf([null, 1, 2, 5])
  const unit = amount === null ? null : random.oneOf(units)
  const plain = ['ticked', 'unticked', 'kept', 'removed', 'cleared', 'put_away'] as const
  const deeds: [ItemChange['deed'], ...ItemDeed[]] = [
    {
      did: 'added',
      id: `item-${id}`,
      name: 'Mjölk',
      thing_id: null,
      section_id: null,
      part: {
        id: `part-${id}`,
        kind: random.oneOf(['added', 'recipe', 'need']),
        amount,
        unit,
        label: null,
        url: null,
      },
    },
    { did: 'amount', part_id: `part-${id}`, amount, unit },
    { did: 'details', name: random.oneOf(['Mjölk', 'mjölk ', ' MJÖLK']) },
    { did: 'details', section_id: random.oneOf([null, 'dairy', 'cold']) },
    { did: 'commented', comment_id: `comment-${id}`, text: id },
    {
      did: 'needs',
      parts: [
        {
          id: `need-${id}`,
          seq: 1,
          kind: 'need',
          by: account('ada', null, 'Sage Burner'),
          at: timeOf(10),
          amount,
          unit,
          label: id,
          url: null,
        },
      ],
      drops: [],
      needs_more: true,
    },
    { did: 'needs', parts: [], drops: ['part-first'], needs_more: false },
    { did: random.oneOf(plain) },
    { did: 'removed' },
    { did: 'ticked' },
    { did: random.oneOf(['put_off', 'brought_back']) },
    { did: 'put_off' },
  ]

  return random.oneOf(deeds)
}

const takesAway = (did: string): boolean => ['removed', 'cleared', 'put_away'].includes(did)

const withoutAddingAgain = (queue: Wish<ItemChange['deed']>[]): Wish<ItemChange['deed']>[] =>
  queue.filter(
    ({ deed }, at) =>
      deed.did !== 'added' || !queue.slice(0, at).some((earlier) => takesAway(earlier.deed.did)),
  )

const itemMade = (list: Item[], seen: number, seq: number, { by, at, deed }: Wish<ItemChange['deed']>) =>
  withItem(
    list,
    { seq, seen, by, at },
    deed.did === 'added' ? { list_id: LIST, deed } : { list_id: LIST, item_id: 'item-first', deed },
  )

const first: Wish<ItemChange['deed']> = {
  by: account('anna'),
  at: timeOf(0),
  deed: {
    did: 'added',
    id: 'item-first',
    name: 'Mjölk',
    thing_id: null,
    section_id: null,
    part: { id: 'part-first', kind: 'added', amount: 1, unit: 'l', label: null, url: null },
  },
}

const itemStarts: [Wish<ItemChange['deed']>[], ...Wish<ItemChange['deed']>[][]] = [
  [first],
  [first, { by: account('olle'), at: timeOf(2), deed: { did: 'ticked' } }],
  [
    first,
    { by: account('olle'), at: timeOf(2), deed: { did: 'commented', comment_id: 'c', text: 'Hej' } },
    { by: account('maja'), at: timeOf(3), deed: { did: 'removed' } },
  ],
]

const thingDeed = (random: Random, id: string): ThingDeed => {
  const amount = random.oneOf([null, 1, 2, 5])
  const unit = amount === null ? null : random.oneOf(units)
  const place_id = random.oneOf([null, 'shelf', 'freezer'])
  const spot = random.oneOf([undefined, 'R1', 'R2'])
  const deeds: [ThingDeed, ...ThingDeed[]] = [
    { did: 'details', details: { name: random.oneOf(['Grötris', 'grötris ', ' GRÖTRIS']), note: id } },
    { did: 'details', details: { grams_per_dl: random.oneOf([null, 60, 90]) } },
    {
      did: 'details',
      details: {
        lang_names: [{ lang: random.oneOf(langs), name: random.oneOf(['', 'Ris', 'ris', 'Rice']) }],
      },
    },
    {
      did: 'added',
      id: `thing-${id}`,
      name: 'Ris',
      details: { other_names: ['Rundkornigt ris'], skips_pantry: random.oneOf([true, false]) },
    },
    { did: 'counted', place_id, level: random.oneOf(stockLevels), amount, unit, spot },
    { did: 'put_away', place_id, added_id: `added-${id}`, amount, unit, spot },
    {
      did: 'moved',
      from_place_id: place_id,
      to_place_id: random.oneOf([null, 'shelf', 'freezer']),
      added_id: `moved-${id}`,
      amount: amount ?? 1,
      unit,
      spot,
    },
    { did: 'spot', place_id, spot: random.oneOf(['', 'R1', 'R2']) },
    { did: 'used_up', place_id },
    { did: random.oneOf(['used_up', 'kept_there']), place_id },
    { did: 'commented', comment_id: `comment-${id}`, text: id },
    { did: random.oneOf(['kept', 'removed', 'restored']) },
  ]

  return random.oneOf(deeds)
}

const thingStarts: [Wish<ThingDeed>[], ...Wish<ThingDeed>[][]] = [
  [],
  [
    {
      by: account('olle'),
      at: timeOf(2),
      deed: { did: 'counted', place_id: 'shelf', level: 'some', amount: 3, unit: 'dl' },
    },
  ],
  [
    {
      by: account('olle'),
      at: timeOf(2),
      deed: { did: 'put_away', place_id: 'shelf', added_id: 'first', amount: 3, unit: 'dl' },
    },
    { by: account('maja'), at: timeOf(3), deed: { did: 'used_up', place_id: 'shelf' } },
  ],
]

const thingMade = (thing: Thing, seen: number, seq: number, { by, at, deed }: Wish<ThingDeed>) =>
  mergeThing(thing, { seq, seen, by, at }, deed)

describe('changes made without knowing of each other', () => {
  it('give the same item in whatever order they come', { timeout: TIME_LIMIT }, () => {
    const random = randomOf(1)

    for (let time = 0; time < 3000; time += 1) {
      const start = random.oneOf(itemStarts)
      const before = start.reduce<Item[]>(
        (list, wish, at) => itemMade(list, wish.deed.did === 'removed' ? 1 : at, at + 1, wish),
        [],
      )
      const queues = wishes(random, (id) => itemDeed(random, id)).map(withoutAddingAgain)
      const play = (order: Wish<ItemChange['deed']>[]) =>
        withoutNumbers(
          order.reduce((list, wish, at) => itemMade(list, start.length, start.length + at + 1, wish), before),
        )
      const orders = Array.from({ length: 4 }, () => mixed(random, queues))
      const [one, ...others] = orders.map(play)

      for (const other of others) expect(other, described(orders)).toEqual(one)
    }
  })

  it('give the same thing in whatever order they come', { timeout: TIME_LIMIT }, () => {
    const random = randomOf(2)

    for (let time = 0; time < 3000; time += 1) {
      const start = random.oneOf(thingStarts)
      const before = start.reduce(
        (thing, wish, at) => thingMade(thing, 1, at + 2, wish),
        newThing(
          'household',
          { seq: 1, seen: 0, by: account('anna'), at: timeOf(0) },
          { id: 'rice', name: 'Grötris' },
        ),
      )
      const queues = wishes(random, (id) => thingDeed(random, id))
      const base = start.length + 1
      const play = (order: Wish<ThingDeed>[]) =>
        withoutNumbers(order.reduce((thing, wish, at) => thingMade(thing, base, base + at + 1, wish), before))
      const orders = Array.from({ length: 4 }, () => mixed(random, queues))
      const [one, ...others] = orders.map(play)

      for (const other of others) expect(other, described(orders)).toEqual(one)
    }
  })
})

const deedInShelf = (random: Random, added_id: string): ThingDeed => {
  const place_id = 'shelf'
  const amount = 1 + random.upTo(9)

  return random.oneOf<ThingDeed>([
    { did: 'put_away', place_id, added_id, amount, unit: 'dl' },
    { did: 'counted', place_id, level: 'some', amount: amount * 10, unit: 'dl' },
    { did: 'used_up', place_id },
    { did: 'used_up', place_id },
  ])
}

const changedByMany = (random: Random): { thing: Thing; seen: number; told: string } => {
  const last = new Map<string, number>()
  const seqs = Array.from({ length: 3 + random.upTo(4) }, (_, at) => at + 2)
  const made = seqs.map((seq) => {
    const by = random.oneOf(people)
    const seen = 1 + random.upTo(seq - 1)
    const minute = Math.max(last.get(by.id) ?? 0, 5 * seen) + 1 + random.upTo(12)
    last.set(by.id, minute)

    return { seq, seen, by, at: timeOf(minute), deed: deedInShelf(random, `added-${seq}`) }
  })
  const start = { seq: 1, seen: 0, by: account('anna'), at: timeOf(0) }

  return {
    thing: made.reduce(
      (thing, { deed, ...one }) => mergeThing(thing, one, deed),
      newThing('household', start, { id: 'rice', name: 'Grötris' }),
    ),
    seen: seqs.length + 1,
    told: made
      .map(({ by, seq, seen, at, deed }) => `${seq} ${by.id} ${at} seen ${seen} ${JSON.stringify(deed)}`)
      .join('\n'),
  }
}

const inAll = ({ stock }: Thing): number =>
  stock.flatMap(({ amounts }) => amounts).reduce((sum, { amount }) => sum + amount, 0)

it('changes only what it says, when it is made by someone who has seen everything', () => {
  const random = randomOf(4)
  const place_id = 'shelf'

  for (let time = 0; time < 5000; time += 1) {
    const { thing, seen, told } = changedByMany(random)
    const after = (deed: ThingDeed): Thing =>
      mergeThing(thing, { seq: seen + 1, seen, by: account('elin'), at: timeOf(200) }, deed)
    const there = inAll(thing)

    expect(
      inAll(after({ did: 'put_away', place_id, added_id: 'last', amount: 1000, unit: 'dl' })),
      told,
    ).toBe(there + 1000)
    expect(after({ did: 'used_up', place_id }), told).toMatchObject({ kept: null, stock: [{ level: 'out' }] })
    if (thing.kept !== null) expect(inAll(after({ did: 'kept_there', place_id })), told).toBe(there)
  }
})

interface Sent {
  made: Made
  change: ItemChange
}

interface Phone {
  by: Author
  copy: Item[]
  seen: number
  waiting: Omit<Sent['made'], 'seq'>[]
  changes: ItemChange[]
}

const byId = (items: readonly Item[]): Item[] => items.toSorted((one, other) => (one.id < other.id ? -1 : 1))

const viewOf = ({ copy, seen, waiting, changes }: Phone): Item[] =>
  changes.reduce((items, change, at) => {
    const made = waiting[at]

    return made === undefined ? items : withItem(items, { ...made, seq: seen + 1 + at }, change)
  }, copy)

const REMOVALS = ['removed', 'cleared', 'put_away']

const keepsNothing = (deed: ItemChange['deed']): boolean =>
  (deed.did === 'needs' && !deed.needs_more) || deed.did === 'put_off' || deed.did === 'brought_back'

const isByNeeds = ({ change: { deed } }: Sent): boolean =>
  deed.did === 'needs' || (deed.did === 'added' && deed.part.kind === 'need')

const isAboutItem =
  ({ id, also_ids }: Item) =>
  ({ change }: Sent): boolean =>
    [id, ...also_ids].includes(change.deed.did === 'added' ? change.deed.id : (change.item_id ?? ''))

describe('phones that are offline now and then', () => {
  const evening = (random: Random) => {
    const log: Sent[] = []
    let server: Item[] = []
    let minute = 0
    const phones = [...people, account('anna-app', 'anna', 'Claude')].map((by): Phone => ({
      by,
      copy: [],
      seen: 0,
      waiting: [],
      changes: [],
    }))

    const send = (phone: Phone) => {
      phone.changes.forEach((change, at) => {
        const waiting = phone.waiting[at]
        if (waiting === undefined) return

        const made = { ...waiting, seq: log.length + 1 }
        log.push({ made, change })
        server = withItem(server, made, change)
      })
      Object.assign(phone, { copy: server, seen: log.length, waiting: [], changes: [] })
    }

    const act = (phone: Phone) => {
      const item = viewOf(phone)
        .filter(({ removed }) => removed === null)
        .at(random.upTo(3))
      const id = `${phone.by.id}-${minute}`
      const deed = itemDeed(random, id)
      if (deed.did !== 'added' && item === undefined) return

      phone.waiting.push({ seen: phone.seen, by: phone.by, at: timeOf(minute) })
      phone.changes.push(
        deed.did === 'added'
          ? { list_id: LIST, deed: { ...deed, name: random.oneOf(['Mjölk', 'Smör', 'Ägg']) } }
          : { list_id: LIST, item_id: item?.id ?? '', deed },
      )
    }

    for (minute = 1; minute < 60; minute += 1) {
      const phone = phones[random.upTo(phones.length)]
      if (phone === undefined) continue

      act(phone)
      if (random.upTo(3) === 0) send(phone)
    }
    for (const phone of [...phones, ...phones]) send(phone)

    return { log, server, phones }
  }

  it('end up with the same list, and have lost nothing', { timeout: TIME_LIMIT }, () => {
    const random = randomOf(3)

    for (let time = 0; time < 200; time += 1) {
      const { log, server, phones } = evening(random)

      for (const { copy } of phones) expect(byId(copy)).toEqual(byId(server))

      const comments = log.flatMap(({ change: { deed } }) =>
        deed.did === 'commented' ? [deed.comment_id] : [],
      )
      expect(server.flatMap((item) => item.comments.map(({ id }) => id)).toSorted()).toEqual(
        comments.toSorted(),
      )

      for (const item of server.filter(({ removed }) => removed !== null)) {
        const changes = log.filter(isAboutItem(item)).filter(({ change }) => !keepsNothing(change.deed))
        const removals = changes.filter(({ change }) => REMOVALS.includes(change.deed.did))
        const wasKnown = removals.some(({ made: removal }) =>
          changes
            .filter(
              (one) => !removals.includes(one) && (isByNeeds(one) || !isSamePerson(one.made.by, removal.by)),
            )
            .every(({ made }) => made.seq <= removal.seen),
        )

        expect(wasKnown, JSON.stringify(changes, null, 1)).toBe(true)
      }
    }
  })
})
