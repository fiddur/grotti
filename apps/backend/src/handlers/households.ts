import { operations } from '@grotti/shared/operations'

import { handle } from '../gateway/handler.ts'
import {
  createHousehold,
  getHousehold,
  leaveHousehold,
  listHouseholds,
  removeMember,
  setLabels,
  setMemberRole,
  setStoreOrder,
  updateHousehold,
} from '../services/households.ts'
import { addPlace, removePlace, updatePlace } from '../services/places.ts'
import { doingOf } from './doing.ts'

export const households = {
  list_households: handle(operations.list_households, ({ deps, viewer }) => ({
    households: listHouseholds(deps.db, viewer),
  })),
  create_household: handle(operations.create_household, (call, { name }) =>
    createHousehold(call.deps.db, call.viewer, name, doingOf(call)),
  ),
  get_household: handle(operations.get_household, ({ deps, viewer }, { household_id }) =>
    getHousehold(deps.db, viewer, household_id),
  ),
  update_household: handle(operations.update_household, (call, input) =>
    updateHousehold(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  set_member_role: handle(operations.set_member_role, (call, input) =>
    setMemberRole(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  remove_member: handle(operations.remove_member, (call, input) =>
    removeMember(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  leave_household: handle(operations.leave_household, (call, input) =>
    leaveHousehold(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  set_store_order: handle(operations.set_store_order, (call, input) =>
    setStoreOrder(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  set_labels: handle(operations.set_labels, (call, input) =>
    setLabels(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  add_place: handle(operations.add_place, (call, input) =>
    addPlace(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  update_place: handle(operations.update_place, (call, input) =>
    updatePlace(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  remove_place: handle(operations.remove_place, (call, { place_id }) =>
    removePlace(call.deps.db, call, place_id, doingOf(call)),
  ),
}
