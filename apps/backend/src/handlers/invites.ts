import { operations } from '@grotti/shared/operations'

import { handle, handleAsking, handleOpen } from '../gateway/handler.ts'
import { acceptInvite, createInvite, listInvites, readInvite, revokeInvite } from '../services/invites.ts'
import { digestOf } from '../tokens.ts'
import { doingOf } from './doing.ts'

export const invites = {
  create_invite: handleAsking(operations.create_invite, ({ deps, viewer, now }, input) =>
    createInvite(deps, viewer, input, now),
  ),
  list_invites: handle(operations.list_invites, ({ deps, viewer, now }, input) =>
    listInvites(deps.db, viewer, input, now),
  ),
  revoke_invite: handle(operations.revoke_invite, ({ deps, viewer }, { invite_id }) =>
    revokeInvite(deps.db, viewer, invite_id),
  ),
  read_invite: handleOpen(operations.read_invite, ({ deps, viewer, now }, { token }) =>
    readInvite(deps.db, { token_hash: digestOf(token), account_id: viewer?.account.id }, now),
  ),
  accept_invite: handle(operations.accept_invite, (call, { token }) =>
    acceptInvite(
      call.deps.db,
      { token_hash: digestOf(token), account_id: call.viewer.account.id, is_new: false },
      call.now,
      doingOf(call),
    ),
  ),
}
