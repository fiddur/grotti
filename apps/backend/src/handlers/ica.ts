import { operations } from '@grotti/shared/operations'

import { handle, handleAsking } from '../gateway/handler.ts'
import { connectIca, disconnectIca, listIcaLists } from '../services/ica-accounts.ts'
import { goodsLike } from '../services/ica-goods.ts'
import { icaStatus, unlinkList } from '../services/ica-links.ts'
import { linkList, syncNow } from '../services/ica-rounds.ts'

export const ica = {
  get_ica_status: handle(operations.get_ica_status, ({ deps, viewer }) => icaStatus(deps.db, viewer)),
  connect_ica: handleAsking(operations.connect_ica, connectIca),
  list_ica_lists: handleAsking(operations.list_ica_lists, async (call) => {
    const found = await listIcaLists(call)

    return () => found
  }),
  find_ica_goods: handle(operations.find_ica_goods, ({ deps }, { q }) => ({
    names: goodsLike(deps.db, q, 10),
  })),
  link_ica_list: handleAsking(operations.link_ica_list, linkList),
  unlink_ica_list: handle(operations.unlink_ica_list, (call, { list_id }) => unlinkList(call, list_id)),
  sync_ica_now: handleAsking(operations.sync_ica_now, async (call, input) => {
    const link = await syncNow(call, input)

    return () => link
  }),
  disconnect_ica: handleAsking(operations.disconnect_ica, async (call) => () => disconnectIca(call)),
}
