import type { Page } from 'playwright-core'

import { answerOf } from './asking.ts'
import { inThingMenu, untilStill } from './shopping.ts'
import { householdId } from './tour-lists.ts'
import { button, closeDialog, go, inDialog, lists, look, open, press, say, shot, startServer, step } from './tour-tools.ts'

const isPhone = look === 'phone'

const pantryOf = async (page: Page): Promise<any> =>
  answerOf(page, 'GET', `/api/households/${await householdId(page)}/pantry`)

const thingId = async (page: Page, name: string): Promise<string> =>
  (await pantryOf(page)).things.find((one: any) => one.name === name)?.id ?? ''

const placeId = async (page: Page, name: string): Promise<string> => {
  const answer: any = await answerOf(page, 'GET', `/api/households/${await householdId(page)}`)
  return answer.places.find((one: any) => one.name === name)?.id ?? ''
}

export const tourPantry = async () => {
  const server = await startServer({ seeded: true, byggvir: true })
  const { page, context } = await open(server, 'elin')
  const olle = (await open(server, 'olle')).page
  await page.goto('/')
  await olle.goto('/')

  await step('pantry by place', async () => {
    await go(page, '/pantry')
    await shot(page, 'pantry-by-place', 'whole')
    if (isPhone) {
      const folded = page.locator('.in-spot.folded button').first()
      await folded.scrollIntoViewIfNeeded()
      await untilStill(page)
      await folded.click()
      await shot(page, 'pantry-spot-open')
    }
    await go(page, '/pantry')
    await press(page, 'Cellar')
    await shot(page, 'pantry-one-room', 'whole')
    await press(page, 'All')
    await page.getByLabel('Where is it?').fill('rice')
    await page.waitForTimeout(300)
    await shot(page, 'pantry-search', 'whole')
    await page.getByLabel('Where is it?').fill('Saffron')
    await page.waitForTimeout(300)
    await shot(page, 'pantry-search-none')
    await page.getByLabel('Where is it?').fill('')
    await press(page, 'Add to pantry')
    await shot(page, 'pantry-add', 'whole')
    await page.getByRole('dialog').getByLabel('What is it?').fill('Honey')
    await page.getByRole('dialog').getByLabel('Place', { exact: true }).selectOption({ label: 'Cellar shelf' })
    await page.waitForTimeout(300)
    await shot(page, 'pantry-add-with-spot', 'whole')
    await closeDialog(page)
  }, page)

  await step('pantry by thing', async () => {
    await go(page, '/pantry')
    await press(page, 'By thing')
    await shot(page, 'pantry-by-thing', 'whole')
    await untilStill(page)
    await page.getByRole('button', { name: /^Add Butter to / }).first().click()
    await page.waitForTimeout(400)
    await shot(page, 'pantry-by-thing-added')
    await press(page, 'By place')
  }, page)

  await step('thing', async () => {
    await go(page, `/pantry/things/${await thingId(page, 'Pudding rice')}`)
    await shot(page, 'thing', 'whole')
    await untilStill(page)
    await page.getByRole('button', { name: /^Where in Cellar shelf Pudding rice is/ }).click()
    await shot(page, 'thing-spot', 'whole')
    await closeDialog(page)
    await button(page, 'Move').click()
    await shot(page, 'thing-move', 'whole')
    await closeDialog(page)
    await press(page, 'Add to a list')
    await shot(page, 'thing-to-list', 'whole')
    await closeDialog(page)
    await press(page, 'Name and more')
    await shot(page, 'thing-name-and-more', 'whole')
    await closeDialog(page)
    await untilStill(page)
    await page.getByRole('button', { name: /^More about / }).click()
    await shot(page, 'thing-menu', 'whole')
    await closeDialog(page)
    await inThingMenu(page, 'Merge with another')
    await shot(page, 'thing-merge', 'whole')
    await closeDialog(page)
    await press(page, 'Put some in another place')
    await shot(page, 'thing-put-elsewhere', 'whole')
    await closeDialog(page)
  }, page)

  await step('used up and removed', async () => {
    await go(page, `/pantry/things/${await thingId(page, 'Mustard')}`)
    await press(page, 'Used up')
    await page.waitForTimeout(500)
    await shot(page, 'thing-used-up', 'whole')
    await go(page, `/pantry/things/${await thingId(page, 'Cloves')}`)
    await untilStill(page)
    await inThingMenu(page, 'Remove Cloves from the pantry')
    await page.getByText('Cloves is no longer in the pantry').waitFor()
    await shot(page, 'thing-removed')
  }, page)

  await step('thing kept', async () => {
    const id = await thingId(page, 'Lingonberries')
    await go(page, `/pantry/things/${id}`)
    await go(olle, `/pantry/things/${id}`)
    await context.setOffline(true)
    await page.locator('.cut-off').waitFor()
    await untilStill(page)
    await inThingMenu(page, 'Remove Lingonberries from the pantry')
    await page.getByText('Lingonberries is no longer in the pantry').waitFor()
    await olle.getByLabel('Write a comment').fill('Two of the bags are from this year.')
    await press(olle, 'Send')
    await olle.locator('.written').getByText('Two of the bags').waitFor()
    await context.setOffline(false)
    await page.getByText('You are back online.').waitFor()
    await go(page, `/pantry/things/${id}`)
    await button(page, 'Keep it').waitFor()
    await shot(page, 'thing-kept', 'whole')
    await go(page, '/pantry')
    await shot(page, 'pantry-needs-a-look')
    await untilStill(page)
    await press(page, 'Got it')
    await page.waitForTimeout(500)
  }, page)

  await step('count', async () => {
    await go(page, '/pantry/count')
    await shot(page, 'pantry-count-which', 'whole')
    await page.getByRole('link', { name: /^Larder/ }).click()
    await page.getByRole('heading', { level: 1, name: 'Larder' }).waitFor()
    await shot(page, 'pantry-count', 'whole')
    await untilStill(page)
    await page.getByLabel('More things').fill('2 packets pasta')
    await page.getByLabel('More things').press('Enter')
    await page.waitForTimeout(500)
    await shot(page, 'pantry-count-added', 'whole')
    await go(page, `/pantry/count/${await placeId(page, 'Cellar shelf')}`)
    await shot(page, 'pantry-count-spots', 'whole')
  }, page)

  await step('recipes', async () => {
    await go(page, '/recipes')
    await shot(page, 'recipes-not-connected')
    await answerOf(page, 'GET', '/api/me')
    await go(page, '/account')
    const card = page.locator('.card', { has: page.getByRole('heading', { name: 'Byggvir' }) })
    await card.scrollIntoViewIfNeeded()
    await shot(page, 'account-byggvir-connect')
    await page.getByLabel('Address of your Byggvir').fill(server.recipes)
    await press(page, 'Continue to Byggvir')
    await page.locator('.source').waitFor()
    await go(page, '/recipes')
    await page.getByRole('link', { name: /Slow cooker rice porridge/ }).waitFor()
    await shot(page, 'recipes', 'whole')
    await page.getByRole('link', { name: /Slow cooker rice porridge/ }).click()
    await page.locator('.ingredients .status').first().waitFor()
    await shot(page, 'recipe', 'whole')
    await page.getByRole('button', { name: /^We have / }).first().click()
    await shot(page, 'recipe-we-have-it', 'whole')
    await closeDialog(page)
    await page.getByRole('button', { name: 'More', exact: true }).click()
    await page.waitForTimeout(900)
    await shot(page, 'recipe-more', 'whole')
    await go(page, '/recipes')
    await page.getByRole('link', { name: /Gluten-free almond scones/ }).click()
    await page.locator('.ingredients .status').first().waitFor()
    await shot(page, 'recipe-short', 'whole')
    await untilStill(page)
    await button(page, /^Add \d+ things?$/).click()
    await page.getByText(/now on/).waitFor()
    await shot(page, 'recipe-added', 'whole')
  }, page)
  void lists
  void inDialog
  void say
  server.stop()
}
