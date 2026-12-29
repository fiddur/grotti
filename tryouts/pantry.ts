import type { Locator, Page } from 'playwright-core'

import type { Shopper } from './shopping.ts'

import {
  add,
  backToList,
  chooseInMenu,
  connect,
  cut,
  group,
  inGroup,
  inSection,
  inThingMenu,
  makeList,
  merge,
  nameField,
  openItem,
  openList,
  pickToMerge,
  remove,
  thing,
  tick,
  untilStill,
} from './shopping.ts'
import { pantryStays } from './still-pantry.ts'

type Ok = (held: boolean, what: string) => void

type Shoot = (page: Page, what: string) => Promise<void>

const SUNDAY = 'Sunday shopping'

const openPantry = async (page: Page) => {
  await page.goto('/pantry')
  await page.getByRole('heading', { level: 1, name: 'Pantry', exact: true }).waitFor()
}

const placeCard = (page: Page, place: string) =>
  page.locator('.in-place').filter({ has: page.getByRole('heading', { name: place, exact: true }) })

const inPlace = (page: Page, place: string, name: string) =>
  placeCard(page, place)
    .getByRole('listitem')
    .filter({ has: page.getByText(name, { exact: true }) })

const stockCard = (page: Page, place: string) =>
  page.locator('.stock').filter({ has: page.getByRole('heading', { level: 2, name: place, exact: true }) })

const openThing = async (page: Page, name: string) => {
  await openPantry(page)
  await page.getByLabel('Where is it?').fill(name)
  await page.getByRole('link', { name, exact: true }).first().waitFor()
  await untilStill(page)
  await page.getByRole('link', { name, exact: true }).first().click()
  await page.getByRole('heading', { level: 1, name, exact: true }).waitFor()
}

const amountIn = (page: Page, place: string) =>
  stockCard(page, place).getByLabel('Amount, if you know it', { exact: true })

const countIn = async (page: Page, place: string, amount: string) => {
  await amountIn(page, place).fill(amount)
  await amountIn(page, place).press('Enter')
}

const has = async (page: Page, place: string, amount: string) => {
  await page.waitForFunction(
    ([title, wanted]) =>
      [...document.querySelectorAll('.stock')].some(
        (card) =>
          card.querySelector('h2')?.textContent === title && card.querySelector('input')?.value === wanted,
      ),
    [place, amount],
  )
}

const addToPantry = async (page: Page, name: string, amount: string, place: string) => {
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('What is it?').fill(name)
  await dialog.getByLabel('Amount, if you know it').fill(amount)
  await dialog.getByLabel('Place', { exact: true }).selectOption({ label: place })
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
}

const namesFitOnTablet = async (ok: Ok, page: Page, names: string) => {
  const before = page.viewportSize()
  await page.setViewportSize({ width: 800, height: 900 })
  const widths = await page
    .locator(names)
    .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().width))
  ok(widths.length > 0 && Math.min(...widths) > 150, `${names} has room on a tablet held upright`)
  if (before !== null) await page.setViewportSize(before)
  await untilStill(page)
}

const amountsBesideNames = async (ok: Ok, page: Page) => {
  const before = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 844 })
  const rows = await page.locator('.to-put').evaluateAll((all) =>
    all.map((row) => {
      const edge = (part: string) => row.querySelector(part)?.getBoundingClientRect() ?? new DOMRect()

      return edge('.bought').left >= edge('.grow').right && edge('select').top >= edge('.bought').bottom
    }),
  )
  ok(rows.length > 0 && rows.every(Boolean), 'on a phone, the amount is beside the name and the place below')
  if (before !== null) await page.setViewportSize(before)
  await untilStill(page)
}

const ON_PHONES = [390, 320]

const topOfPantry = async (ok: Ok, { page }: Shopper) => {
  const before = page.viewportSize()
  await openPantry(page)
  for (const width of ON_PHONES) {
    await page.setViewportSize({ width, height: 700 })
    const boxOf = async (what: Locator) =>
      (await what.boundingBox()) ?? { x: width, y: 700, width: 0, height: 0 }
    const button = (name: string) => boxOf(page.getByRole('button', { name, exact: true }))
    const [count, add_one, by_thing] = [
      await button('Count a place'),
      await button('Add to pantry'),
      await button('By thing'),
    ]
    const field = await boxOf(page.getByLabel('Where is it?'))
    const rows = [count.y, field.y, by_thing.y, 260]
    ok(
      count.y === add_one.y &&
        add_one.x + add_one.width <= width &&
        rows.every((y, at) => at === 0 || y > (rows[at - 1] ?? 0)),
      `what is done with the pantry has room in three rows at ${width} px`,
    )
  }
  if (before !== null) await page.setViewportSize(before)
  await untilStill(page)
}

