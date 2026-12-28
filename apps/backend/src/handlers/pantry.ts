import { operations } from '@grotti/shared/operations'

import { handle } from '../gateway/handler.ts'
import { writtenOf } from '../services/changes.ts'
import { mergeThings } from '../services/merging.ts'
import { findThings, getPantry, getThing } from '../services/pantry.ts'
import { putAway } from '../services/put-away.ts'
import { addThings, doToThing, moveStock, setStock, updateThing } from '../services/stocking.ts'
import { doingOf } from './doing.ts'

export const pantry = {
  get_pantry: handle(operations.get_pantry, ({ deps, viewer }, { household_id }) =>
    getPantry(deps.db, viewer, household_id),
  ),
  find_things: handle(operations.find_things, ({ deps, viewer }, input) =>
    findThings(deps.db, viewer, input),
  ),
  get_thing: handle(operations.get_thing, ({ deps, viewer }, { thing_id }) =>
    getThing(deps.db, viewer, thing_id),
  ),
  add_things: handle(operations.add_things, (call, input) =>
    writtenOf(addThings(call, input, doingOf(call))),
  ),
  update_thing: handle(operations.update_thing, (call, input) => writtenOf(updateThing(call, input))),
  remove_thing: handle(operations.remove_thing, (call, { thing_id }) =>
    writtenOf(doToThing(call, thing_id, { did: 'removed' })),
  ),
  restore_thing: handle(operations.restore_thing, (call, { thing_id }) =>
    writtenOf(doToThing(call, thing_id, { did: 'restored' })),
  ),
  merge_things: handle(operations.merge_things, mergeThings),
  set_stock: handle(operations.set_stock, (call, input) => writtenOf(setStock(call, input))),
  move_stock: handle(operations.move_stock, (call, input) => writtenOf(moveStock(call, input))),
  use_up: handle(operations.use_up, (call, { thing_id, place_id }) =>
    writtenOf(doToThing(call, thing_id, { did: 'used_up', place_id })),
  ),
  put_away: handle(operations.put_away, (call, input) => putAway(call, input)),
}
