import type { Locator, Page } from 'playwright-core'

import type { Shopper } from './shopping.ts'

import {
  add,
  buy,
  chooseInMenu,
  connect,
  cut,
  done,
  inGroup,
  makeList,
  openList,
  shop,
  thing,
  tick,
  TICKED,
  tickedBy,
  untilStill,
} from './shopping.ts'

type Ok = (held: boolean, what: string) => void

const LIST = 'Midsummer'

const SPARE = 'Spare parts'

const THINGS = Array.from({ length: 16 }, (_, at) => `thing ${String(at + 1).padStart(2, '0')}`)

const topOf = async (page: Page, name: string): Promise<number> => {
  const box = await thing(page, name).boundingBox()
  if (box === null) throw new Error(`${name} is not shown`)

  return Math.round(box.y)
}

const tickAt = async (page: Page, name: string) => {
  const box = await thing(page, name).getByRole('checkbox').boundingBox()
  if (box === null) throw new Error(`${name} cannot be ticked`)

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

const ticked = (page: Page): Promise<string[]> => page.locator('.thing.ticked strong').allTextContents()

const LONG_ENOUGH = 20_000

const A_WHILE_AFTER = 1000

export const seenAtOnce = async (what: Locator, is_there = true) => {
  const deadline = Date.now() + LONG_ENOUGH
  while ((await what.count()) > 0 !== is_there) {
    if (Date.now() > deadline) throw new Error(`Gave up waiting for ${String(what)}`)
    await what.page().waitForTimeout(10)
  }
}

const staysWhile = async (ok: Ok, page: Page, what: string, act: () => Promise<unknown>) => {
  const before = await topOf(page, 'thing 08')
  await act()
  await page.waitForTimeout(100)
  const after = await topOf(page, 'thing 08')
  ok(before === after, `a row stays where it is when ${what} (${before}, ${after})`)
}

const opensBeside = async (ok: Ok, elin: Shopper, olle: Shopper) => {
  const { page } = elin
  const other = await page.context().newPage()
  await other.goto('/')
  await makeList(other, SPARE)
  await add(other, 'screws')
  await openList(olle.page, SPARE)
  await cut(olle)
  await buy(olle.page, 'screws')
  await openList(other, SPARE)
  await chooseInMenu(other, 'Delete the list')
  await other.getByRole('dialog').getByRole('button', { name: 'Delete the list' }).click()
  await other.getByRole('heading', { level: 1, name: 'Ekbacken' }).waitFor()
  await other.close()

  await openList(page, LIST)
  await connect(olle)
  await page.locator('.on-top .notice').waitFor()
  await untilStill(page)
  const goal = await tickAt(page, 'thing 06')
  await staysWhile(ok, page, 'an item opens beside the list', async () => {
    await thing(page, 'thing 04').getByRole('link', { name: 'thing 04', exact: true }).click()
    await page.locator('.panel').waitFor()
  })
  await page.mouse.click(goal.x, goal.y)
  await page.waitForTimeout(300)
  const isSelected = (await page.locator('.thing.selected strong').allTextContents()).join() === 'thing 06'
  ok(isSelected, 'a tap just after an item opens beside the list selects the right row')
  await untilStill(page)
  await page.locator('.on-top .notice').getByRole('button', { name: 'Got it' }).click()
  await page.locator('.notice').waitFor({ state: 'detached' })
}

const staysHeld = async (ok: Ok, { page }: Shopper, olle: Shopper) => {
  await openList(olle.page, LIST)
  await page.goto('/household')
  const card = page.locator('.card', { has: page.getByRole('heading', { name: 'Store order' }) })
  const names = () => card.locator('button.row').allTextContents()
  const grips = card.locator('.grip')
  await grips.nth(2).waitFor()
  await grips.first().scrollIntoViewIfNeeded()
  const [from, to] = [await grips.nth(0).boundingBox(), await grips.nth(2).boundingBox()]
  if (from === null || to === null) throw new Error('No sections to sort')

  const [first = ''] = await names()
  await page.mouse.move(from.x + 10, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + 10, to.y + to.height - 2, { steps: 5 })
  const held = await names()
  ok(held.indexOf(first) === 2, 'a section that is dragged follows the finger')

  const read = page.waitForResponse((response) => response.url().includes('/api/changes'))
  await add(olle.page, 'thing 17')
  await read
  await page.waitForTimeout(500)
  ok((await names()).join() === held.join(), 'a section that is held stays there when a list changes')
  await page.mouse.move(from.x + 10, from.y + 2, { steps: 5 })
  await page.mouse.up()
}

const looksOften = (page: Page) =>
  page.evaluate(() => {
    const seen = new Set<string>()
    const look = () => {
      const row = document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.thing')
      seen.add(row?.querySelector('strong')?.textContent ?? '')
      Object.assign(window, { seen: [...seen] })
      requestAnimationFrame(look)
    }
    look()
  })

export const rowsStay = async (ok: Ok, elin: Shopper, olle: Shopper) => {
  const phone = { width: 390, height: 844 }
  const wide = elin.page.viewportSize() ?? phone
  const { page } = elin
  await page.goto('/')
  await makeList(page, LIST)
  await add(page, ...THINGS)
  await openList(olle.page, LIST)
  await shop(olle.page)
  await page.setViewportSize(phone)
  await openList(page, LIST)
  await shop(page)
  await page.waitForTimeout(A_WHILE_AFTER)

  await staysWhile(ok, page, 'somebody else ticks one above it', async () => {
    await tick(olle.page, 'thing 03')
    await tickedBy(thing(page, 'thing 03'), 'Olle').waitFor()
  })
  await inGroup(page, TICKED, 'thing 03').waitFor()

  await untilStill(page)
  const both = await tickAt(page, 'thing 07')
  await tick(olle.page, 'thing 07')
  await seenAtOnce(tickedBy(thing(page, 'thing 07'), 'Olle'))
  await page.mouse.click(both.x, both.y)
  await page.waitForTimeout(300)
  ok((await ticked(page)).includes('thing 07'), 'a tap on what somebody else just ticked leaves it ticked')
  await inGroup(page, TICKED, 'thing 07').waitFor()

  await untilStill(page)
  const spot = await tickAt(page, 'thing 05')
  await page.mouse.click(spot.x, spot.y)
  await tickedBy(thing(page, 'thing 05'), 'you').waitFor()
  const same = await tickAt(page, 'thing 05')
  ok(same.y === spot.y, 'a row that is ticked stays under the finger')
  await page.mouse.click(spot.x, spot.y)
  await tickedBy(thing(page, 'thing 05'), 'you').waitFor({ state: 'detached' })
  ok(!(await ticked(page)).includes('thing 06'), 'a second tap at the same spot takes the tick back')
  await page.mouse.click(spot.x, spot.y)
  await tickedBy(thing(page, 'thing 05'), 'you').waitFor()

  await inGroup(page, TICKED, 'thing 05').waitFor()

  await staysWhile(ok, page, 'the connection is lost', () => cut(elin))
  await page.setViewportSize({ width: 360, height: 640 })
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  const last = await page.locator('.thing').last().boundingBox()
  const told = await page.locator('.cut-off').boundingBox()
  const [end, start] = [(last?.y ?? 0) + (last?.height ?? 0), told?.y ?? 0]
  ok(end <= start, `the last row can be scrolled past what lies on top (${end}, ${start})`)
  await page.evaluate(() => scrollTo(0, 0))
  await page.setViewportSize(phone)
  await tick(page, 'thing 10')
  await staysWhile(ok, page, 'the connection is back', () => connect(elin))
  const close = await page.locator('.sent-now .round').boundingBox()
  await staysWhile(ok, page, 'it is told so no more', () => seenAtOnce(page.locator('.sent-now'), false))
  const were = await ticked(page)
  await page.mouse.click((close?.x ?? 0) + 10, (close?.y ?? 0) + 10)
  await page.waitForTimeout(300)
  ok(
    new URL(page.url()).pathname.split('/').length === 3 && (await ticked(page)).join() === were.join(),
    'a tap meant for what lay on top does nothing to the row under it',
  )

  await page.mouse.move(5, 5)
  await page.waitForTimeout(500)
  await page.evaluate(() => scrollBy(0, 200))
  await page.waitForTimeout(4500)
  const goal = await tickAt(page, 'thing 08')
  const before = await ticked(page)
  await tick(olle.page, 'thing 01')
  await tickedBy(thing(page, 'thing 01'), 'Olle').waitFor({ state: 'attached' })
  await looksOften(page)
  await seenAtOnce(inGroup(page, TICKED, 'thing 01'))
  await page.mouse.click(goal.x, goal.y)
  await page.waitForTimeout(300)
  const more = (await ticked(page)).filter((name) => !before.includes(name) && name !== 'thing 01')
  ok(
    more.every((name) => name === 'thing 08'),
    `a tap just when rows move ticks nothing else (${more.join()})`,
  )

  await untilStill(page)
  await page.evaluate(() => scrollTo(0, 200))
  await untilStill(page)
  const above = await tickAt(page, 'thing 09')
  const lower = await tickAt(page, 'thing 11')
  const until_now = await ticked(page)
  await page.mouse.click(lower.x, lower.y + 20)
  await seenAtOnce(inGroup(page, TICKED, 'thing 11'))
  await page.mouse.click(above.x, above.y)
  await page.waitForTimeout(300)
  const meant = [...until_now, 'thing 09', 'thing 11']
  const others = (await ticked(page)).filter((name) => !meant.includes(name))
  ok(
    others.length === 0,
    `a tap on a row that the page has just scrolled away ticks no other row (${others.join()})`,
  )

  await page.setViewportSize(wide)
  await done(page)
  await done(olle.page)
  await opensBeside(ok, elin, olle)
  await staysHeld(ok, elin, olle)
}
