import type { Page } from 'playwright-core'

import type { Shopper } from './shopping.ts'

import { answerOf, textIn } from './asking.ts'
import { asApp, connectApp, listIdIn } from './needs.ts'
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
import { seenAtOnce } from './still.ts'

type Ok = (held: boolean, what: string) => void

type Shoot = (page: Page, what: string) => Promise<void>

const LIST = 'Saturday'

const LONGER_THAN_ROWS_STAY = 5000

const WIDTHS = [320, 340, 360, 375, 390, 412, 430, 600, 680, 1280]

const A_ROW = 120

const LONG_NAMES = [
  'soap',
  'toilet paper',
  '2 packets red lentils',
  '1 jar roasted red peppers',
  '500 g organic chicken fillets',
  '12 packets gluten free crispbread',
  '3 bottles sparkling water with lemon and lime',
]

const NEEDED = Array.from({ length: 12 }, (_, at) =>
  'Beans in tomato sauce, two sorts'.slice(0, 9 + at * 2).trim(),
)

const act = async (page: Page, name: string) => {
  await untilStill(page)
  await page.getByRole('toolbar').getByRole('button', { name, exact: true }).click()
}

const tagged = (page: Page, name: string, label: string) =>
  thing(page, name).locator('.label-tag').getByText(label, { exact: true })

const labelled = (page: Page, name: string, label: string) =>
  thing(page, name).getByRole('img', { name: label, exact: true })

const heightsNow = (page: Page): Promise<string[]> =>
  page.locator('.thing').evaluateAll((rows) =>
    rows.map((row) => {
      const { height, bottom } = row.getBoundingClientRect()
      const emojis = [...row.querySelectorAll('.label-emojis > span')]
      const isOutside = emojis.some((emoji) => emoji.getBoundingClientRect().bottom > bottom)

      return `${Math.round(height)}${isOutside ? ' with emojis outside' : ''}`
    }),
  )

const heightsOf = async (page: Page): Promise<string[]> => {
  const before = page.viewportSize()
  const all: string[] = []
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 })
    await page.waitForTimeout(100)
    all.push(...(await heightsNow(page)))
  }
  if (before !== null) await page.setViewportSize(before)

  return all
}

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
  await shoot(page, 'list-labelled')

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

const needLongNames = async (page: Page): Promise<string> => {
  const list_id = listIdIn(page)
  const household_id = textIn(await answerOf(page, 'GET', `/api/lists/${list_id}`), 'list', 'household_id')
  const { key, app_id } = await connectApp(page, list_id, household_id)
  await asApp(page, key, 'POST', `/api/households/${household_id}/things`, {
    things: NEEDED.map((name) => ({ name })),
  })
  const needs = NEEDED.map((name, at) => ({
    key: name,
    name,
    amount: 8,
    unit: 'kg',
    ...(at % 2 === 0 ? { label: 'Stew on Thursday' } : {}),
  }))
  await asApp(page, key, 'PUT', `/api/lists/${list_id}/needs`, { needs })

  return app_id
}

const takesNoRoom = async (ok: Ok, shoot: Shoot, { page }: Shopper, olle: Shopper) => {
  await page.goto('/')
  await makeList(page, 'Long names')
  await add(page, ...LONG_NAMES)
  const app_id = await needLongNames(page)
  await openList(page, 'Long names')
  await thing(page, NEEDED.at(-1) ?? '').waitFor()
  await openList(olle.page, 'Long names')
  const names = await page.locator('.thing strong').allTextContents()
  const heights = async () => {
    const atHome = await heightsOf(page)
    await untilStill(page)
    await shop(page)
    const inStore = await heightsOf(page)
    await untilStill(page)
    await done(page)

    return [...atHome, ...inStore].join()
  }
  const without = await heights()
  const wide = page.viewportSize()
  await page.setViewportSize({ width: 360, height: 800 })
  await page.waitForTimeout(100)
  const seen = (await heightsNow(page)).join()
  for (const label of ['Needed now', 'If found']) {
    await select(olle.page, ...names)
    await markWith(olle.page, label)
    for (const name of names) await labelled(page, name, label).waitFor()
    ok(
      (await heightsNow(page)).join() === seen,
      `no row gets higher or lower when someone else adds “${label}”`,
    )
    await select(page, 'soap')
    ok((await heightsNow(page)).join() === seen, 'nor when something is selected after that')
    await select(page, 'soap')
  }
  await shoot(page, 'list-long-names')
  if (wide !== null) await page.setViewportSize(wide)
  ok(
    (await heights()) === without,
    'labels with emojis make no row higher in any width and stay within it, at home or in the store',
  )
  await page.setViewportSize({ width: 360, height: 800 })
  await shop(page)
  await untilStill(page)
  const row = page.locator('.thing:has(.emojis-below)').first()
  const name = await row.locator('strong').boundingBox()
  await page.mouse.click((name?.x ?? 0) + 20, (name?.y ?? 0) + 10)
  await row.and(page.locator('.ticked')).waitFor()
  ok(true, 'a tap on a name with emojis under it ticks the row in the store')
  if (wide !== null) await page.setViewportSize(wide)
  const inCart = page.locator('.beside-rows .cart .thing')
  await inCart.waitFor()
  ok(
    (await heightsNow(page)).at(-1) === '56' && !(await inCart.getByRole('img').isVisible()),
    'the cart beside the list keeps its low rows, without labels',
  )
  await done(page)
  await answerOf(page, 'DELETE', `/api/me/apps/${app_id}`)
}

