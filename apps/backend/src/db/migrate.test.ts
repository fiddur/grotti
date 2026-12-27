import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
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
