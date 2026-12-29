import { operations } from '@grotti/shared/operations'

import { handle } from '../gateway/handler.ts'
import {
  createList,
  deleteList,
  getList,
  leaveList,
  listLists,
  removeGuest,
  restoreList,
  setListHousehold,
  updateList,
} from '../services/lists.ts'
import { startShopping, stopShopping } from '../services/shopping.ts'
import { doingOf } from './doing.ts'

export const lists = {
  list_lists: handle(operations.list_lists, listLists),
  create_list: handle(operations.create_list, (call, input) => createList(call, input, doingOf(call))),
  get_list: handle(operations.get_list, (call, { list_id }) => getList(call, list_id)),
  update_list: handle(operations.update_list, (call, input) => updateList(call, input, doingOf(call))),
  start_shopping: handle(operations.start_shopping, startShopping),
  stop_shopping: handle(operations.stop_shopping, stopShopping),
  set_list_household: handle(operations.set_list_household, (call, input) =>
    setListHousehold(call, input, doingOf(call)),
  ),
  delete_list: handle(operations.delete_list, (call, { list_id }) =>
    deleteList(call, list_id, doingOf(call)),
  ),
  restore_list: handle(operations.restore_list, (call, { list_id }) =>
    restoreList(call, list_id, doingOf(call)),
  ),
  remove_guest: handle(operations.remove_guest, (call, input) => removeGuest(call, input, doingOf(call))),
  leave_list: handle(operations.leave_list, (call, { list_id }) => leaveList(call, list_id, doingOf(call))),
}