const outAndSome = async (ok: Ok, { page }: Shopper) => {
  await openThing(page, 'milk')
  const level = (name: string) => stockCard(page, 'Fridge').getByRole('button', { name, exact: true })
  const isAt = (name: string) =>
    stockCard(page, 'Fridge').getByRole('button', { name, exact: true, pressed: true }).waitFor()
  const was = await amountIn(page, 'Fridge').inputValue()
  await untilStill(page)
  await level('Out').click()
  await isAt('Out')
  await has(page, 'Fridge', '')
  await amountIn(page, 'Fridge').fill('1 l')
  await isAt('Some')
  await level('Out').click()
  await isAt('Out')
  await has(page, 'Fridge', '')
  await countIn(page, 'Fridge', was)
  await isAt('Some')
  await has(page, 'Fridge', was)
  await amountIn(page, 'Fridge').fill('0')
  await isAt('Out')
  await countIn(page, 'Fridge', was)
  await isAt('Some')
  ok(true, 'Out empties the amount, and what is written there says at once if there is some')
}

const LONG_NAME = 'wholegrain spelt flour from the mill for Grönsaksbuljongtärningar'

const wordsHoldInTable = async (ok: Ok, page: Page) => {
  const before = page.viewportSize()
  await openPantry(page)
  await page.getByRole('button', { name: /^Add/ }).first().click()
  await addToPantry(page, LONG_NAME, '2 kg', 'Larder')
  await page.getByRole('button', { name: 'By thing', exact: true }).click()
  await page.getByRole('link', { name: LONG_NAME, exact: true }).waitFor()
  for (const width of [761, 1080, 1081]) {
    await page.setViewportSize({ width, height: 900 })
    const broken = await page.locator('.all-in-pantry tbody :is(th, td)').evaluateAll((cells) =>
      cells.flatMap((cell) => {
        const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
        const found: string[] = []
        while (texts.nextNode() !== null) {
          const text = texts.currentNode.textContent ?? ''
          for (const { index, 0: word } of text.matchAll(/\S+/g)) {
            const range = document.createRange()
            range.setStart(texts.currentNode, index)
            range.setEnd(texts.currentNode, index + word.length)
            if (new Set([...range.getClientRects()].map(({ top }) => top)).size > 1) found.push(word)
          }
        }

        return found
      }),
    )
    ok(broken.length === 0, `no word is broken in the pantry at ${width} px ${broken.join(' ')}`.trim())
  }
  await page.getByRole('button', { name: 'By place', exact: true }).click()
  if (before !== null) await page.setViewportSize(before)
}

const startFromEmpty = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  await openPantry(olle.page)
  await olle.page.getByText('Fill it as it suits you').waitFor()
  ok(
    (await olle.page.getByRole('button', { name: 'Add Spice rack' }).count()) === 0,
    'a member is not offered to add places',
  )
  await elin.page.goto('/')
  await elin.page.getByRole('link', { name: 'Pantry', exact: true }).click()
  await elin.page.getByRole('button', { name: 'Add Spice rack' }).click()
  await elin.page.locator('.starter.there').filter({ hasText: 'Spice rack' }).waitFor()
  ok(true, 'an empty pantry starts with the places where food is kept')
  await shoot(elin.page, 'pantry-empty')

  await elin.page.getByRole('button', { name: /^Add one thing/ }).click()
  await addToPantry(elin.page, 'porridge rice', '300 g', 'Larder')
  await inPlace(elin.page, 'Larder', 'porridge rice').getByText('300 g').waitFor()
  await inPlace(olle.page, 'Larder', 'porridge rice').getByText('300 g').waitFor()
  ok(true, 'the first thing shows in the pantry of both')
}

