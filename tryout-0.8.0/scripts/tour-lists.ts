import type { Page } from 'playwright-core'

import { answerOf, textIn } from './asking.ts'
import { inGroup, openItem, thing, untilStill } from './shopping.ts'
import { button, closeDialog, go, inDialog, itemId, lists, look, open, press, say, shot, startServer, step } from './tour-tools.ts'

const isPhone = look === 'phone'

const menu = async (page: Page, what: string) => {
  await untilStill(page)
  await press(page, say('list_menu'))
  await page.getByRole('dialog').getByRole('button').filter({ hasText: what }).click()
  await page.waitForTimeout(300)
}

const tick = async (page: Page, name: string) => {
  await untilStill(page)
  await page.getByRole('checkbox', { name: `Tick off ${name}`, exact: true }).click()
}

const field = (page: Page) => page.getByLabel('Add to the list', { exact: true })

const add = async (page: Page, ...texts: string[]) => {
  for (const text of texts) {
    await field(page).fill(text)
    await field(page).press('Enter')
    await page.waitForTimeout(250)
  }
}

const back = async (page: Page) => {
  const to = page.getByRole('button', { name: 'To the list', exact: true }).filter({ visible: true })
  if ((await to.count()) > 0) await to.first().click()
}

export const tourLists = async () => {
  const server = await startServer({ seeded: true, byggvir: true })
  const { page, context } = await open(server, 'elin')
  const olle = (await open(server, 'olle')).page
  const nils = (await open(server, 'nils')).page
  await page.goto('/')
  await olle.goto('/')
  const ids = await lists(page)
  const weekly = ids['Weekly shop'] ?? ''
  const at_weekly = `/lists/${weekly}`

  await step('home', async () => {
    await go(page, '/')
    await shot(page, 'lists-home', 'whole')
    await page.locator('.switcher .chosen').click()
    await shot(page, 'lists-home-switcher')
    await press(page, say('start_household'))
    await shot(page, 'household-start-dialog', 'whole')
    await closeDialog(page)
    await go(page, '/')
    await press(page, say('new_list'))
    await shot(page, 'lists-new-list', 'whole')
    await closeDialog(page)
    await go(page, '/lists/deleted')
    await shot(page, 'lists-deleted-none')
  }, page)

  await step('list', async () => {
    await go(page, at_weekly)
    await shot(page, 'list', 'whole')
    if (isPhone) {
      await field(page).click()
      await shot(page, 'list-add-start', 'whole')
    } else {
      await field(page).click()
      await shot(page, 'list-add-start')
    }
    await field(page).fill('3 dl mi')
    await page.getByRole('list', { name: say('suggestions') }).waitFor()
    await shot(page, 'list-add-typing')
    await field(page).fill('2 Pears')
    await shot(page, 'list-add-new-thing')
    await field(page).press('Enter')
    await add(page, 'Yoghurt', '2 l milk')
    await shot(page, 'list-add-just-added', 'whole')
    await go(page, at_weekly)
  }, page)

  await step('item', async () => {
    await go(page, `${at_weekly}/${await itemId(page, weekly, 'Milk')}`)
    await shot(page, 'list-item-parts', 'whole')
    await go(page, `${at_weekly}/${await itemId(page, weekly, 'Dill')}`)
    await page.getByLabel('Write a comment').fill('The big bunch if they have it.')
    await press(page, 'Send')
    await page.locator('.written').getByText('The big bunch').waitFor()
    await shot(page, 'list-item-comments', 'whole')
    await page.getByLabel('Section', { exact: true }).selectOption({ label: 'New section…' })
    await page.keyboard.type('Local farm')
    await shot(page, 'list-item-new-section')
    await page.keyboard.press('Escape')
  }, page)

  await step('merge', async () => {
    await go(page, at_weekly)
    await openItem(page, 'Whipping cream')
    await untilStill(page)
    await press(page, 'Merge with another')
    await shot(page, 'list-item-merge-which', 'whole')
    await untilStill(page)
    await page.getByRole('dialog').getByRole('button').filter({ hasText: 'Yoghurt' }).click()
    await page.getByText('Which name stays?').waitFor()
    await shot(page, 'list-item-merge-name', 'whole')
    await closeDialog(page)
  }, page)

  await step('menu', async () => {
    await go(page, at_weekly)
    await press(page, say('list_menu'))
    await shot(page, 'list-menu', 'whole')
    await closeDialog(page)
    await menu(page, say('name_and_sorting'))
    await shot(page, 'list-settings', 'whole')
    await closeDialog(page)
    await menu(page, say('who_sees_it'))
    await shot(page, 'list-share', 'whole')
    await inDialog(page, 'Change').click()
    await shot(page, 'list-share-change-who', 'whole')
    await inDialog(page, 'Cancel').click()
    await inDialog(page, 'Make a link').click()
    await page.waitForTimeout(400)
    await shot(page, 'list-share-link-made', 'whole')
    await closeDialog(page)
  }, page)

  await step('guest', async () => {
    await go(nils, '/')
    await shot(nils, 'lists-home-guest', 'whole')
    await go(nils, at_weekly)
    await press(nils, say('list_menu'))
    await shot(nils, 'list-menu-guest', 'whole')
    await closeDialog(nils)
    await menu(nils, say('leave_list'))
    await shot(nils, 'list-leave')
    await closeDialog(nils)
    await go(nils, '/')
  }, nils)

  await step('together', async () => {
    await go(page, at_weekly)
    await go(olle, at_weekly)
    await page.getByText('Olle Ek is here too').waitFor()
    await shot(page, 'list-someone-here')
    await tick(olle, 'Apples')
    await page.getByText('Olle Ek is ticking things off right now').waitFor()
    await shot(page, 'list-ticked-by-other')
    await tick(page, 'Dish soap')
    await page.waitForTimeout(700)
    await shot(page, 'list-ticked-in-place')
    await inGroup(page, 'In the cart', 'Dish soap').waitFor()
    await shot(page, 'list-in-the-cart', 'whole')
  }, page)

  await step('clear', async () => {
    await untilStill(page)
    await button(page, 'Clear').click()
    await shot(page, 'list-clear')
    await closeDialog(page)
  }, page)

  await step('offline', async () => {
    await go(page, at_weekly)
    await go(olle, at_weekly)
    await context.setOffline(true)
    await page.locator('.cut-off').waitFor()
    await tick(page, 'Toilet paper')
    await openItem(page, 'Vanilla powder')
    await button(page, 'Remove Vanilla powder from the list').click()
    await page.waitForTimeout(500)
    await back(page)
    await page.goto(at_weekly)
    await page.locator('.cut-off').waitFor()
    await shot(page, 'list-offline', 'whole')
    await page.waitForTimeout(10_500)
    await shot(page, 'list-offline-later')
    await openItem(olle, 'Vanilla powder')
    await olle.getByLabel('Write a comment').fill('Real vanilla, for the scones.')
    await press(olle, 'Send')
    await olle.locator('.written').getByText('Real vanilla').waitFor()
    await context.setOffline(false)
    await page.getByText('You are back online.').waitFor()
    await inGroup(page, 'Needs a look', 'Vanilla powder').waitFor()
    await shot(page, 'list-back-online', 'whole')
    await go(page, at_weekly)
    await shot(page, 'list-needs-a-look', 'whole')
    await openItem(page, 'Vanilla powder')
    await shot(page, 'list-item-kept', 'whole')
    await go(page, '/')
    await shot(page, 'lists-home-notice', 'whole')
  }, page)

  await step('private and empty lists', async () => {
    await go(page, `/lists/${ids['Presents']}`)
    await menu(page, say('who_sees_it'))
    await shot(page, 'list-share-only-me', 'whole')
    await closeDialog(page)
    await go(page, '/')
    await press(page, say('new_list'))
    await page.getByRole('dialog').getByLabel('Name of the list').fill('Picnic')
    await inDialog(page, 'Make the list').click()
    await page.getByRole('heading', { level: 1, name: 'Picnic' }).waitFor()
    await page.waitForTimeout(500)
    await shot(page, 'list-empty')
    await menu(page, say('delete_list'))
    await shot(page, 'list-delete')
    await inDialog(page, 'Delete the list').click()
    await page.getByRole('heading', { level: 1, name: 'Ekbacken' }).waitFor()
    await go(page, '/lists/deleted')
    await shot(page, 'lists-deleted')
    await go(page, '/lists/00000000-0000-4000-8000-000000000000')
    await shot(page, 'list-gone')
  }, page)

  await step('needs of an app', async () => {
    await go(page, '/')
    const made = await answerOf(page, 'POST', '/api/lists', { name: 'Midsummer burn', household_id: await householdId(page) })
    const list_id = textIn(made, 'list', 'id')
    const { key } = (await answerOf(page, 'POST', '/api/me/keys', {
      name: 'Sage Burner',
      rights: ['lists:write', 'pantry:write', 'people:act'],
      list_ids: [list_id],
      household_ids: [await householdId(page)],
    })) as { key: string }
    const need = (key_: string, name: string, amount: number | undefined, unit: string | undefined, label: string) => ({
      key: key_,
      name,
      ...(amount === undefined ? {} : { amount, unit }),
      label,
    })
    const answer = await fetch(`${server.base}/api/lists/${list_id}/needs`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        needs: [
          need('rice/thu', 'Pudding rice', 3, 'kg', 'Rice porridge on Thursday'),
          need('rice/fri', 'Pudding rice', 2, 'kg', 'Dessert on Friday'),
          need('tomatoes', 'Crushed tomatoes', 20, 'burk', 'Stew on Friday'),
          need('flour', 'Wheat flour', 3, 'kg', 'Bread every day'),
          need('mustard', 'Mustard', 1, 'kg', 'Hot dogs on Saturday'),
          need('oil', 'Rapeseed oil', 3, 'l', 'All the cooking'),
          need('coffee', 'Coffee', undefined, undefined, '14 want it'),
        ],
      }),
    })
    if (!answer.ok) throw new Error(await answer.text())
    await go(page, `/lists/${list_id}`)
    await shot(page, 'list-fed-by-app', 'whole')
    await openItem(page, 'Pudding rice')
    await shot(page, 'list-fed-by-app-item', 'whole')
  }, page)
  server.stop()
}

