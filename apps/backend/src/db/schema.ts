import type { FormerName, Item, Kept, LangName, Removal, Right, Thing } from '@grotti/shared'

import { deeds, langs, listLangs, pictureFrom } from '@grotti/shared'
import { sql } from 'drizzle-orm'
import {
  blob,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

const yes = (name: string) => integer(name, { mode: 'boolean' })

const json = <Held>(name: string) => text(name, { mode: 'json' }).$type<Held>()

export const setting = sqliteTable('setting', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
})

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email'),
  role: text('role', { enum: ['user', 'admin', 'superadmin'] }).notNull(),
  lang: text('lang', { enum: langs }).notNull(),
  own_lang: text('own_lang', { enum: langs }),
  created_at: text('created_at').notNull(),
  last_here_at: text('last_here_at'),
  paused_at: text('paused_at'),
  picture: text('picture'),
  picture_from: text('picture_from', { enum: pictureFrom }).notNull().default('google'),
})

export const picture = sqliteTable(
  'picture',
  {
    id: text('id').primaryKey(),
    account_id: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    from: text('from', { enum: ['own', 'google'] }).notNull(),
    type: text('type', { enum: ['image/jpeg', 'image/png'] }).notNull(),
    content: blob('content', { mode: 'buffer' }).notNull(),
  },
  (table) => [uniqueIndex('picture_account_idx').on(table.account_id, table.from)],
)

export const session = sqliteTable(
  'session',
  {
    token_hash: text('token_hash').primaryKey(),
    account_id: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    created_at: text('created_at').notNull(),
    expires_at: text('expires_at').notNull(),
  },
  (table) => [index('session_account_idx').on(table.account_id)],
)

export const passkey = sqliteTable(
  'passkey',
  {
    id: text('id').primaryKey(),
    account_id: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    credential_id: text('credential_id').notNull().unique(),
    rp_id: text('rp_id').notNull().default(''),
    public_key: text('public_key').notNull(),
    counter: integer('counter').notNull().default(0),
    transports: text('transports'),
    name: text('name').notNull(),
    created_at: text('created_at').notNull(),
    last_used_at: text('last_used_at'),
  },
  (table) => [index('passkey_account_idx').on(table.account_id)],
)

export const challenge = sqliteTable('challenge', {
  challenge: text('challenge').primaryKey(),
  purpose: text('purpose').notNull(),
  nonce: text('nonce'),
  account_id: text('account_id').references(() => account.id, { onDelete: 'cascade' }),
  token_hash: text('token_hash'),
  name: text('name'),
  kept: text('kept'),
  expires_at: text('expires_at').notNull(),
})

export const identity = sqliteTable(
  'identity',
  {
    provider: text('provider').notNull(),
    subject: text('subject').notNull(),
    account_id: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    email: text('email'),
    name: text('name'),
    created_at: text('created_at').notNull(),
    last_used_at: text('last_used_at'),
  },
  (table) => [
    primaryKey({ columns: [table.provider, table.subject] }),
    index('identity_account_idx').on(table.account_id),
  ],
)

export const deviceLink = sqliteTable(
  'device_link',
  {
    account_id: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['phone', 'locked_out'] }).notNull(),
    token_hash: text('token_hash').notNull().unique(),
    made_by: text('made_by').references(() => account.id, { onDelete: 'set null' }),
    expires_at: text('expires_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.account_id, table.kind] })],
)

export const household = sqliteTable('household', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  measures: text('measures', { enum: ['kitchen', 'metric'] })
    .notNull()
    .default('kitchen'),
  created_at: text('created_at').notNull(),
})

export const member = sqliteTable(
  'member',
  {
    household_id: text('household_id')
      .notNull()
      .references(() => household.id, { onDelete: 'cascade' }),
    account_id: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['runs', 'member'] }).notNull(),
    joined_at: text('joined_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.household_id, table.account_id] }),
    index('member_account_idx').on(table.account_id),
  ],
)

