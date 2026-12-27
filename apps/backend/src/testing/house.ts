import type { InputOf, OperationName } from '@grotti/shared'

import { asc, gt } from 'drizzle-orm'

import type { Deps } from '../deps.ts'

import { change } from '../db/schema.ts'
import { saveSettings } from '../services/settings.ts'
import { askingIn } from './ask.ts'
import { testDeps } from './harness.ts'
import { makeHousehold, makeList, makePerson } from './people.ts'

export const openHouse = (overrides: Partial<Deps> = {}) => {
  const deps = testDeps({}, overrides)
  saveSettings(deps.db, { address: 'https://grotti.example.org' })
  const elin = makePerson(deps, 'Elin Ek')
  const maja = makePerson(deps, 'Maja Ek')
  const nils = makePerson(deps, 'Nils Berg')
  const sten = makePerson(deps, 'Sten', 'superadmin')
  const household_id = makeHousehold(deps, { runs: [elin], members: [maja] })
  const list_id = makeList(deps, { maker: elin, household_id, guests: [nils] })
  const { ask, answerTo } = askingIn(deps)

  const changesDuring = async (act: () => Promise<unknown>) => {
    const last = deps.db.select().from(change).orderBy(asc(change.seq)).all().at(-1)?.seq ?? 0
    await act()

    return deps.db
      .select()
      .from(change)
      .where(gt(change.seq, last))
      .orderBy(asc(change.seq))
      .all()
      .map(({ kind, object_id, account_id, connection_id }) => ({
        kind,
        object_id,
        account_id,
        ...(connection_id === null ? {} : { connection_id }),
      }))
  }

  return { deps, db: deps.db, elin, maja, nils, sten, household_id, list_id, ask, answerTo, changesDuring }
}

export type House = ReturnType<typeof openHouse>

export const whoMay = async <Name extends OperationName>(
  name: Name,
  inputIn: (house: House) => InputOf<Name> | Promise<InputOf<Name>>,
) => {
  const tryAs = async (who: 'elin' | 'maja' | 'nils' | 'sten') => {
    const house = openHouse()

    return house.answerTo(house[who], name, await inputIn(house))
  }

  return {
    runs: await tryAs('elin'),
    member: await tryAs('maja'),
    guest: await tryAs('nils'),
    stranger: await tryAs('sten'),
  }
}