export const householdId = async (page: Page, name = 'Ekbacken'): Promise<string> => {
  const answer: any = await answerOf(page, 'GET', '/api/households')
  return answer.households.find((one: any) => one.name === name)?.id ?? ''
}

export const tourShopping = async () => {
  const server = await startServer({ seeded: true, byggvir: false })
  const { page } = await open(server, 'elin')
  const olle = (await open(server, 'olle')).page
  await page.goto('/')
  await olle.goto('/')
  const ids = await lists(page)
  const weekly = ids['Weekly shop'] ?? ''
  const at_weekly = `/lists/${weekly}`

  await step('trip', async () => {
    await go(page, at_weekly)
    await go(olle, at_weekly)
    await untilStill(page)
    await shot(page, 'trip-1-before', 'whole')
    await press(page, 'Shop')
    await page.locator('.list-head.is-green').waitFor()
    await shot(page, 'trip-2-start', 'whole')
    await olle.getByText('Elin Ek is shopping now').waitFor()
    await shot(olle, 'trip-seen-by-other', 'whole')
    await go(olle, '/')
    await shot(olle, 'lists-home-someone-shops', 'whole')
    await go(olle, at_weekly)
    await untilStill(page)
    await page.locator('.shopping-hint').getByRole('button').click()
    await tick(page, 'Apples')
    await page.waitForTimeout(700)
    await shot(page, 'trip-3-just-ticked')
    await untilStill(page)
    await page.getByRole('button', { name: 'Get Dill next time', exact: true }).click()
    await page.waitForTimeout(700)
    await shot(page, 'trip-4-next-time-just-pressed')
    await page.waitForTimeout(4200)
    await untilStill(page)
    for (const name of ['Yellow onions', 'Milk', 'Whipping cream', 'Almond flour']) await tick(page, name)
    await inGroup(page, 'In the cart', 'Almond flour').waitFor()
    await shot(page, 'trip-5-half-way', 'whole')
    await untilStill(page)
    const box = await thing(page, 'Vanilla powder').boundingBox()
    await page.mouse.move((box?.x ?? 0) + 120, (box?.y ?? 0) + 20)
    if (isPhone) {
      await page.mouse.down()
      await page.getByRole('heading', { level: 2, name: 'Vanilla powder', exact: true }).waitFor()
      await page.mouse.up()
    } else {
      await thing(page, 'Vanilla powder').locator('.open-it').click()
      await page.getByRole('heading', { level: 2, name: 'Vanilla powder', exact: true }).waitFor()
    }
    await shot(page, 'trip-item', 'whole')
    await back(page)
  }, page)
  await step('trip ends', async () => {
    await go(page, at_weekly)
    for (const name of ['Vanilla powder', 'Dish soap']) await tick(page, name)
    await inGroup(page, 'In the cart', 'Dish soap').waitFor()
    await untilStill(page)
    await press(page, 'Done')
    await page.locator('.cart-card').waitFor()
    await shot(page, 'trip-6-done', 'whole')
  }, page)
  await step('trip put away', async () => {
    await untilStill(page)
    await page.locator('.cart-card').getByRole('link', { name: 'Put in the pantry' }).or(page.locator('.cart-card').getByRole('button', { name: 'Put in the pantry' })).first().click()
    await page.getByRole('heading', { level: 1, name: 'Put in the pantry' }).waitFor()
    await shot(page, 'trip-7-put-away', 'whole')
    const where = page.getByLabel('Where Milk goes')
    await page.getByLabel('Where Almond flour goes').selectOption({ label: 'Cellar shelf' }).catch(() => where.selectOption({ index: 1 }))
    await page.waitForTimeout(300)
    await shot(page, 'trip-7-put-away-with-spot', 'whole')
    const spot = page.getByRole('button', { name: /Where in Cellar shelf/ }).first()
    await untilStill(page)
    await spot.click()
    await shot(page, 'pantry-choose-spot', 'whole')
    await closeDialog(page)
    await page.getByLabel('Amount of Milk').fill('a lot')
    await untilStill(page)
    await press(page, /^Put \d+ in the pantry$/)
    await page.locator('.wrong').first().waitFor()
    await shot(page, 'trip-7-put-away-wrong-amount', 'whole')
    await page.getByLabel('Amount of Milk').fill('2 l')
    await untilStill(page)
    await press(page, /^Put \d+ in the pantry$/)
    await page.getByRole('heading', { level: 1, name: 'Weekly shop' }).waitFor()
    await untilStill(page)
    await shot(page, 'trip-8-after', 'whole')
  }, page)
  await step('trip nothing left', async () => {
    await press(page, 'Shop')
    await page.locator('.list-head.is-green').waitFor()
    await page.waitForTimeout(500)
    for (;;) {
      const next = page.locator('.thing:not(.ticked) [role=checkbox]')
      if ((await next.count()) === 0) break
      await untilStill(page)
      await next.first().click()
      await page.waitForTimeout(300)
    }
    await page.getByText('Nothing left to get').waitFor()
    await shot(page, 'trip-nothing-left', 'whole')
    await untilStill(page)
    await press(page, 'Done')
    await page.waitForTimeout(500)
    await untilStill(page)
    await page.locator('.cart-card').getByRole('button', { name: 'Clear', exact: true }).click()
    await inDialog(page, 'Clear').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.waitForTimeout(600)
    await shot(page, 'list-all-done')
  }, page)
  server.stop()
}

export { back, field, menu, thing, tick }