const putAwayOffline = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  const { page } = elin
  await page.goto('/')
  await makeList(page, SUNDAY)
  await add(page, '58 g almond flour', '1.5 kg porridge rice', '2 l milk', '1 bottle dish soap', '3 lemons')
  for (const name of ['almond flour', 'porridge rice', 'milk', 'dish soap']) await tick(page, name)
  await openList(olle.page, SUNDAY)
  await inGroup(olle.page, 'In the cart', 'dish soap').waitFor()

  await cut(elin)
  await inGroup(page, 'In the cart', 'dish soap').waitFor()
  await untilStill(page)
  await group(page, 'In the cart').getByRole('link', { name: 'Put in the pantry', exact: true }).click()
  await page.getByRole('heading', { level: 1, name: 'Put in the pantry', exact: true }).waitFor()
  ok(
    (await page.getByLabel('Where porridge rice goes').locator('option:checked').textContent()) === 'Larder',
    'what is in the pantry already goes to the place where it is',
  )
  await page.getByText('300 g there already').waitFor()
  await namesFitOnTablet(ok, page, '.to-put .grow')
  await amountsBesideNames(ok, page)
  await page.getByLabel('Amount of almond flour').fill('half a')
  await untilStill(page)
  await page.getByRole('button', { name: 'Put 4 in the pantry' }).click()
  await page.locator('.wrong').waitFor()
  await page.getByLabel('Amount of almond flour').fill('500 g')
  await page.getByText('You needed 58 g').waitFor()
  await page.getByLabel('Where milk goes').selectOption({ label: 'Fridge' })
  await page.getByLabel('Where dish soap goes').selectOption({ label: 'Not in the pantry' })
  await shoot(page, 'put-away')
  const size = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 700 })
  await untilStill(page)
  await page.setViewportSize({ width: 390, height: 756 })
  await page.waitForTimeout(100)
  const goal = await page.getByRole('button', { name: 'Put 3 in the pantry' }).boundingBox()
  await page.mouse.click((goal?.x ?? 0) + 40, (goal?.y ?? 0) + 15)
  await page.getByRole('heading', { level: 1, name: SUNDAY }).waitFor()
  ok(true, 'a tap works just when the address bar of the phone has gone')
  if (size !== null) await page.setViewportSize(size)
  await group(page, 'In the cart').waitFor({ state: 'detached' })
  await thing(page, 'lemons').waitFor()
  ok(true, 'the shopping is put away without a connection')

  await openPantry(page)
  await inPlace(page, 'Larder', 'almond flour').getByText('500 g').waitFor()
  await inPlace(page, 'Larder', 'porridge rice').getByText('1.8 kg').waitFor()
  await inPlace(page, 'Fridge', 'milk').getByText('2 l').waitFor()
  await inPlace(page, 'Fridge', 'milk').getByText('Waiting to be sent').waitFor()
  ok(
    (await page.getByText('dish soap').count()) === 0,
    'Grotti opens without a connection, with the shopping in the pantry',
  )
  await shoot(page, 'pantry-offline')

  await openThing(olle.page, 'porridge rice')
  await countIn(olle.page, 'Larder', '200 g')
  await olle.page.getByText(/^Counted by you/).waitFor()
  await openList(olle.page, SUNDAY)
  await chooseInMenu(olle.page, 'Put in the pantry')
  await olle.page.getByLabel('Where milk goes').selectOption({ label: 'Fridge' })
  await olle.page.getByLabel('Amount of almond flour').fill('500 g')
  await olle.page.getByLabel('Where dish soap goes').selectOption({ label: 'Not in the pantry' })
  await untilStill(olle.page)
  await olle.page.getByRole('button', { name: 'Put 3 in the pantry' }).click()
  await olle.page.getByRole('heading', { level: 1, name: SUNDAY }).waitFor()
  await group(olle.page, 'In the cart').waitFor({ state: 'detached' })

  await connect(elin)
  for (const one of [page, olle.page]) {
    await openPantry(one)
    await one.locator('.cut-off').waitFor({ state: 'detached' })
    await inPlace(one, 'Fridge', 'milk').getByText('2 l').waitFor()
    await inPlace(one, 'Larder', 'almond flour').getByText('500 g').waitFor()
    await inPlace(one, 'Larder', 'porridge rice').getByText('1.7 kg').waitFor()
  }
  ok(true, 'two put away the same shopping: it is in the pantry once, on top of what was counted')
}

