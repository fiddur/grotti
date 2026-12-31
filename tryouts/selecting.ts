import type { Page } from 'playwright-core'

import type { Shopper } from './shopping.ts'

import {
  add,
  buy,
  done,
  group,
  inGroup,
  makeList,
  openItem,
  openList,
  select,
  shop,
  thing,
  tick,
  TICKED,
  untilStill,
} from './shopping.ts'

type Ok = (held: boolean, what: string) => void

type Shoot = (page: Page, what: string) => Promise<void>

const LIST = 'Saturday'

const LONGER_THAN_ROWS_STAY = 5000

const act = async (page: Page, name: string) => {
  await untilStill(page)
  await page.getByRole('toolbar').getByRole('button', { name, exact: true }).click()
}

const labelled = (page: Page, name: string, label: string) =>
  thing(page, name).locator('.label-tag').getByText(label, { exact: true })

const selected = (page: Page): Promise<string[]> => page.locator('.thing.selected strong').allTextContents()

const markWith = async (page: Page, label: string) => {
  await act(page, 'Label')
  await untilStill(page)
  await page.getByRole('dialog').getByRole('checkbox', { name: label }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
}

const onlySelects = async (ok: Ok, shoot: Shoot, { page }: Shopper, olle: Shopper) => {
  const rows = () => page.locator('.thing strong').allTextContents()
  const before = await rows()
  await select(page, 'eggs', 'wine')
  await page.getByText('2 selected').waitFor()
  await page.waitForTimeout(LONGER_THAN_ROWS_STAY)
  ok(
    (await rows()).join() === before.join() && (await selected(page)).join() === 'eggs,wine',
    'what is selected stays where it is, however long it takes',
  )
  ok((await olle.page.locator('.thing.ticked').count()) === 0, 'and nothing is ticked off')
  await shoot(page, 'list-selected')
}

const labels = async (ok: Ok, shoot: Shoot, { page }: Shopper, olle: Shopper) => {
  await act(page, 'Label')
  await shoot(page, 'list-label')
  await page.keyboard.press('Escape')
  ok((await selected(page)).length === 2, 'closing the labels leaves what is selected')
  await markWith(page, 'Needed now')
  for (const name of ['eggs', 'wine']) await labelled(olle.page, name, 'Needed now').waitFor()
  ok((await selected(page)).length === 0, 'several things get a label at once, and everyone sees it')

  await select(page, 'eggs', 'capers')
  await act(page, 'Label')
  await page.getByRole('dialog').getByText('1 of 2 have it').waitFor()
  await page.keyboard.press('Escape')
  await select(page, 'capers')
  await markWith(page, 'Needed now')
  await labelled(olle.page, 'eggs', 'Needed now').waitFor({ state: 'detached' })
  ok(true, 'and it is taken off when all that are selected have it')

  await openItem(olle.page, 'capers')
  await untilStill(olle.page)
  const button = olle.page.getByRole('group', { name: 'Labels' }).getByRole('button', { name: 'If found' })
  await button.click()
  await labelled(page, 'capers', 'If found').waitFor()
  ok(true, 'a thing gets a label on its own page too')
  await openList(olle.page, LIST)
}

const removes = async (ok: Ok, shoot: Shoot, { page }: Shopper, olle: Shopper) => {
  await select(page, 'eggs', 'capers')
  await untilStill(page)
  const goal = await page.getByRole('toolbar').getByRole('button', { name: 'Remove' }).boundingBox()
  await act(page, 'Remove')
  await page.mouse.click((goal?.x ?? 0) + 20, (goal?.y ?? 0) + 20)
  await page.getByText('2 things were removed').waitFor()
  await thing(olle.page, 'eggs').waitFor({ state: 'detached' })
  await page.waitForTimeout(700)
  ok(
    (await page.locator('.list-head.is-green').count()) === 0 && (await selected(page)).length === 0,
    'a second tap on Remove does nothing else',
  )
  await shoot(page, 'list-removed')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await labelled(olle.page, 'capers', 'If found').waitFor()
  await thing(olle.page, 'eggs').getByText('12').waitFor()
  ok(true, 'what was removed is brought back as it was')
}

const goesToPantry = async (ok: Ok, { page }: Shopper, olle: Shopper) => {
  await select(page, 'eggs')
  await untilStill(page)
  await page.getByRole('toolbar').getByRole('link', { name: 'Put in the pantry' }).click()
  await page.getByRole('heading', { level: 1, name: 'Put in the pantry', exact: true }).waitFor()
  ok((await page.locator('.to-put').count()) === 1, 'only what was selected goes to the pantry')
  await page.getByLabel('Where eggs goes').selectOption({ label: 'Not in the pantry' })
  await untilStill(page)
  await page.getByRole('button', { name: 'Take off the list' }).click()
  await page.getByRole('heading', { level: 1, name: LIST }).waitFor()
  await thing(olle.page, 'eggs').waitFor({ state: 'detached' })
  ok(true, 'and it is taken off the list without being ticked')
}

const othersShop = async (ok: Ok, { page }: Shopper, olle: Shopper) => {
  await select(page, 'wine')
  await shop(olle.page)
  await labelled(olle.page, 'capers', 'If found').waitFor()
  await tick(olle.page, 'wine')
  await inGroup(page, 'Ticked off', 'wine').waitFor()
  ok((await selected(page)).join() === 'wine', 'what somebody else ticks off is still selected')
  await act(page, 'Put back')
  await inGroup(olle.page, 'In the cart', 'wine').waitFor({ state: 'detached' })
  await group(page, 'Ticked off').waitFor({ state: 'detached' })
  ok(true, 'and can be put back')
  await done(olle.page)
  await select(page, 'wine')
  await buy(page, 'wine')
  ok((await selected(page)).length === 0, 'nothing is selected any more when the shopping begins')
  await group(page, TICKED).waitFor()
}

const changesLabels = async (ok: Ok, { page }: Shopper, olle: Shopper) => {
  await page.goto('/household')
  await page.getByRole('button', { name: 'Add a label', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Name of the label').fill('On sale')
  await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('button', { name: 'If found', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove the label' }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await labelled(olle.page, 'capers', 'If found').waitFor({ state: 'detached' })
  await select(olle.page, 'capers')
  await markWith(olle.page, 'On sale')
  await labelled(olle.page, 'capers', 'On sale').waitFor()
  ok(true, 'the household chooses its own labels, and what is removed goes from the things too')
}

export const selectsAtHome = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  await elin.page.goto('/')
  await makeList(elin.page, LIST)
  await add(elin.page, '12 eggs', '2 bottles wine', 'capers', 'rye bread')
  await openList(elin.page, LIST)
  await openList(olle.page, LIST)
  await onlySelects(ok, shoot, elin, olle)
  await labels(ok, shoot, elin, olle)
  await removes(ok, shoot, elin, olle)
  await goesToPantry(ok, elin, olle)
  await othersShop(ok, elin, olle)
  await changesLabels(ok, elin, olle)
}
