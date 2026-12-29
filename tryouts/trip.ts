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
  tickedBy,
  untilStill,
} from './shopping.ts'
import { seenAtOnce } from './still.ts'

type Ok = (held: boolean, what: string) => void

type Shoot = (page: Page, what: string) => Promise<void>

const LIST = 'Friday'

const ROOMY = 'Sunday'

const THINGS = Array.from({ length: 6 }, (_, at) => `thing 0${at + 1}`)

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
  await tickedBy(thing(olle.page, 'yoghurt'), 'you').waitFor()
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
  await thing(page, 'tulips').getByText('Next time: Olle').filter({ visible: true }).waitFor()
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

const hearsOfMore = async (ok: Ok, shoot: Shoot, { page }: Shopper, olle: Shopper) => {
  await shop(olle.page)
  await add(page, 'bin bags')
  const told = olle.page.locator('#on-top-of-page')
  await told.getByText('Elin added bin bags').waitFor()
  ok(true, 'who shops hears of what somebody else adds')
  await shoot(olle.page, 'shopping-added')
  await untilStill(olle.page)
  await told.getByRole('button', { name: 'Show', exact: true }).click()
  await told.getByText('Elin added bin bags').waitFor({ state: 'detached' })
  await inGroup(olle.page, 'No section', 'bin bags').waitFor()
  await untilStill(olle.page)
  const row = await boxOf(thing(olle.page, 'bin bags'))
  ok(row.y > 0 && row.y + row.height < 844, 'and gets to see where it is')

  await add(page, 'napkins', 'jam')
  await openItem(page, 'jam')
  await page.getByLabel('Section', { exact: true }).selectOption({ label: 'Frozen' })
  await backToList(page)
  await inGroup(olle.page, 'Frozen', 'jam').waitFor()
  await tick(olle.page, 'jam')
  await tickedBy(thing(page, 'jam'), 'Olle').waitFor()
  await add(page, 'jam', 'matches')
  await told.getByText('3 new things were added').waitFor()
  await tick(olle.page, 'bin bags')
  await add(page, 'candles')
  await told.getByText('4 new things were added').waitFor()
  await olle.page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await untilStill(olle.page)
  await told.getByRole('button', { name: 'Show', exact: true }).click()
  await told.getByText(/new things/).waitFor({ state: 'detached' })
  const first = thing(olle.page, 'napkins')
  ok(
    await first.getByRole('checkbox').evaluate((tick_off) => tick_off === document.activeElement),
    'with several new things, the first of them on the page is the one to go on from',
  )
  await untilStill(olle.page)
  const { y } = await boxOf(first)
  ok(y > 0 && y < 844, 'and it is in sight')
  await done(olle.page)
  await openList(olle.page, LIST)
  ok((await olle.page.locator('.cart-card').count()) === 0, 'opening the list again asks nothing')
}

const boxOf = async (what: Locator) => {
  const box = await what.boundingBox()
  if (box === null) throw new Error(`Not shown: ${String(what)}`)

  return box
}

const keepsItsRoom = async (ok: Ok, { page }: Shopper) => {
  await makeList(page, ROOMY)
  await add(page, ...THINGS)
  await openList(page, ROOMY)
  await shop(page)
  const { width } = await boxOf(thing(page, 'thing 01'))
  await tick(page, 'thing 02')
  await inGroup(page, 'In the cart', 'thing 02').waitFor()
  ok(
    (await boxOf(thing(page, 'thing 01'))).width === width,
    'the list is as wide after the first thing in the cart',
  )

  await untilStill(page)
  await page.getByRole('button', { name: 'Done', exact: true }).dblclick()
  await page.locator('.cart-card').waitFor()
  await page.waitForTimeout(300)
  ok((await page.getByRole('dialog').count()) === 0, 'a second tap on Done opens nothing')
}

const keepsTheCard = async (ok: Ok, { page }: Shopper, olle: Shopper) => {
  await openList(olle.page, ROOMY)
  await shop(olle.page)
  await untilStill(page)
  const { y } = await boxOf(thing(page, 'thing 04'))
  await untilStill(olle.page)
  await olle.page.getByRole('button', { name: 'Get thing 05 next time', exact: true }).click()
  await page.locator('.cart-card').getByText('1 thing is kept for next time. 4 things').waitFor()
  ok((await boxOf(thing(page, 'thing 04'))).y === y, 'the card has room for what others leave for next time')

  await untilStill(page)
  const goal = await middleOf(page.getByRole('checkbox', { name: 'Tick off thing 04', exact: true }))
  await page.mouse.move(goal.x, goal.y)
  await tick(olle.page, 'thing 02')
  await seenAtOnce(tickedBy(thing(page, 'thing 02'), 'you'), false)
  await page.waitForTimeout(700)
  const isTold = await page.locator('.cart-card').getByText('1 thing is in the cart').isVisible()
  await page.mouse.click(goal.x, goal.y)
  await tickedBy(thing(page, 'thing 04'), 'you').waitFor()
  ok(isTold, 'the card stays with the rows when somebody else empties the cart')
}

const keepsItsMeaning = async (ok: Ok, { page }: Shopper, olle: Shopper) => {
  await shop(page)
  await tick(page, 'thing 04')
  await group(page, 'In the cart').waitFor({ state: 'detached' })
  await openItem(page, 'thing 06')
  await untilStill(page)
  const put_off = page.getByRole('button', { name: 'Get it next time', exact: true })
  const before = await boxOf(put_off)
  await untilStill(olle.page)
  await olle.page.getByRole('button', { name: 'Get thing 06 next time', exact: true }).click()
  const bring_back = page.getByRole('button', { name: 'Get it now', exact: true })
  await seenAtOnce(bring_back)
  const after = await boxOf(bring_back)
  await page.mouse.click(before.x + before.width / 2, before.y + before.height / 2)
  await page.waitForTimeout(700)
  ok(
    after.y === before.y && (await bring_back.isVisible()),
    'a tap on what somebody else has just left for next time does not bring it back',
  )
  const amount = page.getByLabel('Amount', { exact: true })
  const comments = page.getByRole('heading', { name: 'Comments', exact: true })
  const places = async () => [(await boxOf(amount)).y, (await boxOf(comments)).y].join()
  const places_before = await places()
  await tick(olle.page, 'thing 06')
  await page.locator('.choosing').getByText('Ticked off by Olle').waitFor()
  ok(
    (await places()) === places_before,
    'the page of a thing stays as it is when somebody else ticks it off, and nothing else is ticked',
  )
  await untilStill(page)
  await page.getByRole('button', { name: 'Merge with another', exact: true }).click()
  await page.getByRole('dialog').getByText('There is nothing else to merge it with.').waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
  await done(page)
  await done(olle.page)
}

export const shopsTogether = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  await elin.page.goto('/')
  await putSections(elin.page)
  await openList(olle.page, LIST)
  await seesTheStore(ok, shoot, elin, olle)
  await putsOff(ok, shoot, elin, olle)
  await holds(ok, olle)
  await shopsLater(ok, shoot, elin, olle)
  await hearsOfMore(ok, shoot, elin, olle)
  await keepsItsRoom(ok, elin)
  await keepsTheCard(ok, elin, olle)
  await keepsItsMeaning(ok, elin, olle)
}
