import type { LangName, ListLang, Thing } from '@grotti/shared'

import { expect, it } from 'vitest'

import type { Making } from './copy/waiting.ts'

import { newId } from './copy/new-id.ts'
import { boughtBefore } from './copy/shown.ts'
import { canBeNamed, isIcaName, isNamedAsIca, langOptions, namesChanged, namesToAskFor } from './names-in.ts'
import { openBrowser, openTimedHouse } from './testing/browsers.ts'

const startTwo = async (lang: ListLang) => {
  const house = openTimedHouse()
  const { list_id, household_id } = house
  await house.ask(house.elin, 'update_list', { list_id, lang })
  const elin = openBrowser(house, house.elin)
  const maja = openBrowser(house, house.maja)
  const milk = { id: newId(), name: 'Mjölk', lang_names: [{ lang: 'en' as const, name: 'milk' }] }
  await elin.make({ operation: 'add_things', input: { household_id, things: [milk] } })
  await elin.catchUp()
  await maja.catchUp()
  const add = (name: string): Making => ({
    operation: 'add_items',
    input: { list_id, items: [{ id: newId(), name }] },
  })
  const names = () => [elin, maja].map((one) => one.shown(list_id)?.items.map(({ name }) => name))

  return { house, elin, maja, add, names, list_id, household_id, thing_id: milk.id }
}

it('shows a thing by its name in the language of the list, before the server has answered too', async () => {
  const { house, elin, maja, add, names } = await startTwo('en')
  await elin.make(add('Mjölk'))
  house.pass(1)
  await elin.make(add('Kex'))
  expect(names()[0]).toEqual(['milk', 'Kex'])
  await elin.catchUp()
  await maja.catchUp()

  expect(names()).toEqual([
    ['milk', 'Kex'],
    ['milk', 'Kex'],
  ])
})

it('shows what someone wrote on a list without a language', async () => {
  const { elin, maja, add, names } = await startTwo('as_written')
  await elin.make(add('milk'))
  expect(names()[0]).toEqual(['milk'])
  await elin.catchUp()
  await maja.catchUp()

  expect(names()).toEqual([['milk'], ['milk']])
})

it('shows a new name in the language at once, and to everyone', async () => {
  const { elin, maja, add, names, thing_id } = await startTwo('en')
  await elin.make(add('Mjölk'))
  await elin.catchUp()
  elin.state.is_online = false
  await elin.make({
    operation: 'update_thing',
    input: { thing_id, lang_names: [{ lang: 'en', name: 'whole milk' }] },
  })
  expect(names()[0]).toEqual(['whole milk'])
  elin.state.is_online = true
  await elin.catchUp()
  await maja.catchUp()

  expect(names()).toEqual([['whole milk'], ['whole milk']])
})

it('shows what a row is renamed to at once', async () => {
  const { elin, maja, add, names, list_id } = await startTwo('en')
  await elin.make(add('Mjölk'))
  await elin.catchUp()
  const item_id = elin.item('milk')?.id ?? ''
  await elin.make({ operation: 'update_item', input: { list_id, item_id, name: 'oat milk' } })
  expect(names()[0]).toEqual(['oat milk'])
  await elin.catchUp()
  await maja.catchUp()

  expect(names()).toEqual([['oat milk'], ['oat milk']])
})

it('takes a row along when the name that it was written by is corrected, before the server has answered too', async () => {
  const { elin, maja, add, names, thing_id } = await startTwo('en')
  await elin.make(add('milk'))
  await elin.catchUp()
  elin.state.is_online = false
  await elin.make({
    operation: 'update_thing',
    input: { thing_id, lang_names: [{ lang: 'en', name: 'whole milk' }] },
  })
  expect(names()[0]).toEqual(['whole milk'])
  elin.state.is_online = true
  await elin.catchUp()
  await maja.catchUp()

  expect(names()).toEqual([['whole milk'], ['whole milk']])
})

it('shows the name that a row had before when someone writes it there again', async () => {
  const { elin, maja, add, names, list_id, thing_id } = await startTwo('en')
  await elin.make(add('milk'))
  const lang_names = [{ lang: 'en' as const, name: 'whole milk' }]
  await elin.make({ operation: 'update_thing', input: { thing_id, lang_names } })
  await elin.catchUp()
  const item_id = elin.item('whole milk')?.id ?? ''
  await elin.make({ operation: 'update_item', input: { list_id, item_id, name: 'milk' } })
  expect(names()[0]).toEqual(['milk'])
  await elin.catchUp()
  await maja.catchUp()

  expect(names()).toEqual([['milk'], ['milk']])
})

