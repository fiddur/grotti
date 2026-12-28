import type { InputOf } from '@grotti/shared'

import { describe, expect, it } from 'vitest'

import type { Someone } from '../testing/people.ts'
import type { Agreed } from './ica-rules.ts'

import { openHouse } from '../testing/house.ts'
import { openIcaList } from '../testing/ica-list.ts'
import { isForIca, NOTHING_AGREED, oursOf } from './ica-rules.ts'
import { syncOnce } from './ica-sync.ts'
import { itemsOn } from './items.ts'
import { saveSettings } from './settings.ts'

const openLink = () => {
  const clock = { at: Date.parse('2026-12-28T08:00:00.000Z') }
  const house = openHouse({
    now: () => {
      clock.at += 1000

      return new Date(clock.at)
    },
  })
  const { deps, db, elin, list_id, ask } = house
  saveSettings(db, { ica_on: true })
  const there = openIcaList()
  const kept: { agreed: Agreed } = { agreed: NOTHING_AGREED }

  const save = (agreed: Agreed) => {
    kept.agreed = JSON.parse(JSON.stringify(agreed))
  }
  const syncAs = ({ id: account_id }: Someone) =>
    syncOnce(deps, { list_id, account_id, agreed: () => kept.agreed, save }, there.ica)

  const items = () => itemsOn(db, list_id, null).filter(({ removed }) => removed === null)
  const item = (name: string) => {
    const found = items().find((one) => one.name === name)
    if (found === undefined) throw new Error(`${name} is not on the list`)

    return found
  }
  const add = (who: Someone, name: string, amount?: number, unit?: string) =>
    ask(who, 'add_items', { list_id, items: [{ name, amount, unit }] })
  const on = (name: string) => ({ list_id, item_id: item(name).id })
  const shown = () =>
    items()
      .filter(isForIca)
      .map(oursOf)
      .map(({ name, quantity, is_ticked }) =>
        [is_ticked ? 'x' : '', name, quantity?.amount, quantity?.unit]
          .filter((part) => part !== undefined && part !== '')
          .join(' '),
      )
      .toSorted()

  return {
    ...house,
    there,
    kept,
    syncAs,
    sync: () => syncAs(elin),
    items,
    item,
    add,
    on,
    shown,
    wait: (minutes: number) => {
      clock.at += minutes * 60_000
    },
    syncFor: async (minutes: number) => {
      for (let past = 0; past < minutes; past += 1) {
        clock.at += 60_000
        await syncAs(elin)
      }

      return syncAs(elin)
    },
  }
}