export const place = sqliteTable(
  'place',
  {
    id: text('id').primaryKey(),
    household_id: text('household_id')
      .notNull()
      .references(() => household.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    room: text('room').notNull().default(''),
    position: integer('position').notNull(),
  },
  (table) => [index('place_household_idx').on(table.household_id, table.position)],
)

export const section = sqliteTable(
  'section',
  {
    id: text('id').primaryKey(),
    household_id: text('household_id')
      .notNull()
      .references(() => household.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    position: integer('position').notNull(),
  },
  (table) => [index('section_household_idx').on(table.household_id, table.position)],
)

export const label = sqliteTable(
  'label',
  {
    id: text('id').primaryKey(),
    household_id: text('household_id')
      .notNull()
      .references(() => household.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    emoji: text('emoji'),
    position: integer('position').notNull(),
  },
  (table) => [index('label_household_idx').on(table.household_id, table.position)],
)

export const list = sqliteTable(
  'list',
  {
    id: text('id').primaryKey(),
    seq: integer('seq').notNull(),
    name: text('name').notNull(),
    sort: text('sort', { enum: ['store', 'name', 'added'] })
      .notNull()
      .default('store'),
    lang: text('lang', { enum: listLangs }).notNull().default('as_written'),
    household_id: text('household_id').references(() => household.id, { onDelete: 'cascade' }),
    made_by: text('made_by').references(() => account.id, { onDelete: 'set null' }),
    created_at: text('created_at').notNull(),
    deleted_at: text('deleted_at'),
    deleted_by: text('deleted_by').references(() => account.id, { onDelete: 'set null' }),
    shopped_at: text('shopped_at'),
  },
  (table) => [
    index('list_household_idx').on(table.household_id),
    index('list_made_by_idx').on(table.made_by),
  ],
)

export const listGuest = sqliteTable(
  'list_guest',
  {
    list_id: text('list_id')
      .notNull()
      .references(() => list.id, { onDelete: 'cascade' }),
    account_id: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    joined_at: text('joined_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.list_id, table.account_id] }),
    index('list_guest_account_idx').on(table.account_id),
  ],
)

export const invite = sqliteTable(
  'invite',
  {
    id: text('id').primaryKey(),
    token_hash: text('token_hash').notNull().unique(),
    to: text('to', { enum: ['server', 'household', 'list'] }).notNull(),
    household_id: text('household_id').references(() => household.id, { onDelete: 'cascade' }),
    list_id: text('list_id').references(() => list.id, { onDelete: 'cascade' }),
    email: text('email'),
    made_by: text('made_by').references(() => account.id, { onDelete: 'cascade' }),
    created_at: text('created_at').notNull(),
    expires_at: text('expires_at').notNull(),
    used_at: text('used_at'),
    used_by: text('used_by').references(() => account.id, { onDelete: 'set null' }),
    for_many: yes('for_many').notNull().default(false),
  },
  (table) => [
    check(
      'invite_target_check',
      sql`(${table.to} = 'household') = (${table.household_id} is not null) and (${table.to} = 'list') = (${table.list_id} is not null)`,
    ),
  ],
)

export const oauthClient = sqliteTable('oauth_client', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  redirect_uris: json<string[]>('redirect_uris').notNull(),
  created_at: text('created_at').notNull(),
})

export const connection = sqliteTable(
  'connection',
  {
    id: text('id').primaryKey(),
    account_id: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['app', 'assistant', 'phone', 'key'] }).notNull(),
    client_id: text('client_id'),
    name: text('name').notNull(),
    address: text('address'),
    rights: json<Right[]>('rights').notNull(),
    every_list: yes('every_list').notNull().default(false),
    every_household: yes('every_household').notNull().default(false),
    access_hash: text('access_hash').unique(),
    access_expires_at: text('access_expires_at'),
    refresh_hash: text('refresh_hash').unique(),
    refresh_expires_at: text('refresh_expires_at'),
    earlier_refresh_hash: text('earlier_refresh_hash'),
    renewed_at: text('renewed_at'),
    renewal_used: yes('renewal_used').notNull().default(false),
    app_version: text('app_version'),
    created_at: text('created_at').notNull(),
    last_used_at: text('last_used_at'),
  },
  (table) => [
    index('connection_account_idx').on(table.account_id),
    uniqueIndex('connection_earlier_refresh_idx').on(table.earlier_refresh_hash),
  ],
)

export const connectionList = sqliteTable(
  'connection_list',
  {
    connection_id: text('connection_id')
      .notNull()
      .references(() => connection.id, { onDelete: 'cascade' }),
    list_id: text('list_id')
      .notNull()
      .references(() => list.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.connection_id, table.list_id] })],
)

