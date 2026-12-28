import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import { change, connection, invite, item, list, notice, sentChange } from '../db/schema.ts'
import { openHouse } from '../testing/house.ts'
import { makeApp } from '../testing/people.ts'
import { prune } from './prune.ts'

const openedOn = (day: number) => {
  const clock = { now: new Date(Date.UTC(2026, 0, day)) }
  const house = openHouse({ now: () => clock.now })

  return {
    ...house,
    goTo: (another: number) => {
      clock.now = new Date(Date.UTC(2026, 0, another))
    },
    pruned: () => prune(house.db, clock.now),
  }
}

describe('what is older than 30 days', () => {
  it('is forgotten, and whoever has been away longer reads everything again', async () => {
    const { ask, db, maja, nils, list_id, goTo, pruned } = openedOn(1)
    const stamp = { id: crypto.randomUUID(), made_at: '2026-01-01T00:00:00Z', seen: 0 }
    const { changes } = await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }], change: stamp })
    await ask(maja, 'remove_item', { list_id, item_id: changes[0]?.id ?? '' })
    goTo(20)
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Bröd' }] })
    goTo(30)
    pruned()
    expect(db.select().from(change).all()).toHaveLength(3)
    expect(db.select().from(sentChange).all()).toHaveLength(1)

    goTo(33)
    pruned()
    expect(db.select().from(change).all()).toHaveLength(1)
    expect(db.select().from(sentChange).all()).toEqual([])
    expect(db.select().from(item).all()).toEqual([expect.objectContaining({ name: 'Bröd' })])
    expect(await ask(nils, 'get_changes', { after: 1 })).toMatchObject({ start_over: true, seen: 3 })
    expect((await ask(nils, 'get_changes', { after: 2 })).changes).toHaveLength(1)
  })

  it('leaves the last change number as it was when nothing has happened for long', async () => {
    const { ask, maja, nils, list_id, goTo, pruned } = openedOn(1)
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    const { seen } = await ask(nils, 'get_list', { list_id })
    goTo(90)
    pruned()

    expect(await ask(nils, 'get_changes', { after: seen })).toEqual({
      changes: [],
      seen,
      more: false,
      start_over: false,
    })
    expect((await ask(nils, 'get_list', { list_id })).items).toHaveLength(1)
  })

  it('keeps later changes when one that was made long ago comes in between', async () => {
    const { ask, db, elin, maja, list_id, goTo, pruned } = openedOn(40)
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    db.update(change).set({ at: '2026-01-01T00:00:00.000Z' }).where(eq(change.seq, 1)).run()
    await ask(maja, 'add_items', { list_id, items: [{ name: 'Bröd' }] })
    await ask(elin, 'update_list', { list_id, name: 'Fest' })
    db.update(change).set({ at: '2026-01-01T00:00:00.000Z' }).where(eq(change.seq, 3)).run()
    goTo(41)
    pruned()

    expect(
      db
        .select()
        .from(change)
        .all()
        .map(({ seq }) => seq),
    ).toEqual([2, 3])
  })

  it('is when a deleted list can no longer be brought back', async () => {
    const { ask, answerTo, db, elin, list_id, goTo, pruned } = openedOn(1)
    await ask(elin, 'delete_list', { list_id })
    goTo(30)
    pruned()
    expect((await ask(elin, 'list_lists', { deleted: true })).lists).toHaveLength(1)
    goTo(32)
    pruned()

    expect(db.select().from(list).all()).toEqual([])
    expect(await answerTo(elin, 'restore_list', { list_id })).toBe('not_found')
  })

  it('counts from when an invitation stopped working, and takes the email address with it', async () => {
    const { ask, db, elin, list_id, goTo, pruned } = openedOn(1)
    await ask(elin, 'create_invite', { to: 'list', list_id, email: 'ida@example.org' })
    goTo(37)
    pruned()
    expect(db.select().from(invite).all()).toMatchObject([{ email: 'ida@example.org' }])
    goTo(39)
    pruned()

    expect(db.select().from(invite).all()).toEqual([])
  })

  it('forgets an item only when nobody can miss that it was removed', async () => {
    const { ask, db, maja, nils, list_id, goTo, pruned } = openedOn(1)
    const { changes } = await ask(maja, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
    const item_id = changes[0]?.id ?? ''
    await ask(nils, 'add_comment', { item_id, text: 'Två' })
    await ask(maja, 'remove_item', { list_id, item_id })
    db.update(change).set({ at: '2026-01-31T00:00:00.000Z' }).where(eq(change.seq, 3)).run()
    goTo(32)
    pruned()

    expect(db.select().from(item).all()).toHaveLength(1)
    expect((await ask(nils, 'get_changes', { after: 2 })).changes[0]?.item?.removed).not.toBeNull()
  })

  it('takes the notices about a list with it, and says so', async () => {
    const { ask, elin, nils, list_id, goTo, pruned } = openedOn(1)
    await ask(elin, 'delete_list', { list_id })
    const stamp = { id: crypto.randomUUID(), made_at: '2026-01-01T00:00:00Z', seen: 0 }
    await ask(nils, 'add_items', { list_id, items: [{ name: 'Mjölk' }], change: stamp })
    expect((await ask(elin, 'list_notices', {})).notices).toHaveLength(1)
    goTo(32)
    const { seen } = await ask(elin, 'get_changes', { after: 0 })
    pruned()

    expect((await ask(elin, 'list_notices', {})).notices).toEqual([])
    expect((await ask(elin, 'get_changes', { after: seen })).changes).toEqual([
      expect.objectContaining({ kind: 'notice', notice: null }),
    ])
  })

  it('tells who sees a list when an app that kept it up to date has not been heard from for too long', async () => {
    const { ask, db, deps, elin, nils, list_id, goTo, pruned } = openedOn(1)
    const app = makeApp(deps, elin, { rights: ['lists:write'], lists: 'every', name: 'Sage Burner' })
    db.update(connection)
      .set({ refresh_hash: 'a', refresh_expires_at: '2026-01-20T00:00:00.000Z' })
      .where(eq(connection.id, app.id))
      .run()
    await ask(app, 'replace_needs', { list_id, needs: [] })
    const fedBy = async () => (await ask(nils, 'list_lists', {})).lists.flatMap(({ fed_by }) => fed_by)
    goTo(15)
    pruned()
    expect(await fedBy()).toMatchObject([{ name: 'Sage Burner' }])
    const { seen } = await ask(nils, 'get_list', { list_id })
    goTo(25)
    pruned()

    expect(await fedBy()).toEqual([])
    expect((await ask(nils, 'get_changes', { after: seen })).changes).toMatchObject([
      { kind: 'list', id: list_id },
    ])
  })

  it('takes away notices only when they have been dismissed', async () => {
    const { ask, db, elin, goTo, pruned } = openedOn(1)
    const at = '2026-01-01T00:00:00.000Z'
    for (const id of ['read', 'unread']) {
      db.insert(notice).values({ id, account_id: elin.id, kind: 'app_stopped', name: 'ICA', at }).run()
    }
    await ask(elin, 'dismiss_notice', { notice_id: 'read' })
    goTo(1 + 31)
    pruned()

    expect(
      db
        .select()
        .from(notice)
        .all()
        .map(({ id }) => id),
    ).toEqual(['unread'])
  })
})
