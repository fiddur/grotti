import type { Page } from 'playwright-core'

import type { Shopper } from './shopping.ts'

import { backToList, inGroup, makeList, openItem, thing, untilStill } from './shopping.ts'

type Ok = (held: boolean, what: string) => void

const JUST_ADDED = 'Just added'

const namesIn = (page: Page, group: string): Promise<string[]> =>
  page.getByRole('region', { name: group, exact: true }).locator('.thing strong').allTextContents()

const write = async (page: Page, text: string) => {
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
}

const isInField = (page: Page): Promise<boolean> =>
  page.getByLabel('Add to the list', { exact: true }).evaluate((field) => field === document.activeElement)

const topOfField = async (page: Page): Promise<number> => {
  await untilStill(page)

  return page
    .getByLabel('Add to the list', { exact: true })
    .evaluate((field) => Math.round(field.getBoundingClientRect().top))
}

export const seesItLand = async (
  ok: Ok,
  shoot: (page: Page, what: string) => Promise<void>,
  { page }: Shopper,
) => {
  const wide = page.viewportSize() ?? { width: 1280, height: 900 }
  await page.goto('/')
  await makeList(page, 'Picnic')
  await page.getByLabel('Add to the list', { exact: true }).click()
  for (const text of ['6 buns', '2 l juice', 'cheese']) await write(page, text)
  await inGroup(page, JUST_ADDED, 'cheese').waitFor()
  ok((await namesIn(page, JUST_ADDED)).join() === 'cheese,juice,buns', 'the latest thing is by the field')
  ok(await isInField(page), 'the field is ready for the next thing')
  await write(page, '4 buns')
  await inGroup(page, JUST_ADDED, 'buns').getByText('10').waitFor()
  ok((await namesIn(page, JUST_ADDED))[0] === 'buns', 'what was there already comes up with its new amount')
  await page.getByRole('heading', { level: 1 }).click()
  await page.getByRole('region', { name: JUST_ADDED, exact: true }).waitFor({ state: 'detached' })
  await thing(page, 'cheese').waitFor()
  ok(true, 'things go to their places when the adding is done')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByLabel('Add to the list', { exact: true }).click()
  await page.getByRole('heading', { level: 2, name: 'Add to the list', exact: true }).waitFor()
  await write(page, '3 lemons')
  await inGroup(page, JUST_ADDED, 'lemons').waitFor()
  await thing(page, 'juice').waitFor()
  ok(true, 'on a phone, the list is there while things are added')
  await shoot(page, 'adding')
  await page.setViewportSize({ width: 390, height: 440 })
  await write(page, 'juice')
  await inGroup(page, JUST_ADDED, 'juice').waitFor()
  const top = await topOfField(page)
  for (const text of ['2 lemons', '1 l juice']) await write(page, text)
  await inGroup(page, JUST_ADDED, 'juice').getByText('3').waitFor()
  ok(
    (await topOfField(page)) === top && (await namesIn(page, JUST_ADDED)).join() === 'juice,lemons',
    'the field stays where it is when more is added of what was just added',
  )
  await openItem(page, 'lemons')
  await backToList(page)
  await inGroup(page, JUST_ADDED, 'lemons').waitFor()
  ok(true, 'what was just added is still there after a look at one of them')
  await backToList(page)
  await page.getByRole('region', { name: JUST_ADDED, exact: true }).waitFor({ state: 'detached' })
  await thing(page, 'lemons').waitFor()
  await page.setViewportSize(wide)
}