export const connectionHousehold = sqliteTable(
  'connection_household',
  {
    connection_id: text('connection_id')
      .notNull()
      .references(() => connection.id, { onDelete: 'cascade' }),
    household_id: text('household_id').notNull(),
    account_id: text('account_id').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.connection_id, table.household_id] }),
    foreignKey({
      columns: [table.household_id, table.account_id],
      foreignColumns: [member.household_id, member.account_id],
    }).onDelete('cascade'),
  ],
)

export const oauthCode = sqliteTable('oauth_code', {
  code_hash: text('code_hash').primaryKey(),
  connection_id: text('connection_id')
    .notNull()
    .references(() => connection.id, { onDelete: 'cascade' }),
  redirect_uri: text('redirect_uri').notNull(),
  code_challenge: text('code_challenge').notNull(),
  resource: text('resource'),
  expires_at: text('expires_at').notNull(),
  is_spent: yes('is_spent').notNull().default(false),
})

export const spentRefresh = sqliteTable(
  'spent_refresh',
  {
    token_hash: text('token_hash').primaryKey(),
    connection_id: text('connection_id')
      .notNull()
      .references(() => connection.id, { onDelete: 'cascade' }),
    spent_at: text('spent_at').notNull(),
  },
  (table) => [index('spent_refresh_connection_idx').on(table.connection_id)],
)

export const author = sqliteTable(
  'author',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: ['person', 'outside_person', 'app'] }).notNull(),
    name: text('name').notNull(),
    account_id: text('account_id').references(() => account.id, { onDelete: 'set null' }),
    app_key: text('app_key'),
    outside_id: text('outside_id'),
    through: text('through'),
  },
  (table) => [
    uniqueIndex('author_idx').on(
      table.kind,
      sql`coalesce(${table.account_id}, ${table.id})`,
      sql`coalesce(${table.app_key}, '')`,
      sql`coalesce(${table.outside_id}, '')`,
    ),
  ],
)

const authorId = (name: string) =>
  text(name)
    .notNull()
    .references(() => author.id)

export const thing = sqliteTable(
  'thing',
  {
    id: text('id').primaryKey(),
    household_id: text('household_id')
      .notNull()
      .references(() => household.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    name: text('name').notNull(),
    name_key: text('name_key').notNull(),
    note: text('note').notNull().default(''),
    section_id: text('section_id').references(() => section.id, { onDelete: 'set null' }),
    usual_place_id: text('usual_place_id').references(() => place.id, { onDelete: 'set null' }),
    skips_pantry: yes('skips_pantry').notNull().default(false),
    always_at_home: yes('always_at_home').notNull().default(false),
    grams_per_dl: real('grams_per_dl'),
    lang_names: json<LangName[]>('lang_names').notNull().default([]),
    former_names: json<FormerName[]>('former_names').notNull().default([]),
    kept: json<Kept>('kept'),
    removed: json<Removal>('removed'),
    removals: json<Removal[]>('removals').notNull().default([]),
    removed_at: text('removed_at'),
    written: json<Record<string, string>>('written').notNull(),
  },
  (table) => [index('thing_name_idx').on(table.household_id, table.name_key)],
)

export const thingName = sqliteTable(
  'thing_name',
  {
    thing_id: text('thing_id')
      .notNull()
      .references(() => thing.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    name_key: text('name_key').notNull(),
    position: integer('position').notNull(),
    is_only_in_lang: yes('is_only_in_lang').notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.thing_id, table.name_key] }),
    index('thing_name_key_idx').on(table.name_key),
  ],
)

export const thingAlias = sqliteTable(
  'thing_alias',
  {
    id: text('id').primaryKey(),
    thing_id: text('thing_id')
      .notNull()
      .references(() => thing.id, { onDelete: 'cascade' }),
  },
  (table) => [index('thing_alias_idx').on(table.thing_id)],
)

export const joinedThings = sqliteTable(
  'joined_things',
  {
    seq: integer('seq').primaryKey(),
    thing_id: text('thing_id')
      .notNull()
      .references(() => thing.id, { onDelete: 'cascade' }),
    one: json<Thing>('one').notNull(),
    other: json<Thing>('other').notNull(),
  },
  (table) => [index('joined_things_idx').on(table.thing_id)],
)