describe('the first time', () => {
  it('puts what is to buy on the list at ICA, and what is there on ours', async () => {
    const { add, elin, there, sync, shown } = openLink()
    await add(elin, 'Mjölk', 2, 'l')
    await add(elin, 'Bröd')
    there.add('Smör', { amount: 500, unit: 'g' })

    expect(await sync()).toMatchObject({ is_in_step: true })
    expect(shown()).toEqual(['Bröd', 'Mjölk 2 l', 'Smör 500 g'])
    expect(there.shown()).toEqual(shown())
  })

  it('takes things with the same name as the same, with our amount if there is one', async () => {
    const { add, elin, there, sync, shown } = openLink()
    await add(elin, 'Mjölk', 2, 'l')
    await add(elin, 'Bröd')
    there.add('mjölk', { amount: 1, unit: 'l' })
    there.add('Bröd', { amount: 3, unit: 'st' })
    await sync()

    expect(shown()).toEqual(['Bröd 3 st', 'Mjölk 2 l'])
    expect(there.ids()).toHaveLength(2)
    expect(there.shown()).toEqual(['Bröd 3 st', 'mjölk 2 l'])
  })

  it('takes a thing that the pantry knows by both names as the same', async () => {
    const { add, ask, elin, household_id, there, sync, shown } = openLink()
    const things = [{ name: 'Fil', other_names: ['Filmjölk'] }]
    await ask(elin, 'add_things', { household_id, things })
    await add(elin, 'Fil', 1, 'l')
    there.add('Filmjölk', { amount: 1, unit: 'l' })
    await sync()

    expect(await sync()).toMatchObject({ is_in_step: true, has_sent: false })
    expect(shown()).toEqual(['Fil 1 l'])
    expect(there.shown()).toEqual(['Filmjölk 1 l'])
  })

  it('gives ICA the Swedish names, whatever language the list is in', async () => {
    const { add, ask, elin, household_id, list_id, there, sync, items } = openLink()
    const things = [
      { name: 'Mjölk', lang_names: [{ lang: 'en' as const, name: 'Milk' }] },
      { name: 'Flour', lang_names: [{ lang: 'sv' as const, name: 'Vetemjöl' }] },
    ]
    await ask(elin, 'add_things', { household_id, things })
    await ask(elin, 'update_list', { list_id, lang: 'en' })
    await add(elin, 'Milk', 2, 'l')
    await add(elin, 'Flour')
    there.add('mjölk')
    there.add('Smör')
    await sync()

    expect(await sync()).toMatchObject({ is_in_step: true, has_sent: false })
    expect(there.shown()).toEqual(['Smör', 'Vetemjöl', 'mjölk 2 l'])
    expect(
      items()
        .toSorted((one, other) => one.name.localeCompare(other.name))
        .map(({ name, name_here }) => [name, name_here]),
    ).toEqual([
      ['Flour', undefined],
      ['Milk', undefined],
      ['Smör', undefined],
    ])
  })

  it('changes the name at ICA when a thing gets one in Swedish, and takes a change there', async () => {
    const { add, ask, elin, household_id, there, sync, items } = openLink()
    const { changes } = await ask(elin, 'add_things', { household_id, things: [{ name: 'Flour' }] })
    await add(elin, 'Flour', 1, 'kg')
    await sync()
    expect(there.shown()).toEqual(['Flour 1 kg'])

    const lang_names = [{ lang: 'sv' as const, name: 'Vetemjöl' }]
    await ask(elin, 'update_thing', { thing_id: changes[0]?.id ?? '', lang_names })
    await sync()
    expect(there.shown()).toEqual(['Vetemjöl 1 kg'])

    there.change(there.idOf('Vetemjöl'), { name: 'Rågmjöl' })
    await sync()
    expect(await sync()).toMatchObject({ is_in_step: true, has_sent: false })
    expect(there.shown()).toEqual(['Rågmjöl 1 kg'])
    expect(items()).toMatchObject([{ name: 'Rågmjöl', thing_id: null }])
  })

  it('keeps the Swedish name at ICA when the name in the language of the list is corrected', async () => {
    const { add, ask, elin, household_id, list_id, there, sync } = openLink()
    const named = (name: string) => ({ lang_names: [{ lang: 'en' as const, name }] })
    const { changes } = await ask(elin, 'add_things', {
      household_id,
      things: [{ name: 'Mjölk', ...named('Mlik') }],
    })
    await ask(elin, 'update_list', { list_id, lang: 'en' })
    await add(elin, 'Mlik')
    await sync()
    await ask(elin, 'update_thing', { thing_id: changes[0]?.id ?? '', ...named('Milk') })

    expect(await sync()).toMatchObject({ is_in_step: true, has_sent: false })
    expect(there.shown()).toEqual(['Mjölk'])
  })

  it('keeps the Swedish name at ICA when the thing is merged into one with another main name', async () => {
    const { add, ask, elin, household_id, list_id, there, sync } = openLink()
    const { changes } = await ask(elin, 'add_things', {
      household_id,
      things: [{ name: 'Whole milk' }, { name: 'Milk', lang_names: [{ lang: 'sv', name: 'Mjölk' }] }],
    })
    const [thing_id = '', other_id = ''] = changes.map(({ id }) => id)
    await ask(elin, 'update_list', { list_id, lang: 'en' })
    await add(elin, 'Milk')
    await sync()
    await ask(elin, 'merge_things', { thing_id, other_id })

    expect(await sync()).toMatchObject({ is_in_step: true, has_sent: false })
    expect(there.shown()).toEqual(['Mjölk'])
  })

  it('leaves what was written on a list as it is at ICA too when the thing is called something else', async () => {
    const { add, ask, elin, household_id, list_id, there, sync } = openLink()
    const { changes } = await ask(elin, 'add_things', { household_id, things: [{ name: 'Ost' }] })
    const change = (input: Omit<InputOf<'update_thing'>, 'thing_id'>) =>
      ask(elin, 'update_thing', { thing_id: changes[0]?.id ?? '', ...input })
    await add(elin, 'Ost')
    await sync()
    await change({ name: 'Prästost' })
    await sync()
    expect(there.shown()).toEqual(['Ost'])

    await change({ lang_names: [{ lang: 'sv', name: 'Hushållsost' }] })
    await sync()
    expect(there.shown()).toEqual(['Hushållsost'])

    await change({ lang_names: [{ lang: 'sv', name: '' }] })
    await ask(elin, 'update_list', { list_id, lang: 'sv' })
    await sync()
    expect(there.shown()).toEqual(['Prästost'])
  })

  it('leaves what is ticked already alone on both sides', async () => {
    const { add, elin, ask, on, there, sync, shown } = openLink()
    await add(elin, 'Mjölk')
    await ask(elin, 'tick_item', on('Mjölk'))
    there.add('Kaffe', { is_ticked: true })
    await sync()

    expect(shown()).toEqual(['x Mjölk'])
    expect(there.shown()).toEqual(['x Kaffe'])
  })

  it('makes one thing of two rows with the same name', async () => {
    const { there, sync, shown } = openLink()
    there.add('Mjölk', { amount: 1, unit: 'l' })
    there.add('mjölk', { amount: 2, unit: 'l' })
    await sync()

    expect(shown()).toEqual(['Mjölk 3 l'])
    expect(there.shown()).toEqual(['Mjölk 3 l'])
  })

  it('reads an amount that is written in the name, and leaves the text as it is', async () => {
    const { there, sync, shown } = openLink()
    there.add('2 l mjölk')
    await sync()
    await sync()

    expect(shown()).toEqual(['mjölk 2 l'])
    expect(there.shown()).toEqual(['2 l mjölk'])
  })

  it('moves the amount out of the name when it changes here, unless the number belongs to the name', async () => {
    const { add, ask, elin, on, there, sync, shown } = openLink()
    there.add('2 l mjölk')
    await add(elin, '7 up')
    await sync()
    await ask(elin, 'set_item_amount', { ...on('mjölk'), amount: 3, unit: 'l' })
    await ask(elin, 'set_item_amount', { ...on('7 up'), amount: 6, unit: null })
    await sync()

    expect(there.shown()).toEqual(['7 up 6 st', 'mjölk 3 l'])
    expect(shown()).toEqual(there.shown())
  })

  it('keeps the amount that was written in the name when the name changes here', async () => {
    const { ask, elin, on, there, sync, shown } = openLink()
    there.add('2 l mjölk')
    there.add('Bröd')
    await sync()
    await ask(elin, 'update_item', { ...on('mjölk'), name: 'Havremjölk' })
    await ask(elin, 'update_item', { ...on('Bröd'), name: 'Limpa' })
    await sync()
    await sync()

    expect(shown()).toEqual(['Havremjölk 2 l', 'Limpa'])
    expect(there.shown()).toEqual(shown())
  })
})

