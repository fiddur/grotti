import type { Lang } from '@grotti/shared'

import { sayIn } from '@grotti/shared'
import { expect, it } from 'vitest'

import { makeApp } from '../../../backend/src/testing/people.ts'
import { shownIn } from '../copy/shown.ts'
import { openBrowser, openTimedHouse } from '../testing/browsers.ts'
import { figuresIn, figuresOf } from './figures.ts'

const open = async () => {
  const house = openTimedHouse()
  const { household_id, list_id } = house
  const app = makeApp(house.deps, house.elin, { rights: ['lists:write'], lists: 'every' })
  const need = (name: string, amount?: number, label?: string) => ({
    key: `${name}/${label}`,
    name,
    ...(amount === undefined ? {} : { amount, unit: 'kg' }),
    ...(label === undefined ? {} : { label }),
  })
  await house.ask(house.elin, 'add_things', {
    household_id,
    things: [
      { name: 'Ris', stock: [{ amount: 2, unit: 'kg' }] },
      { name: 'Olja', stock: [{ level: 'plenty' }] },
      { name: 'Salt', stock: [{ level: 'some' }] },
      { name: 'Kikärtor', stock: [{ level: 'out' }] },
      { name: 'Havregryn' },
    ],
  })
  const send = (rice: number) =>
    house.ask(app, 'replace_needs', {
      list_id,
      needs: [
        need('Ris', rice, 'Gryta'),
        need('Olja', 3),
        need('Salt', 1),
        need('Kikärtor', 6),
        need('Havregryn', 4),
        need('Kaffe', undefined, '14 vill ha'),
        need('Ljus'),
      ],
    })
  await send(5)
  await house.ask(house.elin, 'add_items', { list_id, items: [{ name: 'Mjölk' }] })
  const elin = openBrowser(house, house.elin)
  await elin.catchUp()
  const says = (name: string, lang: Lang = 'sv') => {
    const copy = elin.store.now()
    const { lists, pantries } = shownIn(copy)
    const shown = lists.find(({ list }) => list.id === list_id)
    const item = shown?.items.find((one) => one.name === name)
    if (shown === undefined || item === undefined) throw new Error(`No ${name}`)
    const here = { lang, copy, pantries, say: sayIn(lang) }
    const figures = figuresOf(here, shown, item)

    return figures === undefined ? undefined : figuresIn(here, figures)
  }

  return { ...house, elin, send, says }
}

it('says what is needed and what is at home', async () => {
  const { says } = await open()

  expect(says('Ris')).toBe('5 kg behövs, 2 kg hemma')
  expect(says('Olja')).toBe('3 kg behövs, gott om det hemma')
  expect(says('Salt')).toBe('1 kg behövs, finns hemma')
  expect(says('Kikärtor')).toBe('6 kg behövs, slut hemma')
  expect(says('Havregryn')).toBe('4 kg behövs, inte räknat hemma än')
  expect(says('Kaffe')).toBe('14 vill ha, finns inte i skafferiet')
  expect(says('Ljus')).toBe('Behövs, finns inte i skafferiet')
  expect(says('Ris', 'en')).toBe('5 kg needed, 2 kg at home')
})

it('says nothing about what a person added, or when someone has said how much', async () => {
  const { elin, list_id, says } = await open()
  expect(says('Mjölk')).toBeUndefined()
  const { id: item_id = '' } = elin.item('Ris') ?? {}
  await elin.make({ operation: 'set_item_amount', input: { list_id, item_id, amount: 7, unit: 'kg' } })

  expect(says('Ris')).toBeUndefined()
})

it('says what has been bought when more is needed', async () => {
  const { elin, list_id, send, says } = await open()
  const { id: item_id = '' } = elin.item('Ris') ?? {}
  await elin.make(
    { operation: 'tick_item', input: { list_id, item_id } },
    { operation: 'clear_ticked', input: { list_id, item_ids: [item_id] } },
  )
  await elin.catchUp()
  await send(8)
  await elin.catchUp()

  expect(says('Ris')).toBe('8 kg behövs, 2 kg hemma, 3 kg köpt')
})