export const stock = sqliteTable(
  'stock',
  {
    id: text('id').primaryKey(),
    thing_id: text('thing_id')
      .notNull()
      .references(() => thing.id, { onDelete: 'cascade' }),
    place_id: text('place_id').references(() => place.id),
    level: text('level', { enum: ['plenty', 'some', 'out', 'not_counted'] }).notNull(),
    amount: real('amount'),
    unit: text('unit'),
    counted_by: text('counted_by').references(() => author.id),
    counted_at: text('counted_at'),
    spot: text('spot').notNull().default(''),
    spot_at: text('spot_at'),
  },
  (table) => [
    uniqueIndex('stock_place_idx').on(table.thing_id, sql`coalesce(${table.place_id}, '')`),
    index('stock_place_id_idx').on(table.place_id),
  ],
)

export const stockAdded = sqliteTable(
  'stock_added',
  {
    id: text('id').primaryKey(),
    stock_id: text('stock_id')
      .notNull()
      .references(() => stock.id, { onDelete: 'cascade' }),
    by: authorId('by'),
    at: text('at').notNull(),
    amount: real('amount'),
    unit: text('unit'),
  },
  (table) => [index('stock_added_idx').on(table.stock_id)],
)

export const shopping = sqliteTable(
  'shopping',
  {
    list_id: text('list_id')
      .notNull()
      .references(() => list.id, { onDelete: 'cascade' }),
    account_id: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    began_at: text('began_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.list_id, table.account_id] })],
)

export const item = sqliteTable(
  'item',
  {
    id: text('id').primaryKey(),
    list_id: text('list_id')
      .notNull()
      .references(() => list.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    name: text('name').notNull(),
    name_key: text('name_key').notNull(),
    thing_id: text('thing_id').references(() => thing.id, { onDelete: 'set null' }),
    section_id: text('section_id').references(() => section.id, { onDelete: 'set null' }),
    added_by: authorId('added_by'),
    added_at: text('added_at').notNull(),
    kept: json<Kept>('kept'),
    removed: json<Removal>('removed'),
    removals: json<Removal[]>('removals').notNull().default([]),
    removed_at: text('removed_at'),
    written: json<Record<string, string>>('written').notNull(),
  },
  (table) => [
    index('item_list_idx').on(table.list_id, table.name_key),
    index('item_thing_idx').on(table.thing_id),
  ],
)

export const itemAlias = sqliteTable(
  'item_alias',
  {
    id: text('id').primaryKey(),
    item_id: text('item_id')
      .notNull()
      .references(() => item.id, { onDelete: 'cascade' }),
  },
  (table) => [index('item_alias_idx').on(table.item_id)],
)

export const joinedItems = sqliteTable(
  'joined_items',
  {
    seq: integer('seq').primaryKey(),
    item_id: text('item_id')
      .notNull()
      .references(() => item.id, { onDelete: 'cascade' }),
    one: json<Item>('one').notNull(),
    other: json<Item>('other').notNull(),
  },
  (table) => [index('joined_items_idx').on(table.item_id)],
)

export const needSet = sqliteTable(
  'need_set',
  {
    id: text('id').primaryKey(),
    list_id: text('list_id')
      .notNull()
      .references(() => list.id, { onDelete: 'cascade' }),
    app_key: text('app_key').notNull(),
    app_name: text('app_name').notNull(),
    app_address: text('app_address'),
    replaced_at: text('replaced_at').notNull(),
  },
  (table) => [uniqueIndex('need_set_idx').on(table.list_id, table.app_key)],
)

export const need = sqliteTable(
  'need',
  {
    need_set_id: text('need_set_id')
      .notNull()
      .references(() => needSet.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    name_key: text('name_key').notNull(),
    thing_id: text('thing_id'),
    gone_at: text('gone_at'),
  },
  (table) => [primaryKey({ columns: [table.need_set_id, table.key] })],
)

export const needBought = sqliteTable(
  'need_bought',
  {
    id: text('id').primaryKey(),
    need_set_id: text('need_set_id')
      .notNull()
      .references(() => needSet.id, { onDelete: 'cascade' }),
    need_key: text('need_key').notNull(),
    item_id: text('item_id').references(() => item.id, { onDelete: 'set null' }),
    by: authorId('by'),
    at: text('at').notNull(),
    amount: real('amount'),
    unit: text('unit'),
  },
  (table) => [
    index('need_bought_idx').on(table.need_set_id, table.need_key),
    index('need_bought_item_idx').on(table.item_id),
  ],
)

export const itemPart = sqliteTable(
  'item_part',
  {
    id: text('id').primaryKey(),
    item_id: text('item_id')
      .notNull()
      .references(() => item.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    kind: text('kind', { enum: ['added', 'total', 'recipe', 'need'] }).notNull(),
    by: authorId('by'),
    at: text('at').notNull(),
    amount: real('amount'),
    unit: text('unit'),
    label: text('label'),
    url: text('url'),
    url_private: yes('url_private').notNull().default(false),
    need_set_id: text('need_set_id').references(() => needSet.id, { onDelete: 'cascade' }),
    need_key: text('need_key'),
  },
  (table) => [
    index('item_part_idx').on(table.item_id),
    check('item_part_need_check', sql`(${table.kind} = 'need') = (${table.need_set_id} is not null)`),
  ],
)

export const itemTick = sqliteTable(
  'item_tick',
  {
    item_id: text('item_id')
      .notNull()
      .references(() => item.id, { onDelete: 'cascade' }),
    by: authorId('by'),
    at: text('at').notNull(),
    seq: integer('seq').notNull(),
  },
  (table) => [primaryKey({ columns: [table.item_id, table.by] })],
)

export const itemNextTime = sqliteTable(
  'item_next_time',
  {
    item_id: text('item_id')
      .notNull()
      .references(() => item.id, { onDelete: 'cascade' }),
    by: authorId('by'),
    at: text('at').notNull(),
    seq: integer('seq').notNull(),
  },
  (table) => [primaryKey({ columns: [table.item_id, table.by] })],
)

export const itemLabel = sqliteTable(
  'item_label',
  {
    item_id: text('item_id')
      .notNull()
      .references(() => item.id, { onDelete: 'cascade' }),
    label_id: text('label_id')
      .notNull()
      .references(() => label.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.item_id, table.label_id] }),
    index('item_label_label_idx').on(table.label_id),
  ],
)

export const touch = sqliteTable(
  'touch',
  {
    id: text('id').primaryKey(),
    item_id: text('item_id').references(() => item.id, { onDelete: 'cascade' }),
    thing_id: text('thing_id').references(() => thing.id, { onDelete: 'cascade' }),
    by: authorId('by'),
    at: text('at').notNull(),
    seq: integer('seq').notNull(),
    did: text('did', { enum: deeds }).notNull(),
    amount: real('amount'),
    unit: text('unit'),
    text: text('text'),
    place_id: text('place_id'),
  },
  (table) => [
    index('touch_item_idx').on(table.item_id),
    index('touch_thing_idx').on(table.thing_id),
    check('touch_target_check', sql`(${table.item_id} is null) <> (${table.thing_id} is null)`),
  ],
)

export const comment = sqliteTable(
  'comment',
  {
    id: text('id').primaryKey(),
    item_id: text('item_id').references(() => item.id, { onDelete: 'cascade' }),
    thing_id: text('thing_id').references(() => thing.id, { onDelete: 'cascade' }),
    by: authorId('by'),
    at: text('at').notNull(),
    seq: integer('seq').notNull(),
    text: text('text').notNull(),
  },
  (table) => [
    index('comment_item_idx').on(table.item_id),
    index('comment_thing_idx').on(table.thing_id),
    check('comment_target_check', sql`(${table.item_id} is null) <> (${table.thing_id} is null)`),
  ],
)

export const bought = sqliteTable(
  'bought',
  {
    id: text('id').primaryKey(),
    list_id: text('list_id').references(() => list.id, { onDelete: 'set null' }),
    household_id: text('household_id').references(() => household.id, { onDelete: 'cascade' }),
    account_id: text('account_id').references(() => account.id, { onDelete: 'cascade' }),
    thing_id: text('thing_id').references(() => thing.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    name_key: text('name_key').notNull(),
    item_id: text('item_id').references(() => item.id, { onDelete: 'set null' }),
    at: text('at').notNull(),
  },
  (table) => [
    index('bought_item_idx').on(table.item_id),
    index('bought_household_idx').on(table.household_id, table.name_key),
    index('bought_account_idx').on(table.account_id, table.name_key),
  ],
)

export const recipeSource = sqliteTable(
  'recipe_source',
  {
    id: text('id').primaryKey(),
    account_id: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    address: text('address').notNull(),
    client_id: text('client_id').notNull(),
    access_secret: text('access_secret'),
    access_expires_at: text('access_expires_at'),
    refresh_secret: text('refresh_secret'),
    state: text('state', { enum: ['connected', 'sign_in_again'] }).notNull(),
    connected_at: text('connected_at').notNull(),
  },
  (table) => [uniqueIndex('recipe_source_idx').on(table.account_id, table.address)],
)

export const icaConnection = sqliteTable('ica_connection', {
  account_id: text('account_id')
    .primaryKey()
    .references(() => account.id, { onDelete: 'cascade' }),
  refresh_secret: text('refresh_secret'),
  state: text('state', { enum: ['connected', 'sign_in_again'] }).notNull(),
  connected_at: text('connected_at').notNull(),
})

export const icaLink = sqliteTable(
  'ica_link',
  {
    list_id: text('list_id')
      .primaryKey()
      .references(() => list.id, { onDelete: 'cascade' }),
    account_id: text('account_id')
      .notNull()
      .references(() => icaConnection.account_id, { onDelete: 'cascade' }),
    ica_list_id: text('ica_list_id').notNull(),
    ica_name: text('ica_name').notNull(),
    state: text('state', { enum: ['in_step', 'waiting', 'sign_in_again'] }).notNull(),
    last_sent_at: text('last_sent_at'),
    last_fetched_at: text('last_fetched_at'),
    agreed: json<unknown>('agreed'),
    not_placed: json<string[]>('not_placed').notNull().default([]),
  },
  (table) => [uniqueIndex('ica_link_idx').on(table.account_id, table.ica_list_id)],
)

export const icaGood = sqliteTable('ica_good', {
  name_key: text('name_key').primaryKey(),
  name: text('name').notNull(),
})

export const change = sqliteTable(
  'change',
  {
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    at: text('at').notNull(),
    made_at: text('made_at').notNull(),
    by: text('by').references(() => author.id),
    kind: text('kind', {
      enum: [
        'item',
        'thing',
        'list',
        'list_added',
        'list_gone',
        'household',
        'household_added',
        'household_gone',
        'notice',
      ],
    }).notNull(),
    object_id: text('object_id').notNull(),
    list_id: text('list_id'),
    household_id: text('household_id'),
    account_id: text('account_id').references(() => account.id, { onDelete: 'cascade' }),
    connection_id: text('connection_id').references(() => connection.id, { onDelete: 'cascade' }),
    did: text('did', { enum: deeds }),
    amount: real('amount'),
    unit: text('unit'),
    text: text('text'),
    place_id: text('place_id'),
  },
  (table) => [
    index('change_list_idx').on(table.list_id, table.seq),
    index('change_household_idx').on(table.household_id, table.seq),
    index('change_account_idx').on(table.account_id, table.seq),
    index('change_connection_idx').on(table.connection_id),
    index('change_object_idx').on(table.object_id, table.seq),
    index('change_at_idx').on(table.at),
  ],
)

export const sentChange = sqliteTable(
  'sent_change',
  {
    sender: text('sender').notNull(),
    id: text('id').notNull(),
    operation: text('operation').notNull(),
    answer: json<unknown>('answer').notNull(),
    received_at: text('received_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.sender, table.id] }),
    index('sent_change_received_idx').on(table.received_at),
  ],
)

export const notice = sqliteTable(
  'notice',
  {
    id: text('id').primaryKey(),
    account_id: text('account_id')
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    kind: text('kind', {
      enum: ['item_kept', 'thing_kept', 'deleted_list_changed', 'sign_in_link_made', 'app_stopped'],
    }).notNull(),
    at: text('at').notNull(),
    by: text('by').references(() => author.id),
    name: text('name').notNull(),
    list_id: text('list_id').references(() => list.id, { onDelete: 'cascade' }),
    household_id: text('household_id').references(() => household.id, { onDelete: 'cascade' }),
    item_id: text('item_id').references(() => item.id, { onDelete: 'cascade' }),
    thing_id: text('thing_id').references(() => thing.id, { onDelete: 'cascade' }),
    dismissed_at: text('dismissed_at'),
  },
  (table) => [index('notice_account_idx').on(table.account_id, table.dismissed_at)],
)
