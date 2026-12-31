import type { Locator, Page } from 'playwright-core'

export interface Shopper {
  page: Page
  name: string
}

const LONG_ENOUGH = 600

export const untilStill = async (page: Page) => {
  await page.evaluate(() => {
    delete document.documentElement.dataset['places']
  })
  await page.waitForFunction((long_enough) => {
    const { dataset } = document.documentElement
    const places = [...document.querySelectorAll<HTMLElement>(':is(main, dialog) [data-still]')]
      .map((row) => `${row.dataset['still']} ${Math.round(row.getBoundingClientRect().top + scrollY)}`)
      .join()
    if (dataset['places'] !== places) {
      dataset['places'] = places
      dataset['since'] = String(performance.now())
    }

    return performance.now() - Number(dataset['since']) > long_enough
  }, LONG_ENOUGH)
}

export const makeList = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'New list', exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name of the list').fill(name)
  await dialog.getByRole('button', { name: 'Make the list' }).click()
  await openedList(page, name)
}

export const openedList = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true }).waitFor()

export const openList = async (page: Page, name: string) => {
  await page.goto('/')
  await untilStill(page)
  await page.locator('.list-card').filter({ hasText: name }).click()
  await openedList(page, name)
}

export const thing = (page: Page, name: string) =>
  page.locator('.thing').filter({ has: page.getByRole('link', { name, exact: true }) })

export const group = (page: Page, name: string) =>
  page.getByRole('region', { name: new RegExp(`^${name}(, \\d+)?$`) })

export const inGroup = (page: Page, name_of_group: string, name: string) =>
  group(page, name_of_group)
    .locator('.thing')
    .filter({ has: page.getByRole('link', { name, exact: true }) })

export const inSection = (page: Page, section: string, name: string) =>
  thing(page, name).locator('.in-section').getByText(section, { exact: true })

export const TICKED = '(In the cart|Ticked off)'

export const shop = async (page: Page) => {
  await untilStill(page)
  await page.getByRole('button', { name: 'Shop', exact: true }).filter({ visible: true }).click()
  await page.locator('.list-head.is-green').waitFor()
}

export const done = async (page: Page) => {
  await untilStill(page)
  await page.getByRole('button', { name: 'Done', exact: true }).filter({ visible: true }).click()
  await page.locator('.list-head.is-green').waitFor({ state: 'detached' })
}

export const tick = async (page: Page, name: string) => {
  await untilStill(page)
  await page.getByRole('checkbox', { name: `Tick off ${name}`, exact: true }).click()
}

export const buy = async (page: Page, ...names: string[]) => {
  await shop(page)
  for (const name of names) await tick(page, name)
  await done(page)
}

export const select = async (page: Page, ...names: string[]) => {
  for (const name of names) {
    await untilStill(page)
    await page.getByRole('checkbox', { name: `Select ${name}`, exact: true }).click()
  }
}

export const backToList = async (page: Page) => {
  const back = page.getByRole('button', { name: 'To the list', exact: true }).filter({ visible: true })
  if ((await back.count()) > 0) await back.click()
}

export const tickedBy = (row: Locator, who: string) =>
  row.getByText(new RegExp(`^(Ticked off by )?${who}, `, 'i')).filter({ visible: true })

export const add = async (page: Page, ...texts: string[]) => {
  const field = page.getByLabel('Add to the list', { exact: true })
  for (const text of texts) {
    await field.fill(text)
    await field.press('Enter')
    await page.getByText(/is on the list$/).waitFor()
  }
  await backToList(page)
}

export const openItem = async (page: Page, name: string) => {
  await untilStill(page)
  await page.getByRole('link', { name, exact: true }).click()
  await page.getByRole('heading', { level: 2, name, exact: true }).waitFor()
}

export const setAmount = async (page: Page, name: string, amount: string) => {
  await openItem(page, name)
  await page.getByLabel('Amount', { exact: true }).fill(amount)
  await page.getByLabel('Amount', { exact: true }).press('Enter')
  await backToList(page)
}

export const nameField = (page: Page) => page.getByLabel('Name', { exact: true })

export const rename = async (page: Page, name: string) => {
  await nameField(page).fill(name)
  await nameField(page).press('Enter')
  await page.getByRole('heading', { level: 2, name, exact: true }).waitFor()
}

export const comment = async (page: Page, name: string, text: string) => {
  await openItem(page, name)
  await page.getByLabel('Write a comment').fill(text)
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.locator('.written').getByText(text).waitFor()
  await backToList(page)
}

export const remove = async (page: Page, name: string) => {
  await openItem(page, name)
  await page.getByRole('button', { name: `Remove ${name} from the list` }).click()
  await thing(page, name).waitFor({ state: 'detached' })
}

export const inThingMenu = async (page: Page, what: string) => {
  await untilStill(page)
  await page.getByRole('button', { name: /^More about / }).click()
  await page.getByRole('dialog').getByRole('button').filter({ hasText: what }).click()
}

export const chooseToMerge = async (page: Page, other: string) => {
  await untilStill(page)
  await page.getByRole('button', { name: 'Merge with another' }).click()
  await pickToMerge(page, other)
}

export const pickToMerge = async (page: Page, other: string) => {
  await page.getByRole('dialog').getByText('Which is the same thing?').waitFor()
  await untilStill(page)
  await page.getByRole('dialog').getByRole('button').filter({ hasText: other }).click()
  await page.getByRole('dialog').getByText('Which name stays?').waitFor()
  await untilStill(page)
}

export const merge = async (page: Page) => {
  await untilStill(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Merge', exact: true }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
}

export const chooseInMenu = async (page: Page, what: string) => {
  await untilStill(page)
  await page.getByRole('button', { name: 'More about the list' }).click()
  await page.getByRole('dialog').getByRole('button').filter({ hasText: what }).click()
}

export const cut = async ({ page }: Shopper) => {
  await page.context().setOffline(true)
  await page.getByText('No connection.').waitFor()
}

export const connect = async ({ page }: Shopper) => {
  await page.context().setOffline(false)
  await page.getByText('You are back online.').waitFor()
}