const sameForBoth = async (ok: Ok, elin: Shopper, olle: Shopper) => {
  const seen = []
  for (const { page } of [elin, olle]) {
    await openPantry(page)
    await page.getByRole('button', { name: 'By thing', exact: true }).click()
    const rows = await page.locator('.all-in-pantry tbody tr').evaluateAll((all) =>
      all.map((row) =>
        [...row.querySelectorAll('th, td:not(:last-child), .which > *')]
          .map(({ textContent }) => textContent)
          .toSorted()
          .join(' '),
      ),
    )
    seen.push(rows.map((row) => row.split(/\s+/).join(' ').trim()).join('; '))
    await page.getByRole('button', { name: 'By place', exact: true }).click()
  }
  ok(seen[0] === seen[1] && seen[0] !== '', `both see the same pantry: ${seen.join(' and ')}`)
}

const lastTimesPlace = async (ok: Ok, { page }: Shopper) => {
  await openList(page, SUNDAY)
  await add(page, '1 l milk', '1 bottle dish soap')
  await tick(page, 'milk')
  await tick(page, 'dish soap')
  await chooseInMenu(page, 'Put in the pantry')
  const milk = await page.getByLabel('Where milk goes').locator('option:checked').textContent()
  const soap = await page.getByLabel('Where dish soap goes').locator('option:checked').textContent()
  ok(milk === 'Fridge' && soap === 'Not in the pantry', 'the next time, each thing goes where it went last')
  await page.getByRole('button', { name: 'Just clear them' }).click()
  await page.getByRole('heading', { level: 1, name: SUNDAY }).waitFor()
  await group(page, 'In the cart').waitFor({ state: 'detached' })
  await openPantry(page)
  await inPlace(page, 'Fridge', 'milk').getByText('2 l').waitFor()
  ok(true, 'just clearing leaves the pantry as it is')
}

const countAPlace = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  const { page } = olle
  await openPantry(page)
  await page.getByRole('button', { name: 'Count a place' }).click()
  await page.getByRole('link', { name: /^Larder/ }).click()
  await page.getByRole('heading', { level: 1, name: 'Larder', exact: true }).waitFor()
  await namesFitOnTablet(ok, page, '.to-count .grow')
  await cut(olle)
  await page
    .getByRole('group', { name: 'almond flour' })
    .getByRole('button', { name: 'Plenty', exact: true })
    .click()
  await page.getByLabel('Amount of porridge rice').fill('1 kg')
  await page
    .getByRole('group', { name: 'porridge rice' })
    .getByRole('button', { name: 'Some', exact: true })
    .click()
  await page.getByText('2 of 2').waitFor()
  await page.getByLabel('More things').fill('3 tins crushed tomatoes')
  await page.getByLabel('More things').press('Enter')
  await page.getByText('3 of 3').waitFor()
  await shoot(page, 'count')
  await untilStill(page)
  await page.getByRole('link', { name: 'Done', exact: true }).click()
  await page.reload()
  await inPlace(page, 'Larder', 'crushed tomatoes').getByText('3 cans').waitFor()
  await connect(olle)
  await openPantry(elin.page)
  await inPlace(elin.page, 'Larder', 'crushed tomatoes').getByText('3 cans').waitFor()
  await inPlace(elin.page, 'Larder', 'almond flour').getByText('Plenty').waitFor()
  await inPlace(elin.page, 'Larder', 'porridge rice').getByText('1 kg').waitFor()
  ok(true, 'a place is counted without a connection, and the other sees it afterwards')
}