describe('later', () => {
  const linked = async () => {
    const link = openLink()
    await link.add(link.elin, 'Mjölk', 2, 'l')
    await link.add(link.maja, 'Bröd')
    await link.sync()

    return link
  }

  it('sends nothing when nothing has changed', async () => {
    const { sync, there, changesDuring } = await linked()
    const before = there.sent.length

    expect(await changesDuring(sync)).toEqual([])
    expect(there.sent).toHaveLength(before)
  })

  it('takes over ticks, amounts, names and new things from ICA', async () => {
    const { there, sync, shown, item, elin } = await linked()
    there.change(there.idOf('Mjölk'), { is_ticked: true, amount: 3 })
    there.change(there.idOf('Bröd'), { name: 'Rågbröd' })
    there.add('Ost')
    await sync()

    expect(shown()).toEqual(['Ost', 'Rågbröd', 'x Mjölk 3 l'])
    expect(item('Mjölk').ticks).toMatchObject([{ by: { account_id: elin.id, through: 'ICA' } }])
  })

  it('sends ticks, amounts and names to ICA', async () => {
    const { ask, maja, on, there, sync, shown } = await linked()
    await ask(maja, 'tick_item', on('Mjölk'))
    await ask(maja, 'set_item_amount', { ...on('Bröd'), amount: 2, unit: null })
    await ask(maja, 'update_item', { ...on('Bröd'), name: 'Rågbröd' })
    await sync()

    expect(there.shown()).toEqual(['Rågbröd 2 st', 'x Mjölk 2 l'])
    expect(shown()).toEqual(there.shown())
  })

  it('makes two rows one at ICA too when somebody merges them here', async () => {
    const { ask, add, maja, on, there, sync, shown } = await linked()
    await add(maja, 'Milk', 5, 'dl')
    await sync()
    await ask(maja, 'merge_items', { ...on('Mjölk'), other_id: on('Milk').item_id })
    await sync()

    expect(there.shown()).toEqual(['Bröd', 'Mjölk 2.5 l'])
    expect(shown()).toEqual(there.shown())
  })

  it.each([
    [
      'ticked',
      (there: ReturnType<typeof openLink>['there'], id: string) => there.change(id, { is_ticked: true }),
    ],
    ['removed', (there: ReturnType<typeof openLink>['there'], id: string) => there.remove(id)],
  ])('leaves the merged one alone when the other is %s at ICA', async (_, act) => {
    const { ask, add, maja, on, there, sync, shown } = await linked()
    await add(maja, 'Milk', 5, 'dl')
    await sync()
    const row = there.idOf('Milk')
    await ask(maja, 'merge_items', { ...on('Mjölk'), other_id: on('Milk').item_id })
    act(there, row)
    await sync()
    await sync()

    expect(shown()).toEqual(['Bröd', 'Mjölk 2.5 l'])
    expect(there.shown()).toEqual(shown())
  })

  it('puts a new row at ICA when an amount is taken off, since ICA does not take it off a row', async () => {
    const { ask, maja, on, there, sync, shown } = await linked()
    const before = there.idOf('Mjölk')
    await ask(maja, 'set_item_amount', { ...on('Mjölk'), amount: null, unit: null })

    expect(await sync()).toMatchObject({ is_in_step: true })
    expect(there.shown()).toEqual(['Bröd', 'Mjölk'])
    expect(shown()).toEqual(there.shown())
    expect(there.idOf('Mjölk')).not.toBe(before)
  })

  it('puts a new row at ICA when a thing gets another name, since ICA only sorts new rows by name', async () => {
    const { ask, maja, on, there, sync, shown } = await linked()
    const [bread, milk] = [there.idOf('Bröd'), there.idOf('Mjölk')]
    await ask(maja, 'update_item', { ...on('Bröd'), name: 'Bananer' })
    await ask(maja, 'update_item', { ...on('Mjölk'), name: 'mjölk' })

    expect(await sync()).toMatchObject({ is_in_step: true })
    expect(there.shown()).toEqual(['Bananer', 'mjölk 2 l'])
    expect(shown()).toEqual(there.shown())
    expect(there.idOf('Bananer')).not.toBe(bread)
    expect(there.idOf('mjölk')).toBe(milk)
  })

  it('takes over that an amount is taken off at ICA', async () => {
    const { there, sync, shown } = await linked()
    there.change(there.idOf('Mjölk'), { amount: null, unit: null })
    await sync()

    expect(shown()).toEqual(['Bröd', 'Mjölk'])
  })

  it('unticks on both sides', async () => {
    const { ask, maja, on, there, sync, shown } = await linked()
    await ask(maja, 'tick_item', on('Mjölk'))
    there.change(there.idOf('Bröd'), { is_ticked: true })
    await sync()
    await ask(maja, 'untick_item', on('Mjölk'))
    there.change(there.idOf('Bröd'), { is_ticked: false })
    await sync()

    expect(shown()).toEqual(['Bröd', 'Mjölk 2 l'])
    expect(there.shown()).toEqual(shown())
  })

  it('keeps ours when both have changed the same, and both when they changed different things', async () => {
    const { ask, maja, on, there, sync, shown } = await linked()
    await ask(maja, 'set_item_amount', { ...on('Mjölk'), amount: 4, unit: 'l' })
    there.change(there.idOf('Mjölk'), { amount: 5, name: 'Havremjölk' })
    await sync()

    expect(shown()).toEqual(['Bröd', 'Havremjölk 4 l'])
    expect(there.shown()).toEqual(shown())
  })

  it('removes on both sides', async () => {
    const { ask, maja, on, there, sync, shown } = await linked()
    await ask(maja, 'remove_item', on('Mjölk'))
    there.remove(there.idOf('Bröd'))
    await sync()

    expect(shown()).toEqual([])
    expect(there.shown()).toEqual([])
  })

  it('keeps a thing that somebody else has commented on, and puts it back at ICA', async () => {
    const { ask, maja, on, there, sync, item } = await linked()
    await ask(maja, 'add_comment', { item_id: on('Mjölk').item_id, text: 'Den röda' })
    await sync()
    there.remove(there.idOf('Mjölk'))
    await sync()

    expect(item('Mjölk').kept).toMatchObject({ removal: { by: { through: 'ICA' } } })
    expect(there.shown()).toEqual(['Bröd', 'Mjölk 2 l'])
  })

  it('removes a kept thing when it is removed at ICA once more', async () => {
    const { ask, maja, on, there, sync, shown } = await linked()
    await ask(maja, 'add_comment', { item_id: on('Mjölk').item_id, text: 'Den röda' })
    there.remove(there.idOf('Mjölk'))
    await sync()
    there.remove(there.idOf('Mjölk'))
    await sync()

    expect(shown()).toEqual(['Bröd'])
    expect(there.shown()).toEqual(['Bröd'])
  })

  it('keeps a thing that was changed here after ICA was last read', async () => {
    const { ask, maja, on, there, sync, item } = await linked()
    await ask(maja, 'set_item_amount', { ...on('Mjölk'), amount: 4, unit: 'l' })
    there.remove(there.idOf('Mjölk'))
    await sync()

    expect(item('Mjölk').kept).not.toBeNull()
    expect(there.shown()).toEqual(['Bröd', 'Mjölk 4 l'])
  })

  it('brings a thing that was ticked back as it is at ICA, when it was both unticked and changed there', async () => {
    const { ask, elin, on, there, sync, shown } = await linked()
    await ask(elin, 'tick_item', on('Mjölk'))
    await sync()
    await ask(elin, 'remove_item', on('Mjölk'))
    there.change(there.idOf('Mjölk'), { amount: 3, is_ticked: false })
    await sync()

    expect(await sync()).toMatchObject({ is_in_step: true })
    expect(there.shown()).toEqual(['Bröd', 'Mjölk 3 l'])
    expect(shown()).toEqual(there.shown())
  })

  it('does not bring a thing back because it was ticked at ICA', async () => {
    const { ask, maja, on, there, sync, shown } = await linked()
    await ask(maja, 'remove_item', on('Mjölk'))
    there.change(there.idOf('Mjölk'), { is_ticked: true })
    await sync()

    expect(shown()).toEqual(['Bröd'])
    expect(there.shown()).toEqual(['Bröd'])
  })

  it('waits before it believes that most of the list is gone', async () => {
    const { add, elin, there, sync, syncFor, shown } = await linked()
    for (const name of ['Ost', 'Smör', 'Kaffe', 'Te']) await add(elin, name)
    await sync()
    for (const id of there.ids()) there.remove(id)

    expect(await sync()).toMatchObject({ is_in_step: false, has_more: true })
    expect(shown()).toHaveLength(6)
    expect(there.shown()).toEqual([])
    expect(await syncFor(4)).toMatchObject({ is_in_step: true, has_more: false })
    expect(shown()).toEqual([])
  })

  it('does not believe it after two empty answers, however long it was between them', async () => {
    const { add, elin, there, sync, shown, wait } = await linked()
    for (const name of ['Ost', 'Smör', 'Kaffe', 'Te']) await add(elin, name)
    await sync()
    const { read } = there.ica
    there.ica.read = () => Promise.resolve({ name: 'Hemma', rows: [] })
    await sync()
    wait(10)
    await sync()
    expect(shown()).toHaveLength(6)
    there.ica.read = read
    await sync()

    expect(shown()).toHaveLength(6)
    expect(there.shown()).toHaveLength(6)
  })

  it.each([2, 6])('loses none of %i things when ICA says once that its list is empty', async (count) => {
    const { add, elin, there, sync, shown, items, wait } = await linked()
    for (const name of ['Ost', 'Smör', 'Kaffe', 'Te'].slice(0, count - 2)) await add(elin, name)
    await sync()
    const before = shown()
    const ids = items().map(({ id }) => id)
    const read = there.ica.read
    there.ica.read = () => Promise.resolve({ name: 'Handla', rows: [] })
    await sync()
    there.ica.read = read
    wait(4)
    await sync()

    expect(shown()).toEqual(before)
    expect(there.shown()).toEqual(before)
    expect(items().map(({ id }) => id)).toEqual(ids)
  })

  it('loses nothing that is ticked either', async () => {
    const { ask, elin, on, there, sync, shown, wait } = await linked()
    await ask(elin, 'tick_item', on('Mjölk'))
    await ask(elin, 'tick_item', on('Bröd'))
    await sync()
    const { read } = there.ica
    there.ica.read = () => Promise.resolve({ name: 'Hemma', rows: [] })
    await sync()
    there.ica.read = read
    wait(4)
    await sync()

    expect(shown()).toEqual(['x Bröd', 'x Mjölk 2 l'])
  })

  it('goes on waiting when something is added here after the list at ICA was empty', async () => {
    const { add, maja, there, sync, syncFor, shown } = await linked()
    for (const id of there.ids()) there.remove(id)
    await sync()
    await add(maja, 'Ost')
    await sync()
    await sync()

    expect(there.shown()).toEqual(['Ost'])
    expect(shown()).toEqual(['Bröd', 'Mjölk 2 l', 'Ost'])
    expect(await syncFor(4)).toMatchObject({ is_in_step: true, has_more: false })
    expect(shown()).toEqual(['Ost'])
  })

  it('does not bring back what was removed here when the list at ICA is empty for a moment', async () => {
    const { add, ask, maja, on, there, sync, shown } = await linked()
    await add(maja, 'Ost')
    await sync()
    await ask(maja, 'remove_item', on('Mjölk'))
    const { read } = there.ica
    there.ica.read = () => Promise.resolve({ name: 'Hemma', rows: [] })
    await sync()
    there.ica.read = read
    await sync()

    expect(await sync()).toMatchObject({ is_in_step: true })
    expect(shown()).toEqual(['Bröd', 'Ost'])
    expect(there.shown()).toEqual(['Bröd', 'Ost'])
  })

  it('takes both of two things off when the list at ICA stays empty', async () => {
    const { there, sync, syncFor, shown } = await linked()
    for (const id of there.ids()) there.remove(id)
    await sync()

    expect(shown()).toHaveLength(2)
    expect(await syncFor(4)).toMatchObject({ is_in_step: true, has_more: false })
    expect(shown()).toEqual([])
    expect(there.shown()).toEqual([])
  })

  it.each([3, 6, 9])(
    'starts a new list at ICA when all %i things there were removed first',
    async (count) => {
      const { add, elin, there, sync, syncFor, shown } = await linked()
      const more = ['Ost', 'Smör', 'Kaffe', 'Te', 'Lök', 'Ägg', 'Dill'].slice(0, count - 2)
      for (const name of more) await add(elin, name)
      await sync()
      for (const id of there.ids()) there.remove(id)
      there.add('Mjölk', { amount: 3, unit: 'l' })
      there.add('Bröd')
      there.add('Glass')
      await sync()

      expect(there.shown()).toEqual(['Bröd', 'Glass', 'Mjölk 3 l'])
      expect(await syncFor(5)).toMatchObject({ is_in_step: true })
      expect(there.shown()).toEqual(['Bröd', 'Glass', 'Mjölk 3 l'])
      expect(shown()).toEqual(there.shown())
    },
  )

  it('takes what was bought off, and adds it anew, when a new list at ICA has it too', async () => {
    const { add, ask, elin, on, item, there, sync, syncFor, shown } = await linked()
    for (const name of ['Ost', 'Smör', 'Kaffe', 'Te', 'Lök']) await add(elin, name)
    await ask(elin, 'tick_item', on('Mjölk'))
    await sync()
    const before = item('Mjölk').id
    for (const id of there.ids()) there.remove(id)
    there.add('Mjölk', { amount: 1, unit: 'l' })
    await sync()

    expect(item('Mjölk').id).not.toBe(before)
    expect(there.shown()).toEqual(['Mjölk 1 l'])
    await syncFor(5)
    expect(shown()).toEqual(['Mjölk 1 l'])
    expect(there.shown()).toEqual(['Mjölk 1 l'])
  })

  it('keeps what the same person did here after ICA was last read, though the row is gone there', async () => {
    const { ask, elin, on, there, sync, item, wait } = await linked()
    there.add('Ost')
    await sync()
    there.remove(there.idOf('Mjölk'))
    there.remove(there.idOf('Bröd'))
    wait(60 * 60)
    await ask(elin, 'set_item_amount', { ...on('Mjölk'), amount: 3, unit: 'l' })
    await sync()

    expect(there.shown()).toEqual(['Mjölk 3 l', 'Ost'])
    expect(item('Mjölk').kept).toBeNull()
    expect(await sync()).toMatchObject({ is_in_step: true })
  })

  it('keeps it also while it waits before it believes that much is gone', async () => {
    const { add, ask, elin, maja, on, there, sync, syncFor, shown } = await linked()
    for (const name of ['Ost', 'Smör', 'Kaffe', 'Te']) await add(elin, name)
    await sync()
    for (const id of there.ids()) there.remove(id)
    await syncFor(2)
    await ask(elin, 'set_item_amount', { ...on('Mjölk'), amount: 3, unit: 'l' })
    await ask(elin, 'tick_item', on('Ost'))
    await ask(maja, 'tick_item', on('Te'))
    await syncFor(5)

    expect(shown()).toEqual(['Mjölk 3 l', 'x Ost', 'x Te'])
    expect(there.shown()).toEqual(['Mjölk 3 l'])
  })

  it('takes away what the same person changed here before the row was removed at ICA', async () => {
    const { ask, elin, on, there, sync, shown } = await linked()
    await ask(elin, 'set_item_amount', { ...on('Mjölk'), amount: 3, unit: 'l' })
    await sync()
    there.remove(there.idOf('Mjölk'))
    await sync()

    expect(shown()).toEqual(['Bröd'])
    expect(there.shown()).toEqual(['Bröd'])
  })

  it('writes over what somebody changed in the same row at ICA in the moment it is sent', async () => {
    const { ask, maja, on, there, sync, shown } = await linked()
    await ask(maja, 'set_item_amount', { ...on('Mjölk'), amount: 4, unit: 'l' })
    there.between.push(
      () => undefined,
      () => there.change(there.idOf('Mjölk'), { is_ticked: true }),
    )
    await sync()

    expect(there.shown()).toEqual(['Bröd', 'Mjölk 4 l'])
    expect(shown()).toEqual(there.shown())
  })

  it('does not make a row twice when the answer to the first was lost', async () => {
    const { add, elin, there, sync, shown } = await linked()
    await add(elin, 'Ost')
    const { send } = there.ica
    there.ica.send = async (sending) => {
      await send(sending)
      throw new Error('The line broke')
    }
    await expect(sync()).rejects.toThrow('The line broke')
    there.ica.send = send
    await sync()

    expect(there.shown()).toEqual(['Bröd', 'Mjölk 2 l', 'Ost'])
    expect(shown()).toEqual(there.shown())
  })

  it('sends what is taken back here after two answers in a row were lost', async () => {
    const { add, ask, elin, on, there, sync, shown } = await linked()
    const { send } = there.ica
    there.ica.send = async (sending) => {
      await send(sending)
      throw new Error('The line broke')
    }
    await ask(elin, 'tick_item', on('Mjölk'))
    await expect(sync()).rejects.toThrow('The line broke')
    await add(elin, 'Ost')
    await expect(sync()).rejects.toThrow('The line broke')
    there.ica.send = send
    await ask(elin, 'untick_item', on('Mjölk'))

    expect(await sync()).toMatchObject({ is_in_step: true })
    expect(there.shown()).toEqual(['Bröd', 'Mjölk 2 l', 'Ost'])
    expect(shown()).toEqual(there.shown())
  })

  it.each([
    ['taken back', { is_ticked: false }, ['Bröd', 'Mjölk 2 l', 'Ost']],
    ['taken off', null, ['Bröd', 'Ost']],
  ])('takes over what is %s at ICA after two answers in a row were lost', async (_, to, both) => {
    const { add, ask, elin, maja, on, there, sync, syncFor, shown } = await linked()
    const { send } = there.ica
    there.ica.send = async (sending) => {
      await send(sending)
      throw new Error('The line broke')
    }
    await ask(maja, 'tick_item', on('Mjölk'))
    await expect(sync()).rejects.toThrow('The line broke')
    await add(elin, 'Ost')
    await expect(sync()).rejects.toThrow('The line broke')
    there.ica.send = send
    const id = there.idOf('Mjölk')
    if (to === null) there.remove(id)
    else there.change(id, to)
    await syncFor(5)

    expect(shown()).toEqual(both)
    expect(there.shown()).toEqual(shown())
  })

  it('sends an amount that is taken back here, after another was lost and ICA has got one of its own', async () => {
    const { ask, elin, on, there, sync, shown } = await linked()
    const { send } = there.ica
    const amount = (to: number | null) =>
      ask(elin, 'set_item_amount', { ...on('Bröd'), amount: to, unit: to === null ? null : 'st' })
    there.ica.send = () => Promise.reject(new Error('The line broke'))
    await amount(1)
    there.change(there.idOf('Bröd'), { amount: 2, unit: 'st' })
    await expect(sync()).rejects.toThrow('The line broke')
    await amount(null)
    there.ica.send = send
    await sync()

    expect(await sync()).toMatchObject({ is_in_step: true })
    expect(there.shown()).toEqual(['Bröd', 'Mjölk 2 l'])
    expect(shown()).toEqual(there.shown())
  })

  it('sends an amount that is taken back here, after somebody at ICA wrote over the one that was sent', async () => {
    const { ask, elin, on, there, sync, shown } = await linked()
    const amount = (to: number | null) =>
      ask(elin, 'set_item_amount', { ...on('Bröd'), amount: to, unit: to === null ? null : 'st' })
    await amount(1)
    there.between.push(
      () => undefined,
      () => undefined,
      () => there.change(there.idOf('Bröd'), { amount: 2, unit: 'st' }),
    )
    await sync()
    await amount(null)
    await sync()

    expect(await sync()).toMatchObject({ is_in_step: true })
    expect(there.shown()).toEqual(['Bröd', 'Mjölk 2 l'])
    expect(shown()).toEqual(there.shown())
  })

  it('ticks off at ICA what was added there after ours never came', async () => {
    const { add, ask, elin, on, there, sync, shown } = await linked()
    const { send } = there.ica
    const isLost = () => expect(sync()).rejects.toThrow('The line broke')
    there.ica.send = () => Promise.reject(new Error('The line broke'))
    await add(elin, 'Ost')
    await isLost()
    await ask(elin, 'tick_item', on('Ost'))
    await isLost()
    there.add('Ost', { amount: 2, unit: 'st' })
    await add(elin, 'Te')
    await isLost()
    const meanwhile = shown()
    await ask(elin, 'tick_item', on('Ost'))
    there.ica.send = send

    expect(await sync()).toMatchObject({ is_in_step: true })
    expect(meanwhile).toContain('Ost 2 st')
    expect(shown()).toContain('x Ost 2 st')
    expect(there.shown()).toEqual(shown())
  })

  it('sends again when somebody changes the same at ICA while it is sent', async () => {
    const { ask, maja, on, there, sync, shown } = await linked()
    await ask(maja, 'set_item_amount', { ...on('Mjölk'), amount: 4, unit: 'l' })
    const { read } = there.ica
    const reads = { count: 0 }
    there.ica.read = () => {
      reads.count += 1
      if (reads.count === 2) there.change(there.idOf('Mjölk'), { amount: 9 })

      return read()
    }

    expect(await sync()).toMatchObject({ is_in_step: false })
    expect(await sync()).toMatchObject({ is_in_step: true })
    expect(there.shown()).toEqual(['Bröd', 'Mjölk 4 l'])
    expect(shown()).toEqual(there.shown())
  })

  it('gives in when ICA always writes something in its own way, and leaves ours as it is', async () => {
    const { add, elin, there, sync, shown } = await linked()
    await add(elin, 'Ost', 500, 'g')
    await add(elin, 'Ost', 2, 'pkt')
    const { send } = there.ica
    there.ica.send = async (sending) => {
      await send(sending)
      there.change(there.idOf('Ost'), { unit: 'g' })
    }
    const again = { is_in_step: false, has_sent: true }

    expect(await sync()).toMatchObject(again)
    expect(await sync()).toMatchObject(again)
    expect(await sync()).toMatchObject({ is_in_step: true, has_sent: true })
    expect(await sync()).toMatchObject({ is_in_step: true, has_sent: false })
    expect(shown()).toContain('Ost 500 g + 2 pkt')
    expect(there.shown()).toContain('Ost 500 g')
  })

  it('touches neither list when the person cannot see ours any more', async () => {
    const { sten, there, syncAs, add, elin } = await linked()
    await add(elin, 'Ost')
    const before = there.shown()

    expect(await syncAs(sten)).toBe('cannot_see')
    expect(there.shown()).toEqual(before)
  })
})

