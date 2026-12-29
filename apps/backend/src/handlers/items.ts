import { operations } from '@grotti/shared/operations'

import { handle } from '../gateway/handler.ts'
import { addComment, deleteComment } from '../services/comments.ts'
import {
  addItems,
  changeItem,
  clearTicked,
  removeItem,
  resolveKept,
  setItemAmount,
  updateItem,
} from '../services/list-items.ts'
import { mergeItems } from '../services/merging.ts'
import { replaceNeeds } from '../services/needs.ts'
import { suggestThings } from '../services/suggestions.ts'

export const items = {
  suggest_things: handle(operations.suggest_things, suggestThings),
  add_items: handle(operations.add_items, addItems),
  update_item: handle(operations.update_item, updateItem),
  set_item_amount: handle(operations.set_item_amount, setItemAmount),
  tick_item: handle(operations.tick_item, (call, which) => changeItem(call, which, { did: 'ticked' })),
  untick_item: handle(operations.untick_item, (call, which) => changeItem(call, which, { did: 'unticked' })),
  put_off_item: handle(operations.put_off_item, (call, which) => changeItem(call, which, { did: 'put_off' })),
  bring_back_item: handle(operations.bring_back_item, (call, which) =>
    changeItem(call, which, { did: 'brought_back' }),
  ),
  remove_item: handle(operations.remove_item, removeItem),
  merge_items: handle(operations.merge_items, mergeItems),
  resolve_kept: handle(operations.resolve_kept, resolveKept),
  clear_ticked: handle(operations.clear_ticked, clearTicked),
  replace_needs: handle(operations.replace_needs, replaceNeeds),
  add_comment: handle(operations.add_comment, addComment),
  delete_comment: handle(operations.delete_comment, deleteComment),
}
