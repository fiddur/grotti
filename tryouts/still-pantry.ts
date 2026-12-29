import type { Page } from 'playwright-core'

import type { Shopper } from './shopping.ts'

import { add, inThingMenu, openList, thing, untilStill } from './shopping.ts'
import { seenAtOnce } from './still.ts'

type Ok = (held: boolean, what: string) => void

const LARDER = 'Larder'

const openPantry = async (page: Page) => {
  await page.goto('/pantry')
  await page.getByRole('heading', { level: 1, name: 'Pantry', exact: true }).waitFor()
}

const larder = (page: Page) =>
  page.locator('.in-place').filter({ has: page.getByRole('heading', { name: LARDER, exact: true }) })

const row = (page: Page, name: string) => larder(page).getByRole('link').filter({ hasText: name }).first()

const namesIn = (page: Page): Promise<string[]> => larder(page).locator('li strong').allTextContents()

const spotOf = async (page: Page, name: string) => {
  const box = await row(page, name).boundingBox()
  if (box === null) throw new Error(`${name} is not shown`)

  return { x: box.x + 30, y: box.y + box.height / 2 }
}

const putInLarder = async (page: Page, name: string) => {
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Add to pantry' }).click()
  await dialog.getByLabel('What is it?').fill(name)
  await dialog.getByLabel('Place', { exact: true }).selectOption({ label: LARDER })
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
}

const isSorted = (names: readonly string[]): boolean =>
  names.join() === names.toSorted((one, other) => one.localeCompare(other)).join()

const pathOf = (page: Page): string => new URL(page.url()).pathname

const rowsOfOthers = async (ok: Ok, { page }: Shopper, olle: Page) => {
  const loose = ['millet', 'pasta', 'quinoa']
  for (const name of loose) await putInLarder(olle, name)
  await openPantry(page)
  await row(page, 'quinoa').waitFor()
  await untilStill(page)
  const before = await spotOf(page, 'quinoa')
  await putInLarder(olle, 'apple sauce')
  await row(page, 'apple sauce').waitFor()
  const after = await spotOf(page, 'quinoa')
  ok(
    before.y === after.y &&
      (await namesIn(page)).indexOf('quinoa') < (await namesIn(page)).indexOf('apple sauce'),
    `what somebody else puts in the pantry goes last (${before.y}, ${after.y})`,
  )

  await putInLarder(page, 'barley')
  await row(page, 'barley').waitFor()
  await untilStill(page)
  const names = (await namesIn(page)).filter((name) => ['apple sauce', 'barley', ...loose].includes(name))
  ok(isSorted(names), `what someone puts there themselves is sorted in at once (${names.join()})`)

  await olle.getByRole('link').filter({ hasText: 'apple sauce' }).first().click()
  const goal = await spotOf(page, 'pasta')
  await inThingMenu(olle, 'Remove apple sauce from the pantry')
  await seenAtOnce(row(page, 'apple sauce'), false)
  await page.mouse.click(goal.x, goal.y)
  await page.waitForTimeout(300)
  ok(
    pathOf(page) === '/pantry',
    'a tap just when somebody else has removed a thing above opens no other thing',
  )

  const size = page.viewportSize()
  await openPantry(olle)
  await putInLarder(olle, 'rye flakes')
  await row(page, 'rye flakes').waitFor()
  await untilStill(olle)
  await olle.getByRole('link').filter({ hasText: 'rye flakes' }).first().click()
  await olle.getByRole('button', { name: 'More about rye flakes' }).click()
  const remove = olle.getByRole('dialog').getByRole('button', { name: /^Remove rye flakes from the pantry/ })
  await remove.waitFor()
  await page.setViewportSize({ width: 700, height: 900 })
  await untilStill(page)
  const { x, y } = await spotOf(page, 'pasta')
  await remove.click()
  await seenAtOnce(row(page, 'rye flakes'), false)
  await page.mouse.click(x, y)
  await page.getByRole('heading', { level: 1, name: 'pasta', exact: true }).waitFor()
  ok(
    x !== goal.x || y !== goal.y,
    `a tap works after the window has got another size, also just when something else changes (${goal.y}, ${y})`,
  )
  if (size !== null) await page.setViewportSize(size)
}

const scrolledDialog = async (ok: Ok, { page }: Shopper, olle: Page) => {
  const before = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 420 })
  await inThingMenu(page, 'Merge with another')
  const rows = page.getByRole('dialog').locator('[data-still^="merge with"]')
  await rows.first().waitFor()
  await untilStill(page)
  const first = await rows.first().boundingBox()
  await page.mouse.move((first?.x ?? 0) + 40, (first?.y ?? 0) + 20)
  await page.mouse.wheel(0, 90)
  await untilStill(page)
  const scrolled = await rows.first().boundingBox()

  await olle.goto(page.url())
  await olle.getByPlaceholder('Write a comment').fill('The wide ones')
  await olle.getByRole('button', { name: 'Send' }).click()
  await seenAtOnce(page.getByText('The wide ones'))
  await page.mouse.click((first?.x ?? 0) + 40, (first?.y ?? 0) + 20)
  await page.waitForTimeout(300)
  ok(
    first?.y !== scrolled?.y && (await page.getByText('Which name stays?').isVisible()),
    `a tap in a dialog that has been scrolled works, also just when something else changes (${first?.y}, ${scrolled?.y})`,
  )
  await page.keyboard.press('Escape')
  if (before !== null) await page.setViewportSize(before)
}

const addedByBoth = async (ok: Ok, { page }: Shopper, olle: Page, list: string) => {
  await openPantry(page)
  await page.getByRole('button', { name: 'By thing', exact: true }).click()
  const offer = page.getByRole('button', { name: `Add quinoa to ${list}` })
  await offer.waitFor()
  await untilStill(page)
  const box = await offer.boundingBox()
  await openList(olle, list)
  await add(olle, 'quinoa')
  await seenAtOnce(page.getByRole('row').filter({ hasText: 'quinoa' }).locator('.on-it'))
  await page.mouse.click((box?.x ?? 0) + 20, (box?.y ?? 0) + 15)
  await page.waitForTimeout(300)
  ok(
    pathOf(page) === '/pantry' && (await thing(olle, 'quinoa').count()) === 1,
    'a tap on “Add” just when somebody else has added the same does nothing',
  )
  await page.getByRole('button', { name: 'By place', exact: true }).click()
}

export const pantryStays = async (ok: Ok, elin: Shopper, olle: Shopper, list: string) => {
  const before = olle.page.viewportSize()
  await olle.page.setViewportSize({ width: 1280, height: 900 })
  await openPantry(olle.page)
  await rowsOfOthers(ok, elin, olle.page)
  await scrolledDialog(ok, elin, olle.page)
  await addedByBoth(ok, elin, olle.page, list)
  if (before !== null) await olle.page.setViewportSize(before)
}
