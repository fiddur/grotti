import { operations } from '@grotti/shared/operations'

import { handle } from '../gateway/handler.ts'
import {
  appOptions,
  connectedApps,
  createApiKey,
  disconnectApp,
  updateConnectedApp,
} from '../services/apps.ts'
import { doingOf } from './doing.ts'

export const apps = {
  list_connected_apps: handle(operations.list_connected_apps, ({ deps, viewer }) => ({
    apps: connectedApps(deps.db, viewer),
  })),
  get_app_options: handle(operations.get_app_options, ({ deps, viewer }) => appOptions(deps.db, viewer)),
  update_connected_app: handle(operations.update_connected_app, (call, input) =>
    updateConnectedApp(call.deps.db, call.viewer, input, doingOf(call)),
  ),
  create_api_key: handle(operations.create_api_key, ({ deps, viewer, now }, input) =>
    createApiKey(deps.db, viewer, input, now),
  ),
  disconnect_app: handle(operations.disconnect_app, (call, { app_id }) => {
    disconnectApp(call.deps.db, call.viewer, app_id, doingOf(call))

    return { done: true as const }
  }),
}
