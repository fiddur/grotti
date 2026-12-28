import type { Page } from 'playwright-core'

import type { Shopper } from './shopping.ts'

import { add, connect, cut, inGroup, makeList, openList, thing, tick, untilStill } from './shopping.ts'

type Ok = (held: boolean, what: string) => void

const LIST = 'Midsummer'

const THINGS = Array.from({ length: 16 }, (_, at) => `thing ${String(at + 1).padStart(2, '0')}`)

const topOf = async (page: Page, name: string): Promise<number> => {
  const box = await thing(page, name).boundingBox()
  if (box === null) throw new Error(`${name} is not shown`)

  return Math.round(box.y)
}

const tickAt = async (page: Page, name: string) => {
  const box = await page.getByRole('checkbox', { name: `Tick off ${name}`, exact: true }).boundingBox()
  if (box === null) throw new Error(`${name} cannot be ticked`)

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

const ticked = (page: Page): Promise<string[]> => page.locator('.thing.ticked strong').allTextContents()

const staysWhile = async (ok: Ok, page: Page, what: string, act: () => Promise<unknown>) => {
  const before = await topOf(page, 'thing 08')
  await act()
  await page.waitForTimeout(100)
  const after = await topOf(page, 'thing 08')
  ok(before === after, `a row stays where it is when ${what} (${before}, ${after})`)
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
  await page.setViewportSize(phone)
  await openList(page, LIST)

  await staysWhile(ok, page, 'somebody else ticks one above it', async () => {
    await tick(olle.page, 'thing 03')
    await thing(page, 'thing 03').getByText('Ticked off by Olle').waitFor()
  })
  await inGroup(page, 'In the cart', 'thing 03').waitFor()

  await untilStill(page)
  const spot = await tickAt(page, 'thing 05')
  await page.mouse.click(spot.x, spot.y)
  await thing(page, 'thing 05').getByText('Ticked off by you').waitFor()
  const same = await tickAt(page, 'thing 05')
  ok(same.y === spot.y, 'a row that is ticked stays under the finger')
  await page.mouse.click(spot.x, spot.y)
  await thing(page, 'thing 05').getByText('Ticked off by you').waitFor({ state: 'detached' })
  ok(!(await ticked(page)).includes('thing 06'), 'a second tap at the same spot takes the tick back')
  await page.mouse.click(spot.x, spot.y)
  await thing(page, 'thing 05').getByText('Ticked off by you').waitFor()

  await inGroup(page, 'In the cart', 'thing 05').waitFor()

  await staysWhile(ok, page, 'the connection is lost', () => cut(elin))
  await tick(page, 'thing 10')
  await staysWhile(ok, page, 'the connection is back', () => connect(elin))
  await staysWhile(ok, page, 'it is told so no more', () =>
    page.locator('.sent-now').waitFor({ state: 'detached' }),
  )

  await page.mouse.move(5, 5)
  await page.waitForTimeout(500)
  await page.evaluate(() => scrollBy(0, 200))
  await page.waitForTimeout(4500)
  const goal = await tickAt(page, 'thing 08')
  const before = await ticked(page)
  await tick(olle.page, 'thing 01')
  await thing(page, 'thing 01').getByText('Ticked off by Olle').waitFor({ state: 'attached' })
  await looksOften(page)
  await inGroup(page, 'In the cart', 'thing 01').waitFor()
  await page.mouse.click(goal.x, goal.y)
  const more = (await ticked(page)).filter((name) => !before.includes(name) && name !== 'thing 01')
  ok(
    more.every((name) => name === 'thing 08'),
    `a tap just when rows move ticks nothing else (${more.join()})`,
  )

  await page.setViewportSize(wide)
}
