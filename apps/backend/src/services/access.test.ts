import type { Right } from '@grotti/shared'

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { Someone } from '../testing/people.ts'

import { account, list, member } from '../db/schema.ts'
import { refusalIn } from '../refusal.ts'
import { testDeps } from '../testing/harness.ts'
import { makeApp, makeHousehold, makeList, makePerson } from '../testing/people.ts'
import {
  deletedLists,
  forgetLostLists,
  householdRun,
  householdSeen,
  householdsSeen,
  listManaged,
  listSeen,
  listsSeen,
  listToRestore,
  pantrySeen,
} from './access.ts'

const answerOf = (ask: () => unknown): string => {
  try {
    ask()

    return 'yes'
  } catch (failure) {
    return refusalIn(failure)?.error ?? 'failed'
  }
}

const ekbacken = () => {
  const deps = testDeps()
  const maker = makePerson(deps, 'Elin')
  const runner = makePerson(deps, 'Olle')
  const person = makePerson(deps, 'Maja')
  const guest = makePerson(deps, 'Nils')
  const stranger = makePerson(deps, 'Sten', 'superadmin')
  const household_id = makeHousehold(deps, { runs: [runner], members: [person, maker] })
  const list_id = makeList(deps, { maker, household_id, guests: [guest] })

  return { deps, db: deps.db, maker, runner, person, guest, stranger, household_id, list_id }
}

const everyone = ({ maker, runner, person, guest, stranger }: ReturnType<typeof ekbacken>) => ({
  maker,
  runner,
  person,
  guest,
  stranger,
})

const askAll = (house: ReturnType<typeof ekbacken>, ask: (someone: Someone) => unknown) =>
  Object.fromEntries(
    Object.entries(everyone(house)).map(([who, someone]) => [who, answerOf(() => ask(someone))]),
  )

describe('a list in a household', () => {
  it('is seen by the household and the guests, and by nobody else', () => {
    const house = ekbacken()

    expect(askAll(house, (someone) => listSeen(house.db, someone.viewer(), house.list_id))).toEqual({
      maker: 'yes',
      runner: 'yes',
      person: 'yes',
      guest: 'yes',
      stranger: 'not_found',
    })
  })

  it('says why each of them sees it', () => {
    const { db, list_id, maker, runner, guest } = ekbacken()

    expect([maker, runner, guest].map((someone) => listSeen(db, someone.viewer(), list_id).seen_as)).toEqual([
      'maker',
      'member',
      'guest',
    ])
  })

  it('is managed only by its maker', () => {
    const house = ekbacken()

    expect(askAll(house, (someone) => listManaged(house.db, someone.viewer(), house.list_id))).toEqual({
      maker: 'yes',
      runner: 'not_allowed',
      person: 'not_allowed',
      guest: 'not_allowed',
      stranger: 'not_found',
    })
  })

  it('goes to those who run the household when its maker has left', () => {
    const house = ekbacken()
    house.db.delete(member).where(eq(member.account_id, house.maker.id)).run()

    expect(askAll(house, (someone) => listManaged(house.db, someone.viewer(), house.list_id))).toEqual({
      maker: 'not_found',
      runner: 'yes',
      person: 'not_allowed',
      guest: 'not_allowed',
      stranger: 'not_found',
    })
  })

  it('is gone for everyone when it is deleted, and says so to those who saw it', () => {
    const house = ekbacken()
    house.db.update(list).set({ deleted_at: '2026-12-27T12:00:00.000Z' }).run()
    const { db, list_id } = house

    expect(askAll(house, (someone) => listSeen(db, someone.viewer(), list_id))).toEqual({
      maker: 'deleted',
      runner: 'deleted',
      person: 'deleted',
      guest: 'deleted',
      stranger: 'not_found',
    })
    expect(Object.values(everyone(house)).flatMap((someone) => listsSeen(db, someone.viewer()))).toEqual([])
  })

  it('is brought back only by its maker', () => {
    const house = ekbacken()
    house.db.update(list).set({ deleted_at: '2026-12-27T12:00:00.000Z' }).run()
    const { db, list_id } = house
    const offered = Object.entries(everyone(house)).filter(
      ([, someone]) => deletedLists(db, someone.viewer()).length > 0,
    )

    expect(askAll(house, (someone) => listToRestore(db, someone.viewer(), list_id))).toEqual({
      maker: 'yes',
      runner: 'not_allowed',
      person: 'not_allowed',
      guest: 'not_allowed',
      stranger: 'not_found',
    })
    expect(offered.map(([who]) => who)).toEqual(['maker'])
  })
})

describe('a list outside a household', () => {
  it('is seen by its maker and the guests', () => {
    const house = ekbacken()
    const list_id = makeList(house.deps, { maker: house.maker, guests: [house.guest] })

    expect(askAll(house, (someone) => listSeen(house.db, someone.viewer(), list_id))).toEqual({
      maker: 'yes',
      runner: 'not_found',
      person: 'not_found',
      guest: 'yes',
      stranger: 'not_found',
    })
  })
})