const oneThing = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  const { page } = elin
  await openPantry(page)
  await page.getByLabel('Where is it?').fill('porr')
  await page.locator('.all-in-pantry').getByText('Larder').waitFor()
  ok((await page.locator('.all-in-pantry tbody tr').count()) === 1, 'a search says where a thing is')
  await page.getByRole('link', { name: 'porridge rice', exact: true }).click()
  await page.getByRole('heading', { level: 1, name: 'porridge rice', exact: true }).waitFor()
  await page.goBack()
  await page.locator('.all-in-pantry').getByText('Larder').waitFor()
  ok((await page.getByLabel('Where is it?').inputValue()) === 'porr', 'going back keeps the search')

  await openThing(page, 'porridge rice')
  await openThing(olle.page, 'porridge rice')
  await stockCard(page, 'Larder').getByRole('button', { name: 'Move', exact: true }).click()
  await page.getByRole('dialog').getByLabel('To', { exact: true }).selectOption({ label: 'Chest freezer' })
  await page.getByRole('dialog').getByLabel('Amount, if you know it').fill('600 g')
  await page.getByRole('dialog').getByRole('button', { name: 'Move', exact: true }).click()
  for (const one of [page, olle.page]) {
    await has(one, 'Larder', '400 g')
    await has(one, 'Chest freezer', '600 g')
  }
  await olle.page.getByText('1 kg at home, in 2 places.').waitFor()
  ok(true, 'some of it is moved to another place, and shows for the other at once')

  await page.getByRole('button', { name: 'Name and more' }).click()
  await page.getByRole('dialog').getByLabel('Other names').fill('round rice, pudding rice')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await olle.page.getByText('Also called round rice, pudding rice.').waitFor()
  ok(true, 'a thing has more than one name')

  await cut(elin)
  const isOut = stockCard(page, 'Chest freezer').getByRole('button', { name: 'Out', pressed: true })
  await untilStill(page)
  await stockCard(page, 'Chest freezer').getByRole('button', { name: 'Used up', exact: true }).click()
  await isOut.waitFor()
  await openThing(page, 'almond flour')
  await inThingMenu(page, 'Remove almond flour from the pantry')
  await page.getByText('almond flour is no longer in the pantry').waitFor()
  await openThing(olle.page, 'almond flour')
  await olle.page.getByLabel('Write a comment').fill('This is for the cake.')
  await olle.page.getByRole('button', { name: 'Send', exact: true }).click()
  await olle.page.locator('.written').getByText('This is for the cake.').waitFor()
  await connect(elin)
  await page.getByRole('button', { name: 'Keep it' }).waitFor()
  await shoot(page, 'thing-kept')
  await openPantry(olle.page)
  const marked = olle.page.getByRole('region', { name: 'Needs a look' })
  await marked.getByText('Removed by Elin, changed by you').waitFor()
  await untilStill(olle.page)
  await marked.getByText('almond flour').click()
  await untilStill(olle.page)
  await olle.page.getByRole('button', { name: 'Keep it' }).click()
  await page.getByRole('button', { name: 'Keep it' }).waitFor({ state: 'detached' })
  ok(true, 'removed by one and commented on by another: it is kept, marked, and one of them chooses')

  await openThing(page, 'porridge rice')
  await isOut.waitFor()
  await openThing(page, 'almond flour')
  await inThingMenu(page, 'Remove almond flour from the pantry')
  await untilStill(page)
  await page.getByRole('button', { name: 'Bring it back' }).click()
  await page.getByRole('heading', { level: 1, name: 'almond flour', exact: true }).waitFor()
  ok(true, 'what was removed can be brought back')
}

const oneOfTwo = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  const { page } = elin
  await openPantry(page)
  await page.getByRole('button', { name: 'Add to pantry' }).click()
  await addToPantry(page, 'tinned tomatoes', '2 cans', 'Larder')
  await openThing(olle.page, 'tinned tomatoes')
  await openThing(page, 'crushed tomatoes')
  await inThingMenu(page, 'Merge with another')
  await pickToMerge(page, 'tinned tomatoes')
  await page.getByText('It becomes crushed tomatoes, 5 cans.').waitFor()
  await shoot(page, 'merge-things')
  await merge(page)
  await page.getByText('Also called tinned tomatoes.').waitFor()
  await has(page, 'Larder', '5 cans')
  await olle.page.getByRole('heading', { level: 1, name: 'crushed tomatoes', exact: true }).waitFor()
  ok(true, 'two things in the pantry are made one, also for someone who has the other one open')
}

const toAList = async (ok: Ok, { page }: Shopper) => {
  await openThing(page, 'milk')
  await page.getByRole('button', { name: 'Add to a list' }).click()
  await page.getByRole('dialog').getByLabel('Which list?').selectOption({ label: SUNDAY })
  await page.getByRole('dialog').getByLabel('Amount', { exact: true }).fill('1 l')
  await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('link', { name: `On ${SUNDAY}, 1 l` }).waitFor()
  ok(true, 'a thing is put on a list from the pantry')
}

const chooseLanguage = async (page: Page, language: string) => {
  await chooseInMenu(page, 'Name, sorting and language')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Language of what is on the list').selectOption({ label: language })
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialog.waitFor({ state: 'detached' })
}

