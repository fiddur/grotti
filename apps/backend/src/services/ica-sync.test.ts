import { describe, expect, it } from 'vitest'

import type { Someone } from '../testing/people.ts'
import type { Agreed } from './ica-rules.ts'

import { openHouse } from '../testing/house.ts'
import { openIcaList } from '../testing/ica-list.ts'
import { isForIca, NOTHING_AGREED, oursOf } from './ica-rules.ts'
import { syncOnce } from './ica-sync.ts'
import { itemsOn } from './items.ts'

const openLink = () => {
  const clock = { at: Date.parse('2026-12-28T08:00:00.000Z') }
  const house = openHouse({
    now: () => {
      clock.at += 1000

      return new Date(clock.at)
    },
  })
  const { deps, db, elin, list_id, ask } = house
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

  it('does not bring a thing back because it was ticked at ICA', async () => {
    const { ask, maja, on, there, sync, shown } = await linked()
    await ask(maja, 'remove_item', on('Mjölk'))
    there.change(there.idOf('Mjölk'), { is_ticked: true })
    await sync()

    expect(shown()).toEqual(['Bröd'])
    expect(there.shown()).toEqual(['Bröd'])
  })

  it('waits before it believes that most of the list is gone', async () => {
    const { add, elin, there, sync, shown, wait } = await linked()
    for (const name of ['Ost', 'Smör', 'Kaffe', 'Te']) await add(elin, name)
    await sync()
    for (const id of there.ids()) there.remove(id)

    expect(await sync()).toMatchObject({ is_in_step: false })
    expect(shown()).toHaveLength(6)
    expect(there.shown()).toEqual([])
    wait(4)
    expect(await sync()).toMatchObject({ is_in_step: true })
    expect(shown()).toEqual([])
  })

  it('loses nothing when the list at ICA is only empty for a moment', async () => {
    const { add, elin, there, sync, shown, wait } = await linked()
    for (const name of ['Ost', 'Smör', 'Kaffe', 'Te']) await add(elin, name)
    await sync()
    const before = shown()
    const read = there.ica.read
    there.ica.read = () => Promise.resolve([])
    await sync()
    there.ica.read = read
    wait(4)
    await sync()

    expect(shown()).toEqual(before)
    expect(there.shown()).toEqual(before)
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

describe('whatever happens', () => {
  it.each(Array.from({ length: 40 }, (_, at) => at + 1))(
    'ends with the same on both sides (%i)',
    async (seed) => {
      const link = openLink()
      const { there, sync, items, shown, ask, elin, maja, nils, list_id, add } = link
      const random = randomFrom(seed)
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
        await sync()
      }
      there.between.length = 0
      link.wait(4)
      await sync()
      link.wait(4)
      await sync()
      await sync()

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
