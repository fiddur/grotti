import type { OperationName } from './index.ts'

export const notBuilt = {
  me: ['update_me', 'list_connected_apps', 'disconnect_app', 'get_changes', 'list_notices', 'dismiss_notice'],
  households: [
    'list_households',
    'create_household',
    'get_household',
    'update_household',
    'set_member_role',
    'remove_member',
    'leave_household',
    'set_store_order',
  ],
  invites: ['create_invite', 'list_invites', 'revoke_invite', 'read_invite', 'accept_invite'],
  lists: [
    'list_lists',
    'create_list',
    'get_list',
    'update_list',
    'set_list_household',
    'delete_list',
    'restore_list',
    'remove_guest',
    'leave_list',
  ],
  items: [
    'suggest_things',
    'add_items',
    'update_item',
    'set_item_amount',
    'tick_item',
    'untick_item',
    'remove_item',
    'resolve_kept',
    'clear_ticked',
    'put_away',
    'replace_needs',
  ],
  comments: ['add_comment', 'delete_comment'],
  pantry: [
    'get_pantry',
    'find_things',
    'get_thing',
    'add_things',
    'update_thing',
    'remove_thing',
    'restore_thing',
    'set_stock',
    'move_stock',
    'use_up',
    'add_place',
    'update_place',
    'remove_place',
  ],
  recipes: [
    'list_recipe_sources',
    'disconnect_recipe_source',
    'search_recipes',
    'get_recipe',
    'compare_ingredients',
    'add_recipe_to_list',
  ],
  ica: [
    'get_ica_status',
    'list_ica_lists',
    'link_ica_list',
    'unlink_ica_list',
    'sync_ica_now',
    'disconnect_ica',
  ],
  server: [
    'list_users',
    'set_user_role',
    'pause_user',
    'resume_user',
    'remove_user',
    'get_server_settings',
    'update_server_settings',
  ],
  versions: [],
} as const satisfies Record<string, readonly OperationName[]>

export type NotBuilt = (typeof notBuilt)[keyof typeof notBuilt][number]

const names: readonly OperationName[] = Object.values(notBuilt).flat()

export const isBuilt = (name: OperationName): name is Exclude<OperationName, NotBuilt> =>
  !names.includes(name)
