import { operations } from '@grotti/shared/operations'

import { handle } from '../gateway/handler.ts'
import { updateMe } from '../services/accounts.ts'
import { changesAfter } from '../services/feed.ts'
import { makePhoneLink } from '../services/links.ts'
import { getMe } from '../services/me.ts'
import { dismissNotice, listNotices } from '../services/notices.ts'
import { choosePicture, setPicture } from '../services/pictures.ts'
import { settingsOf } from '../services/settings.ts'
import { removeWay, waysOf } from '../services/ways.ts'
import { doingOf } from './doing.ts'

export const me = {
  get_me: handle(operations.get_me, ({ deps, viewer }) => getMe(deps.db, viewer)),
  update_me: handle(operations.update_me, (call, input) =>
    updateMe(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  set_picture: handle(operations.set_picture, (call, input) =>
    setPicture(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  choose_picture: handle(operations.choose_picture, (call, input) =>
    choosePicture(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  make_phone_link: handle(operations.make_phone_link, ({ deps, viewer, now }) =>
    makePhoneLink(deps.db, viewer, now),
  ),
  list_sign_ins: handle(operations.list_sign_ins, ({ deps: { db }, viewer }) => ({
    sign_ins: waysOf(db, settingsOf(db), viewer.account.id),
  })),
  remove_sign_in: handle(operations.remove_sign_in, (call, input) => {
    const { deps, viewer } = call

    return { sign_ins: removeWay(deps.db, settingsOf(deps.db), viewer, input, doingOf(call)) }
  }),
  get_changes: handle(operations.get_changes, (call, { after, limit }) => changesAfter(call, after, limit)),
  list_notices: handle(operations.list_notices, ({ deps, viewer }) => listNotices(deps.db, viewer)),
  dismiss_notice: handle(operations.dismiss_notice, (call, { notice_id }) =>
    dismissNotice(call.deps.db, call.viewer, notice_id, doingOf(call)),
  ),
}