const inTwoLanguages = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  const { page } = elin
  const dialog = page.getByRole('dialog')
  await openList(olle.page, SUNDAY)
  await openList(page, SUNDAY)
  await add(page, '1 kg porridge rice')
  await openItem(page, 'porridge rice')
  await page.getByLabel('Section', { exact: true }).selectOption({ label: 'Frozen' })
  await inSection(page, 'Frozen', 'porridge rice').waitFor({ state: 'attached' })
  await backToList(page)
  await chooseLanguage(page, 'Swedish')
  await inSection(page, 'Fryst', 'porridge rice').waitFor({ state: 'attached' })
  await inSection(olle.page, 'Fryst', 'porridge rice').waitFor({ state: 'attached' })
  ok(true, 'the usual sections of a list are in its language')
  await openThing(page, 'milk')
  await page.getByRole('button', { name: 'Name and more' }).click()
  await dialog.getByLabel('Name in Swedish').fill('Mjölk')
  await shoot(page, 'thing-names')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await page.getByText('Also called Mjölk.').waitFor()
  await thing(olle.page, 'Mjölk').getByText('1 l').waitFor()
  ok(true, 'a list shows the names in its language, to everyone')

  await cut(elin)
  await openList(page, SUNDAY)
  await openItem(page, 'porridge rice')
  await nameField(page).fill('Grötris')
  const remembering = page.getByRole('switch', { name: 'Remember it as the name in Swedish' })
  ok(!(await remembering.isChecked()), 'a new name on a list only changes the pantry when someone says so')
  await remembering.click()
  await shoot(page, 'item-name-in-language')
  await nameField(page).press('Enter')
  await page.getByRole('heading', { level: 2, name: 'Grötris', exact: true }).waitFor()
  await openThing(page, 'porridge rice')
  await page.getByText('Also called round rice, pudding rice, Grötris.').waitFor()
  await connect(elin)
  await thing(olle.page, 'Grötris').getByText('1 kg').waitFor()
  await openList(page, SUNDAY)
  await chooseLanguage(page, 'As someone wrote it')
  await thing(olle.page, 'milk').waitFor()
  await thing(page, 'milk').waitFor()
  await thing(page, 'Grötris').waitFor()
  await remove(page, 'Grötris')
  ok(true, 'a name written on a list is remembered as the name in its language')
}

const putInSpot = async (page: Page, name: string, place: string, spot: string) => {
  await stockCard(page, place)
    .getByRole('button', { name: `Where in ${place} ${name} is` })
    .click()
  await page.getByRole('dialog').getByLabel(`Somewhere else in ${place}`).fill(spot)
  await page.getByRole('dialog').getByRole('button', { name: 'Put there', exact: true }).click()
  await stockCard(page, place)
    .getByRole('button', { name: `Where in ${place} ${name} is: ${spot}` })
    .waitFor()
}

const inSpots = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  const { page } = elin
  await openThing(page, 'crushed tomatoes')
  await putInSpot(page, 'crushed tomatoes', 'Larder', 'B')
  await has(page, 'Larder', '5 cans')
  await openThing(page, 'porridge rice')
  await cut(elin)
  await putInSpot(page, 'porridge rice', 'Larder', 'A')
  await connect(elin)
  const before = olle.page.viewportSize()
  await olle.page.setViewportSize({ width: 1280, height: 800 })
  await openPantry(olle.page)
  const spotOf = (spot: string) =>
    placeCard(olle.page, 'Larder')
      .locator('.in-spot')
      .filter({ has: olle.page.getByRole('heading', { name: spot, exact: true }) })
  await spotOf('B').getByText('crushed tomatoes', { exact: true }).waitFor()
  await spotOf('A').getByText('porridge rice', { exact: true }).waitFor()
  ok(true, 'where in a place a thing is can be said without a connection, and the other sees it')

  await olle.page.setViewportSize({ width: 390, height: 844 })
  const folded = placeCard(olle.page, 'Larder').getByRole('button', { name: /^A/ })
  await untilStill(olle.page)
  const there = await folded.boundingBox()
  await folded.click()
  const link = olle.page.getByRole('link', { name: 'Count A', exact: true })
  await link.waitFor()
  const opened = await folded.boundingBox()
  ok(there !== null && there.y === opened?.y && there.height === opened.height, 'a spot opens where it is')
  await shoot(olle.page, 'pantry-spots')
  await untilStill(olle.page)
  await link.click()
  await olle.page.getByText('0 of 1').waitFor()
  await untilStill(olle.page)
  await olle.page.getByRole('button', { name: 'Next, B' }).click()
  await olle.page.getByLabel('Amount of crushed tomatoes').waitFor()
  ok(
    (await olle.page.getByLabel('Amount of porridge rice').count()) === 0,
    'one spot is counted at a time, and leads to the next',
  )
  await olle.page.setViewportSize({ width: 1280, height: 800 })
  await openPantry(olle.page)
  await olle.page.getByLabel('Where is it?').fill('larder b')
  await spotOf('B').waitFor()
  ok((await spotOf('A').count()) === 0, 'a search finds a spot in a place')
  if (before !== null) await olle.page.setViewportSize(before)
}