const staysInPlace = async (ok: Ok, { page }: Shopper) => {
  const before = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 844 })
  const names = await page.locator('.thing strong').allTextContents()
  const name = names.at(names.length / 2) ?? ''
  const scrolled = () => page.evaluate(() => scrollY)
  for (const { what, end } of [
    { what: 'a label is chosen', end: () => markWith(page, 'Needed now') },
    { what: 'nothing is selected any more', end: () => act(page, 'Stop selecting') },
    { what: 'something is removed', end: () => act(page, 'Remove') },
  ]) {
    await thing(page, name).evaluate((row) => row.scrollIntoView({ block: 'center' }))
    await select(page, name)
    await untilStill(page)
    const started = await scrolled()
    await end()
    await page.getByRole('toolbar').waitFor({ state: 'detached' })
    await untilStill(page)
    ok(
      started > A_ROW && Math.abs((await scrolled()) - started) < A_ROW,
      `a long list does not jump when ${what}`,
    )
  }
  if (before !== null) await page.setViewportSize(before)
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

const undoWaits = async (ok: Ok, { page }: Shopper, olle: Shopper) => {
  const before = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 844 })
  await select(page, 'eggs')
  await act(page, 'Remove')
  await page.getByText('eggs was removed').waitFor()
  await openItem(page, 'wine')
  await page.getByRole('button', { name: 'Undo', exact: true }).waitFor({ state: 'detached' })
  await page.goBack()
  await untilStill(page)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await thing(olle.page, 'eggs').getByText('12').waitFor()
  ok(true, 'what was removed can be brought back after a look at something else')
  if (before !== null) await page.setViewportSize(before)
}

const toPantry = async (page: Page) => {
  await untilStill(page)
  await page.getByRole('toolbar').getByRole('link', { name: 'Put in the pantry' }).click()
  await page.getByRole('heading', { level: 1, name: 'Put in the pantry', exact: true }).waitFor()
}

const goesToPantry = async (ok: Ok, { page }: Shopper, olle: Shopper) => {
  await select(page, 'eggs')
  const address = page.url()
  for (const leave of [
    () => page.goBack(),
    () => page.getByRole('link', { name: 'To the list', exact: true }).click(),
  ]) {
    await toPantry(page)
    await leave()
    await page.getByText('1 selected').waitFor()
    ok(
      (await selected(page)).join() === 'eggs' && page.url() === address,
      'what was selected still is after a look at where it goes',
    )
  }
  await toPantry(page)
  ok((await page.locator('.to-put').count()) === 1, 'only what was selected goes to the pantry')
  await page.getByLabel('Where eggs goes').selectOption({ label: 'Not in the pantry' })
  await untilStill(page)
  await page.getByRole('button', { name: 'Take off the list' }).click()
  await page.getByRole('heading', { level: 1, name: LIST }).waitFor()
  await thing(olle.page, 'eggs').waitFor({ state: 'detached' })
  ok(true, 'and it is taken off the list without being ticked')
}

const missesWhatMoved = async (ok: Ok, { page }: Shopper, olle: Shopper) => {
  const before = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 844 })
  const middleOf = async (name: string) => {
    const box = await page.getByRole('toolbar').getByText(name, { exact: true }).boundingBox()
    if (box === null) throw new Error(`${name} is not offered`)

    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const put_back = page.getByRole('toolbar').getByRole('button', { name: 'Put back' })
  await shop(olle.page)
  await tick(olle.page, 'wine')
  await inGroup(page, 'Ticked off', 'wine').waitFor()
  await select(page, 'wine')
  await untilStill(page)
  const goal = await middleOf('Put back')
  await tick(olle.page, 'wine')
  await seenAtOnce(put_back, false)
  await page.mouse.click(goal.x, goal.y)
  await page.waitForTimeout(700)
  ok(
    (await selected(page)).join() === 'wine',
    'a tap on Put back does not remove what somebody else has just put back',
  )
  const pantry = await middleOf('Pantry')
  await tick(olle.page, 'wine')
  await seenAtOnce(put_back)
  await page.mouse.click(pantry.x + 40, pantry.y)
  await page.waitForTimeout(700)
  ok(
    (await selected(page)).join() === 'wine' && (await olle.page.locator('.thing.ticked').count()) === 1,
    'a tap on Pantry puts nothing back when somebody else has just ticked it off',
  )
  await page.getByRole('button', { name: 'Stop selecting' }).click()
  await tick(olle.page, 'wine')
  await group(page, 'Ticked off').waitFor({ state: 'detached' })
  await done(olle.page)
  if (before !== null) await page.setViewportSize(before)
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

const changesLabels = async (ok: Ok, shoot: Shoot, { page }: Shopper, olle: Shopper) => {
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
  await tagged(olle.page, 'capers', 'On sale').waitFor()
  ok(true, 'the household chooses its own labels, and what is removed goes from the things too')

  await page.getByRole('button', { name: 'On sale', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Another emoji').fill('sale 🎈🦊')
  ok(
    (await page.getByRole('dialog').getByLabel('Another emoji').inputValue()) === '🦊',
    'of what is written for an emoji only the last emoji is kept',
  )
  await shoot(page, 'label-emoji')
  await page.getByRole('dialog').getByRole('button', { name: '💰', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
  await labelled(olle.page, 'capers', 'On sale').getByText('💰').waitFor()
  ok((await tagged(olle.page, 'capers', 'On sale').count()) === 0, 'and an emoji takes the place of its name')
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
  await undoWaits(ok, elin, olle)
  await goesToPantry(ok, elin, olle)
  await missesWhatMoved(ok, elin, olle)
  await othersShop(ok, elin, olle)
  await takesNoRoom(ok, shoot, elin, olle)
  await staysInPlace(ok, elin)
  await openList(olle.page, LIST)
  await changesLabels(ok, shoot, elin, olle)
}
