import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import type { Someone } from '../testing/people.ts'

import { list, member } from '../db/schema.ts'
import { refusalIn } from '../refusal.ts'
import { testDeps } from '../testing/harness.ts'
import { makeApp, makeHousehold, makeList, makePerson } from '../testing/people.ts'
import { householdRun, householdSeen, householdsSeen, listManaged, listSeen, listsSeen } from './access.ts'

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

  it('is seen only by those who may bring it back when it is deleted', () => {
    const house = ekbacken()
    house.db.update(list).set({ deleted_at: '2026-12-27T12:00:00.000Z' }).run()

    expect(askAll(house, (someone) => listSeen(house.db, someone.viewer(), house.list_id))).toEqual({
      maker: 'yes',
      runner: 'not_found',
      person: 'not_found',
      guest: 'not_found',
      stranger: 'not_found',
    })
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

describe('all lists', () => {
  it('are the same ones as can be opened', () => {
    const house = ekbacken()
    const mine = makeList(house.deps, { maker: house.person })
    const lists = [house.list_id, mine]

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

  it('does not see a picked list that its person has lost', () => {
    const { deps, db, stranger, list_id, household_id } = ekbacken()
    const viewer = makeApp(deps, stranger, {
      rights: ['lists:write'],
      lists: [list_id],
      households: [household_id],
    }).viewer()

    expect(answerOf(() => listSeen(db, viewer, list_id))).toBe('not_found')
    expect(answerOf(() => householdSeen(db, viewer, household_id))).toBe('not_found')
  })
})