describe('a list whose maker has no account any more', () => {
  it('can be managed by the guests when it has no household', () => {
    const { deps, db, maker, guest, stranger } = ekbacken()
    const list_id = makeList(deps, { maker, guests: [guest] })
    db.delete(account).where(eq(account.id, maker.id)).run()

    expect(answerOf(() => listManaged(db, guest.viewer(), list_id))).toBe('yes')
    expect(answerOf(() => listManaged(db, stranger.viewer(), list_id))).toBe('not_found')
  })
})

describe('all lists', () => {
  it('are the same ones as can be opened', () => {
    const house = ekbacken()
    const mine = makeList(house.deps, { maker: house.person })
    const gone = makeList(house.deps, { maker: house.maker, household_id: house.household_id })
    house.db.update(list).set({ deleted_at: '2026-12-27T12:00:00.000Z' }).where(eq(list.id, gone)).run()
    const lists = [house.list_id, mine, gone]

    for (const someone of Object.values(everyone(house))) {
      const viewer = someone.viewer()

      expect(
        listsSeen(house.db, viewer)
          .map((seen) => seen.list.id)
          .toSorted(),
      ).toEqual(lists.filter((id) => answerOf(() => listSeen(house.db, viewer, id)) === 'yes').toSorted())
    }
  })
})

describe('a household', () => {
  it('is seen by its members, but not by guests on its lists', () => {
    const house = ekbacken()

    expect(askAll(house, (someone) => householdSeen(house.db, someone.viewer(), house.household_id))).toEqual(
      { maker: 'yes', runner: 'yes', person: 'yes', guest: 'not_found', stranger: 'not_found' },
    )
  })

  it('is changed only by those who run it', () => {
    const house = ekbacken()

    expect(askAll(house, (someone) => householdRun(house.db, someone.viewer(), house.household_id))).toEqual({
      maker: 'not_allowed',
      runner: 'yes',
      person: 'not_allowed',
      guest: 'not_found',
      stranger: 'not_found',
    })
  })
})

describe('an app', () => {
  it('sees only the lists and households that were picked for it', () => {
    const { deps, db, maker, list_id, household_id } = ekbacken()
    const other = makeList(deps, { maker })
    const viewer = makeApp(deps, maker, { rights: ['lists:write'], lists: [other] }).viewer()

    expect(listsSeen(db, viewer).map((seen) => seen.list.id)).toEqual([other])
    expect(answerOf(() => listSeen(db, viewer, list_id))).toBe('not_found')
    expect(householdsSeen(db, viewer)).toEqual([])
    expect(answerOf(() => householdSeen(db, viewer, household_id))).toBe('not_found')
  })

  it('sees what its person sees when it may use everything', () => {
    const { deps, db, maker, list_id, household_id } = ekbacken()
    const viewer = makeApp(deps, maker, {
      rights: ['lists:write'],
      lists: 'every',
      households: 'every',
    }).viewer()

    expect(listsSeen(db, viewer).map((seen) => seen.list.id)).toEqual([list_id])
    expect(householdSeen(db, viewer, household_id).role).toBe('member')
  })

  it('does not see a picked list or household that its person has lost, not even when they come back', () => {
    const { deps, db, person, list_id, household_id } = ekbacken()
    const app = makeApp(deps, person, {
      rights: ['lists:write'],
      lists: [list_id],
      households: [household_id],
    })

    expect(answerOf(() => householdSeen(db, app.viewer(), household_id))).toBe('yes')

    db.delete(member).where(eq(member.account_id, person.id)).run()
    forgetLostLists(db)

    expect(answerOf(() => listSeen(db, app.viewer(), list_id))).toBe('not_found')
    expect(answerOf(() => householdSeen(db, app.viewer(), household_id))).toBe('not_found')

    db.insert(member)
      .values({ household_id, account_id: person.id, role: 'member', joined_at: '2026-12-27T12:00:00.000Z' })
      .run()

    expect(answerOf(() => listSeen(db, app.viewer(), list_id))).toBe('not_found')
    expect(answerOf(() => householdSeen(db, app.viewer(), household_id))).toBe('not_found')
  })

  it('keeps its picked lists when somebody else loses theirs', () => {
    const { deps, db, person, guest, list_id } = ekbacken()
    const app = makeApp(deps, guest, { rights: ['lists:write'], lists: [list_id] })
    db.delete(member).where(eq(member.account_id, person.id)).run()
    forgetLostLists(db)

    expect(answerOf(() => listSeen(db, app.viewer(), list_id))).toBe('yes')
  })

  it('needs the right to the pantry, and its person has to be in the household', () => {
    const { deps, db, person, guest, household_id } = ekbacken()
    const ask = (someone: Someone, rights: Right[], right: 'pantry:read' | 'pantry:write') => {
      const viewer = makeApp(deps, someone, { rights, households: 'every' }).viewer()

      return answerOf(() => pantrySeen(db, viewer, household_id, right))
    }

    expect(ask(person, ['pantry:read'], 'pantry:read')).toBe('yes')
    expect(ask(person, ['pantry:read'], 'pantry:write')).toBe('not_allowed')
    expect(ask(person, ['lists:write'], 'pantry:read')).toBe('not_allowed')
    expect(ask(guest, ['pantry:write'], 'pantry:read')).toBe('not_found')
  })
})