const withOneTap = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  const { page } = elin
  const viewport = page.viewportSize()
  await openPantry(page)
  await page.getByRole('button', { name: 'By thing', exact: true }).click()
  const list = page.getByLabel('Add to', { exact: true }).filter({ visible: true })
  await list.selectOption({ label: SUNDAY })
  const row = page.getByRole('row').filter({ hasText: 'porridge rice' })
  const places = async () =>
    JSON.stringify(
      await page.locator('.all-in-pantry tbody tr').evaluateAll((rows) =>
        rows.map((one) => {
          const { top, height } = one.getBoundingClientRect()

          return [top, height]
        }),
      ),
    )
  for (const width of [1280, 1090, 800, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await untilStill(page)
    const before = await places()
    await row.getByRole('button', { name: `Add porridge rice to ${SUNDAY}` }).click()
    await row.getByRole('button', { name: /^Undo/ }).waitFor()
    ok(before === (await places()), `no row moves when a thing is put on a list at ${width} px`)
    if (width === 1280) {
      await shoot(page, 'pantry-added')
      await openList(olle.page, SUNDAY)
      await thing(olle.page, 'porridge rice').waitFor()
    }
    await row.getByRole('button', { name: /^Undo/ }).click()
    await row.getByRole('button', { name: `Add porridge rice to ${SUNDAY}` }).waitFor()
  }
  await thing(olle.page, 'porridge rice').waitFor({ state: 'detached' })
  if (viewport !== null) await page.setViewportSize(viewport)
  await openPantry(page)
  ok(
    (await list.locator('option:checked').textContent()) === SUNDAY,
    'a thing is put on a list with one tap and taken off again, and the list is remembered',
  )
  await page.getByRole('button', { name: 'By place', exact: true }).click()
}

const alwaysAtHome = async (ok: Ok, elin: Shopper, olle: Shopper) => {
  await elin.page.goto('/household')
  const card = elin.page.locator('.card', {
    has: elin.page.getByRole('heading', { name: 'Always at home' }),
  })
  await card.getByRole('button', { name: 'Add', exact: true }).click()
  await elin.page.getByRole('dialog').getByLabel('What is always at home?').fill('salt')
  await elin.page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click()
  await card.getByRole('link', { name: 'salt', exact: true }).waitFor()
  await olle.page.goto('/household')
  const same = olle.page.locator('.card', {
    has: olle.page.getByRole('heading', { name: 'Always at home' }),
  })
  await same.getByRole('link', { name: 'salt', exact: true }).waitFor()
  ok(
    (await same.getByRole('button').count()) === 0,
    'a member sees what is always at home but cannot change it',
  )
  await olle.page.getByText('3 things').first().waitFor()
}

export const lookAfterPantry = async (ok: Ok, shoot: Shoot, elin: Page, olle: Page) => {
  const people = [
    { page: elin, name: 'Elin' },
    { page: olle, name: 'Olle' },
  ] as const
  await startFromEmpty(ok, shoot, ...people)
  await putAwayOffline(ok, shoot, ...people)
  await sameForBoth(ok, ...people)
  await lastTimesPlace(ok, people[0])
  await countAPlace(ok, shoot, ...people)
  await oneThing(ok, shoot, ...people)
  await oneOfTwo(ok, shoot, ...people)
  await toAList(ok, people[0])
  await outAndSome(ok, people[0])
  await topOfPantry(ok, people[0])
  await inTwoLanguages(ok, shoot, ...people)
  await alwaysAtHome(ok, ...people)
  await sameForBoth(ok, ...people)
  await inSpots(ok, shoot, ...people)
  await withOneTap(ok, shoot, ...people)
  await pantryStays(ok, ...people, SUNDAY)
  await wordsHoldInTable(ok, elin)
  await openList(elin, SUNDAY)
  await tick(elin, 'milk')
  await tick(elin, 'lemons')
  await elin.locator('.cut-off').waitFor({ state: 'detached' })
}