it('knows what was bought before by the name in the language', async () => {
  const { house, elin, add, list_id } = await startTwo('as_written')
  await elin.make(add('Mjölk'))
  await elin.catchUp()
  const item_id = elin.item('Mjölk')?.id ?? ''
  await elin.make({ operation: 'tick_item', input: { list_id, item_id } })
  await elin.make({ operation: 'clear_ticked', input: { list_id } })
  await elin.catchUp()
  expect(boughtBefore(elin.store.now(), list_id)).toEqual(['Mjölk'])
  await house.ask(house.elin, 'update_list', { list_id, lang: 'en' })
  await elin.catchUp()

  expect(boughtBefore(elin.store.now(), list_id)).toEqual(['milk'])
})

const list = (lang: ListLang, ica_name: string | null = null, household_id: string | null = 'home') => ({
  household_id,
  lang,
  ica_name,
})
const thing = (lang_names: LangName[]) => ({ household_id: 'home', lang_names })

it('asks for the names in the languages of the lists of the household, and the ones there are', () => {
  expect(namesToAskFor(thing([]), [list('as_written'), list('en', null, 'elsewhere')])).toEqual([])
  expect(namesToAskFor(thing([]), [list('en')])).toEqual([{ lang: 'en', name: '' }])
  expect(namesToAskFor(thing([{ lang: 'en', name: 'milk' }]), [])).toEqual([{ lang: 'en', name: 'milk' }])
})

it('asks for the Swedish name when a list goes with ICA', () => {
  expect(namesToAskFor(thing([]), [list('as_written', 'Veckan')])).toEqual([{ lang: 'sv', name: '' }])
})

it('sends only the names that were changed, and an empty one for a name that was taken away', () => {
  const before: LangName[] = [
    { lang: 'sv', name: 'Mjölk' },
    { lang: 'en', name: 'milk' },
  ]

  expect(namesChanged(before, before)).toEqual([])
  expect(namesChanged(before.slice(0, 1), [...before.slice(0, 1), { lang: 'en', name: ' ' }])).toEqual([])
  expect(
    namesChanged(before, [
      { lang: 'sv', name: 'Mjölk ' },
      { lang: 'en', name: '' },
    ]),
  ).toEqual([{ lang: 'en', name: '' }])
})

const canBe = async (name: string, lang: ListLang) => {
  const { elin, thing_id } = await startTwo(lang)
  const things: readonly Thing[] = elin.pantry()?.things ?? []
  const naming = canBeNamed(things, { lang }, { thing_id }, name)

  return naming?.lang
}

it('offers to remember a new name on a list with a language', async () => {
  expect(await canBe('whole milk', 'en')).toBe('en')
  expect(await canBe('Standardmjölk', 'sv')).toBe('sv')
  expect(await canBe('MILK', 'sv')).toBeUndefined()
  expect(await canBe(' ', 'sv')).toBeUndefined()
  expect(await canBe('Standardmjölk', 'as_written')).toBeUndefined()
})

it('names the languages in the language of the reader', () => {
  expect(langOptions(['sv', 'en'], 'sv')).toEqual([
    { value: 'sv', label: 'Svenska' },
    { value: 'en', label: 'Engelska' },
  ])
})

it('offers ICA’s names where ICA gets the name', () => {
  const linked = { household_id: 'home', lang: 'sv' as const, ica_name: 'Handla' }
  expect(isNamedAsIca(linked)).toBe(true)
  expect(isNamedAsIca({ ...linked, lang: 'as_written' })).toBe(true)
  expect(isNamedAsIca({ ...linked, lang: 'en' })).toBe(false)
  expect(isNamedAsIca({ ...linked, ica_name: null })).toBe(false)

  expect(isIcaName({ household_id: 'home' }, 'sv', [{ ...linked, lang: 'en' }])).toBe(true)
  expect(isIcaName({ household_id: 'home' }, 'en', [linked])).toBe(false)
  expect(isIcaName({ household_id: 'cottage' }, 'sv', [linked])).toBe(false)
  expect(isIcaName({ household_id: 'home' }, 'sv', [{ ...linked, ica_name: null }])).toBe(false)
})
