import { cpSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

import { tempDir } from '../testing/harness.ts'
import { createDb } from './client.ts'
import { migrationsFolder, runMigrations } from './migrate.ts'

const withExtra = (sql: string) => {
  const folder = tempDir()
  cpSync(migrationsFolder, folder, { recursive: true })
  const extra = path.join(folder, '29990101000000_extra')
  mkdirSync(extra)
  writeFileSync(path.join(extra, 'migration.sql'), sql)

  return folder
}

const before = (name: string) => {
  const folder = tempDir()
  for (const one of readdirSync(migrationsFolder).filter((there) => there < name)) {
    cpSync(path.join(migrationsFolder, one), path.join(folder, one), { recursive: true })
  }

  return folder
}

it('gives the households that are there two labels, in the language of their sections', () => {
  const handle = createDb(':memory:')
  runMigrations(handle, before('20261231111620_labels'))
  handle.client.exec(`
    insert into household (id, name, created_at) values ('ekbacken', 'Ekbacken', ''), ('cabin', 'Cabin', '');
    insert into section (id, household_id, name, position) values ('bread', 'ekbacken', 'Bröd', 0), ('bakery', 'cabin', 'Bread', 0);
  `)
  runMigrations(handle)

  const labels = handle.client
    .prepare('select household_id, name, emoji from label order by household_id, position')
    .all()
  expect(labels.map((one) => ({ ...one }))).toEqual([
    { household_id: 'cabin', name: 'Needed now', emoji: '❗' },
    { household_id: 'cabin', name: 'If found', emoji: '👀' },
    { household_id: 'ekbacken', name: 'Behövs nu', emoji: '❗' },
    { household_id: 'ekbacken', name: 'Om det finns', emoji: '👀' },
  ])
})

it('keeps what is in the database when it runs again', () => {
  const handle = createDb(':memory:')
  runMigrations(handle)
  handle.client.exec("insert into setting (key, value) values ('name', 'Ekbacken')")
  runMigrations(handle)

  expect(handle.client.prepare('select value from setting').get()).toEqual({ value: 'Ekbacken' })
})

it('checks references again after migrating', () => {
  const handle = createDb(':memory:')
  runMigrations(handle)

  expect(handle.client.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 })
})

it('refuses to start on a migration that breaks a reference', () => {
  const folder = withExtra(
    [
      'create table child (parent text references setting(key));',
      "insert into child (parent) values ('nobody');",
    ].join('\n--> statement-breakpoint\n'),
  )

  expect(() => runMigrations(createDb(':memory:'), folder)).toThrow('broken reference')
})

it('keeps the children of a table that is rebuilt', () => {
  const handle = createDb(':memory:')
  runMigrations(handle)
  handle.client.exec(`
    insert into setting (key, value) values ('name', 'Ekbacken');
    create table child (parent text references setting(key) on delete cascade);
    insert into child (parent) values ('name');
  `)
  const folder = withExtra(
    [
      'create table new_setting (key text primary key, value text not null);',
      'insert into new_setting select key, value from setting;',
      'drop table setting;',
      'alter table new_setting rename to setting;',
    ].join('\n--> statement-breakpoint\n'),
  )
  runMigrations(handle, folder)

  expect(handle.client.prepare('select parent from child').all()).toEqual([{ parent: 'name' }])
})
