import type { Locator, Page } from 'playwright-core'

import type { Shopper } from './shopping.ts'

import {
  add,
  backToList,
  connect,
  cut,
  group,
  inGroup,
  makeList,
  openedList,
  openItem,
  openList,
  thing,
  tick,
  untilStill,
} from './shopping.ts'
import { seenAtOnce } from './still.ts'

type Ok = (held: boolean, what: string) => void

type Shoot = (page: Page, what: string) => Promise<void>

const LIST = 'Friday'

const shop = async (page: Page) => {
  await untilStill(page)
  await page.getByRole('button', { name: 'Shop', exact: true }).click()
  await page.locator('.list-head.is-green').waitFor()
}

const done = async (page: Page) => {
  await untilStill(page)
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.locator('.list-head.is-green').waitFor({ state: 'detached' })
}

const middleOf = async (what: Locator) => {
  const box = await what.boundingBox()
  if (box === null) throw new Error(`Not shown: ${String(what)}`)

  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
}

const tapOnRow = async (page: Page, name: string) => {
  await untilStill(page)
  const { x, y } = await middleOf(thing(page, name))
  await page.mouse.click(x, y)
}

const putSections = async (page: Page) => {
  await makeList(page, LIST)
  await add(page, '1 packet peas', 'yoghurt', '3 tulips', 'sponges', 'ketchup')
  for (const { name, label } of [
    { name: 'peas', label: 'Frozen' },
    { name: 'yoghurt', label: 'Dairy and eggs' },
  ]) {
    await openItem(page, name)
    await page.getByLabel('Section', { exact: true }).selectOption({ label })
  }
  await openList(page, LIST)
}

const seesTheStore = async (ok: Ok, shoot: Shoot, { page }: Shopper, olle: Shopper) => {
  await shop(olle.page)
  await inGroup(olle.page, 'Frozen', 'peas').waitFor()
  await inGroup(olle.page, 'Dairy and eggs', 'yoghurt').waitFor()
  await page.getByText('Olle is shopping now').waitFor()
  await shoot(page, 'someone-shops')
  ok((await group(page, 'Frozen').count()) === 0, 'who shops sees the sections, and nobody else does')

  await shoot(olle.page, 'shopping-first')
  await untilStill(olle.page)
  await olle.page.locator('.shopping-hint').getByRole('button').click()
  await tapOnRow(olle.page, 'yoghurt')
  await thing(olle.page, 'yoghurt').getByText('Ticked off by you').waitFor()
  await inGroup(page, 'In the cart', 'yoghurt').waitFor()
  ok(true, 'the whole row ticks while shopping')
}

const putsOff = async (ok: Ok, shoot: Shoot, { page }: Shopper, olle: Shopper) => {
  const button = (what: string) => olle.page.getByRole('button', { name: what, exact: true })
  await inGroup(olle.page, 'In the cart', 'yoghurt').waitFor()
  await untilStill(olle.page)
  const before = await middleOf(button('Get tulips next time'))
  await button('Get tulips next time').click()
  await seenAtOnce(button('Undo next time for tulips'))
  const after = await middleOf(button('Undo next time for tulips'))
  ok(before.x === after.x && before.y === after.y, 'what puts a thing off is taken back at the same spot')
  await shoot(olle.page, 'shopping')
  await button('Undo next time for tulips').click()
  await button('Get tulips next time').waitFor()

  await cut(olle)
  await untilStill(olle.page)
  await button('Get tulips next time').click()
  await group(olle.page, 'Next time').waitFor()
  await thing(olle.page, 'tulips').waitFor({ state: 'detached' })
  ok(true, 'without a connection, what is put off goes out of the way')
  await connect(olle)
  await thing(page, 'tulips').getByText('Next time').waitFor()
  ok(true, 'the others see it where it was, with a mark')

  await untilStill(olle.page)
  await group(olle.page, 'Next time').getByRole('button').click()
  await untilStill(olle.page)
  await button('Get tulips now').click()
  await group(olle.page, 'Next time').waitFor({ state: 'detached' })
  await thing(olle.page, 'tulips').waitFor()
  await untilStill(olle.page)
  await button('Get tulips next time').click()
  await group(olle.page, 'Next time').waitFor()
  ok(true, 'and it can be brought back')
}

const holds = async (ok: Ok, { page }: Shopper) => {
  await untilStill(page)
  const { x, y } = await middleOf(thing(page, 'peas'))
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.getByRole('heading', { level: 2, name: 'peas', exact: true }).waitFor()
  await page.mouse.up()
  await untilStill(page)
  await page.getByRole('button', { name: 'Tick it off', exact: true }).waitFor()
  await backToList(page)
  ok((await page.locator('.thing.ticked').count()) === 1, 'a row that is held opens, and is not ticked')
}

const shopsLater = async (ok: Ok, shoot: Shoot, { page }: Shopper, olle: Shopper) => {
  await shop(page)
  await olle.page.getByText('Shopping, Elin too').waitFor()
  await thing(page, 'tulips').getByText('Put off by Olle').waitFor()
  ok(true, 'who starts to shop later gets what was put off')
  await shoot(page, 'shopping')
  await page.reload()
  await openedList(page, LIST)
  await page.locator('.list-head.is-green').waitFor()
  await page.goto('/')
  await page.locator('.list-card').filter({ hasText: LIST }).getByText('Shopping').waitFor()
  await openList(page, LIST)
  ok(true, 'the shopping goes on after a look at something else')
  await tick(page, 'ketchup')
  await done(page)
  await olle.page.getByText('Shopping, Elin too').waitFor({ state: 'detached' })

  await inGroup(olle.page, 'In the cart', 'ketchup').waitFor()
  await untilStill(olle.page)
  await olle.page.getByRole('button', { name: 'Get sponges next time', exact: true }).click()
  await thing(page, 'sponges').getByText('Next time').waitFor()
  await done(olle.page)
  await olle.page.getByText('2 things are in the cart').waitFor()
  await olle.page.getByText('1 thing is kept for next time. 2 things are left on the list.').waitFor()
  await page.getByText('Olle is shopping now').waitFor({ state: 'detached' })
  await shoot(olle.page, 'shopping-done')
  await untilStill(olle.page)
  await olle.page.getByRole('button', { name: 'Clear', exact: true }).click()
  await olle.page.getByRole('dialog').getByRole('button', { name: 'Clear', exact: true }).click()
  await group(page, 'In the cart').waitFor({ state: 'detached' })
  await olle.page.getByText('2 things are in the cart').waitFor({ state: 'detached' })
  ok(true, 'who is done is asked what to do with what is in the cart')
  await untilStill(olle.page)
  await tick(olle.page, 'peas')
  await group(olle.page, 'In the cart').waitFor()
  ok((await olle.page.locator('.cart-card').count()) === 0, 'and is not asked again for what comes later')
}

export const shopsTogether = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  await elin.page.goto('/')
  await putSections(elin.page)
  await openList(olle.page, LIST)
  await seesTheStore(ok, shoot, elin, olle)
  await putsOff(ok, shoot, elin, olle)
  await holds(ok, olle)
  await shopsLater(ok, shoot, elin, olle)
}
