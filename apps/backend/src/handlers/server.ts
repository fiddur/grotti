import { operations } from '@grotti/shared/operations'

import { handle, handleAsking } from '../gateway/handler.ts'
import { keysToGiveBack } from '../services/ica-accounts.ts'
import { getServerSettings, sendTestEmail, updateServerSettings } from '../services/server-settings.ts'
import {
  listUsers,
  makeSignInLink,
  pauseUser,
  removeUser,
  resumeUser,
  setUserRole,
} from '../services/users.ts'
import { doingOf } from './doing.ts'

export const server = {
  list_users: handle(operations.list_users, ({ deps, viewer }) => listUsers(deps.db, viewer)),
  set_user_role: handle(operations.set_user_role, ({ deps, viewer }, input) =>
    setUserRole(deps.db, viewer, input),
  ),
  pause_user: handle(operations.pause_user, (call, { account_id }) =>
    pauseUser(call.deps.db, call.viewer, account_id, doingOf(call)),
  ),
  resume_user: handle(operations.resume_user, ({ deps, viewer }, { account_id }) =>
    resumeUser(deps.db, viewer, account_id),
  ),
  remove_user: handle(operations.remove_user, (call, { account_id }) => {
    const giveKeysBack = keysToGiveBack(call.deps, account_id)
    const removed = removeUser(call.deps.db, call.viewer, account_id, doingOf(call))
    giveKeysBack()

    return removed
  }),
  make_sign_in_link: handle(operations.make_sign_in_link, (call, { account_id }) =>
    makeSignInLink(call.deps.db, call.viewer, account_id, call.now, doingOf(call)),
  ),
  send_test_email: handleAsking(operations.send_test_email, async ({ deps, viewer }, input) => {
    const answer = await sendTestEmail(deps, viewer, input)

    return () => answer
  }),
  get_server_settings: handle(operations.get_server_settings, ({ deps, viewer }) =>
    getServerSettings(deps, viewer),
  ),
  update_server_settings: handle(operations.update_server_settings, ({ deps, viewer }, input) =>
    updateServerSettings(deps, viewer, input),
  ),
}