const randomFrom = (seed: number) => {
  const state = { at: seed }

  return (below: number): number => {
    state.at = (state.at * 1103515245 + 12345) % 2147483648

    return Math.floor((state.at / 2147483648) * below)
  }
}

const NAMES = ['Mjölk', 'Bröd', 'Smör', 'Ost', 'Kaffe', 'Te', 'Ägg', 'Lök']
const UNITS = ['l', 'st', 'g', 'paket', undefined]

const losing = ({ ica }: ReturnType<typeof openLink>['there'], random: (below: number) => number) => {
  const { read, send } = ica
  const line = { is_bad: true, has_sent: false }
  const isLost = () => line.is_bad && random(4) === 0

  ica.send = async (sending) => {
    if (isLost()) throw new Error('It was never sent')
    await send(sending)
    line.has_sent = true
    if (isLost()) throw new Error('The answer was lost')
  }
  ica.read = async () => {
    const reading = await read()
    const is_lost = line.has_sent && isLost()
    line.has_sent = false
    if (is_lost) throw new Error('It could not be read again')

    return reading
  }

  return line
}

describe('whatever happens', () => {
  it.each(
    [false, true].flatMap((is_bad) =>
      Array.from({ length: is_bad ? 20 : 40 }, (_, at) => ({ seed: at + 1, is_bad })),
    ),
  )(
    'ends with the same on both sides, also when answers are lost ($seed, $is_bad)',
    async ({ seed, is_bad }) => {
      const link = openLink()
      const { there, sync, items, shown, ask, elin, maja, nils, list_id, add } = link
      const random = randomFrom(seed)
      const line = is_bad ? losing(there, randomFrom(seed + 1000)) : undefined
      const oneOf = <One>(all: readonly One[]): One | undefined => all[random(all.length)]

      const actHere = async () => {
        const who = oneOf([elin, maja, nils]) ?? elin
        const found = oneOf(items())
        const what = random(9)
        if (what < 2 || found === undefined) {
          const amount = random(2) === 0 ? undefined : random(5) + 1

          return add(who, oneOf(NAMES) ?? 'Mjölk', amount, amount === undefined ? undefined : oneOf(UNITS))
        }
        const on = { list_id, item_id: found.id }
        const setAmount = () =>
          ask(who, 'set_item_amount', { ...on, amount: random(6) || null, unit: oneOf(UNITS) ?? null })
        const acts = [
          () => ask(who, 'tick_item', on),
          () => ask(who, 'untick_item', on),
          () => ask(who, 'remove_item', on),
          () => ask(who, 'add_comment', { item_id: found.id, text: 'Den röda' }),
          () => ask(who, 'update_item', { ...on, name: `${found.name} ${'abc'.charAt(random(3))}` }),
          () => ask(who, 'merge_items', { ...on, other_id: oneOf(items())?.id ?? found.id }),
        ]

        return (acts[what - 2] ?? setAmount)()
      }
      const quantityThere = () => {
        const amount = random(6)

        return amount === 0 ? { amount: null, unit: null } : { amount, unit: oneOf(UNITS) ?? null }
      }
      const actThere = () => {
        const id = oneOf(there.ids())
        const what = random(6)
        if (what < 2 || id === undefined) {
          const amount = random(2) === 0 ? null : random(5) + 1
          there.add(oneOf(NAMES) ?? 'Mjölk', {
            amount,
            unit: amount === null ? null : (oneOf(UNITS) ?? null),
          })
        } else if (what === 2) there.change(id, { is_ticked: random(2) === 0 })
        else if (what === 3) there.remove(id)
        else if (what === 4) {
          there.change(id, { name: `${oneOf(NAMES) ?? 'Mjölk'} ${'abc'.charAt(random(3))}` })
        } else there.change(id, quantityThere())
      }
      const act = async () => {
        if (random(2) === 0) await actHere()
        else actThere()
      }

      for (let round = 0; round < 25; round += 1) {
        for (let times = random(4); times > 0; times -= 1) await act()
        there.between.push(
          ...[random(3), random(3), random(3)].map((one) => (one === 0 ? act : () => undefined)),
        )
        await sync().catch((failure: unknown) => {
          if (line === undefined) throw failure
        })
      }
      if (line !== undefined) line.is_bad = false
      there.between.length = 0
      await link.syncFor(12)

      const { pairs } = link.kept.agreed
      const known = new Set(pairs.map(({ row_id }) => row_id))
      const loose = there.ids().filter((id) => !known.has(id))
      const open = (all: readonly string[]) =>
        all
          .filter((one) => !one.startsWith('x '))
          .map((one) => one.replace(/ paket$/, ' pkt').replace(/( [1-9])$/, '$1 st'))
          .toSorted()

      expect(await sync()).toMatchObject({ is_in_step: true })
      expect(open(there.shown())).toEqual(open(shown()))
      expect(loose.every((id) => there.isTicked(id))).toBe(true)
      const sent = there.sent.length
      expect(await link.changesDuring(sync)).toEqual([])
      expect(there.sent).toHaveLength(sent)
    },
  )
})
