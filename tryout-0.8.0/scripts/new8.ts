import { sayIn } from '@grotti/shared'
import type { Page } from 'playwright-core'

import { answerOf, textIn } from './asking.ts'
import { untilStill } from './shopping.ts'
import { browser, failures, go, lists, open, shot, startServer, step, stopAll } from './tour-tools.ts'

const lang = process.env['LANGUAGE_'] === 'sv' ? 'sv' : 'en'
const say = sayIn(lang)
const n = (en: string, sv: string) => (lang === 'sv' ? sv : en)
const look = process.argv[2] ?? 'phone'
const isPhone = look !== 'wide'
const tag = lang === 'sv' ? 'sv-' : 'n-'
const b = (page: Page, name: string | RegExp) => page.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) }).filter({ visible: true }).first()
const close = async (page: Page) => { await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({ state: 'detached' }) }

const server = await startServer({ seeded: true, byggvir: true })
const { page, context } = await open(server, 'elin')
const olle = (await open(server, 'olle')).page
await page.goto('/'); await olle.goto('/')
await answerOf(page, 'PATCH', '/api/me', { lang }); await answerOf(olle, 'PATCH', '/api/me', { lang })
const ids = await lists(page)
const weekly = ids[n('Weekly shop', 'Veckohandling')] ?? ''
const at = `/lists/${weekly}`
const households: any = await answerOf(page, 'GET', '/api/households')
const ek = households.households.find((h: any) => h.name === 'Ekbacken')
const thingId = async (name: string) => ((await answerOf(page, 'GET', `/api/households/${ek.id}/pantry`)) as any).things.find((t: any) => t.name === name)?.id
const itemOf = async (name: string) => ((await answerOf(page, 'GET', `/api/lists/${weekly}`)) as any).items.find((t: any) => t.name === name)?.id
const add = (who: Page, name: string, more: object = {}) => answerOf(who, 'POST', `/api/lists/${weekly}/items`, { items: [{ name, ...more }] })

await step('home', async () => { await go(page, '/'); await shot(page, `${tag}home`, 'whole') }, page)
await step('account', async () => {
  await go(page, '/account'); await shot(page, `${tag}account`, 'whole')
  await untilStill(page); await b(page, say('sign_out')).scrollIntoViewIfNeeded()
}, page)
await step('red dialogs', async () => {
  await go(page, '/household'); await untilStill(page)
  await b(page, say('leave_household')).click(); await shot(page, `${tag}red-leave`); await close(page)
  await go(page, at); await untilStill(page)
  await b(page, say('list_menu')).click()
  await page.getByRole('dialog').getByRole('button').filter({ hasText: say('delete_list') }).click(); await page.waitForTimeout(300)
  await shot(page, `${tag}red-delete`); await close(page)
}, page)
await step('list', async () => {
  await go(page, at); await shot(page, `${tag}list`, 'whole')
  await go(page, `${at}/${await itemOf(n('Milk', 'Mjölk'))}`); await shot(page, `${tag}item`, 'whole')
}, page)
await step('shopping', async () => {
  await go(page, at); await go(olle, at); await untilStill(page)
  await b(page, say('shop')).click(); await page.locator('.list-head.is-green').waitFor()
  await shot(page, `${tag}shop`, 'whole')
  await add(olle, n('Oat milk', 'Havredryck'), { amount: 2, unit: 'l' })
  await page.locator('.sent-now').waitFor(); await shot(page, `${tag}added-one`)
  await add(olle, n('A very long name of something that somebody wants', 'Laktosfri vispgrädde med lång hållbarhet och kaffefilter'))
  await page.waitForTimeout(1500); await shot(page, `${tag}added-two`)
  await untilStill(page)
  await b(page, say('show_added')).click(); await page.waitForTimeout(400); await shot(page, `${tag}added-shown`)
  await page.waitForTimeout(2500)
  await page.evaluate(() => scrollTo(0, 330)); await page.waitForTimeout(300); await shot(page, `${tag}sticky`)
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(4500); await untilStill(page)
  await page.locator('.next-time').first().click(); await page.waitForTimeout(900)
  await page.locator('.thing:not(.ticked) [role=checkbox]').nth(2).click()
  await shot(page, `${tag}leaving`)
}, page)
await step('done', async () => {
  await page.waitForTimeout(5000); await untilStill(page)
  await b(page, say('done')).click(); await page.locator('.cart-card').waitFor(); await shot(page, `${tag}done`, 'whole')
  await untilStill(page); await page.locator('.cart-card').getByText(say('put_away')).click()
  await page.getByRole('heading', { level: 1, name: say('put_away') }).waitFor()
  const selects = page.locator('.to-put select')
  await selects.first().selectOption({ label: n('Cellar shelf', 'Källarhyllan') }); await page.waitForTimeout(400)
  await shot(page, `${tag}put-away`, 'whole')
}, page)
await step('pantry', async () => {
  await go(page, '/pantry'); await shot(page, `${tag}pantry`)
  await b(page, say('by_thing')).click(); await page.waitForTimeout(400); await shot(page, `${tag}pantry-things`)
  await go(page, `/pantry/things/${await thingId(n('Pudding rice', 'Grötris'))}`); await shot(page, `${tag}thing`, 'whole')
  await untilStill(page); await page.locator('main .segmented button').nth(2).click(); await page.waitForTimeout(500); await shot(page, `${tag}thing-out`)
  await untilStill(page); await b(page, say('more_about_thing', { name: n('Pudding rice', 'Grötris') })).click(); await shot(page, `${tag}thing-menu`); await close(page)
  await go(page, '/pantry/count'); await page.locator('main a[href*="/pantry/count/"]').nth(1).click(); await page.waitForTimeout(500); await shot(page, `${tag}count`, 'whole')
}, page)
await step('recipe', async () => {
  await go(page, '/account'); await untilStill(page)
  await page.getByPlaceholder('https://').first().fill(server.recipes); await untilStill(page)
  await page.getByPlaceholder('https://').first().press('Enter'); await page.locator('.source').waitFor()
  await go(page, '/recipes'); await page.locator('main a[href*="/recipes/"]').last().click(); await page.locator('.ingredients .status').first().waitFor()
  await page.waitForTimeout(800); await shot(page, `${tag}recipe`, 'whole')
  await untilStill(page); await page.locator('.add-to .button.main').click(); await page.locator('.add-to .added').waitFor(); await shot(page, `${tag}recipe-added`)
}, page)
void textIn; void context; void isPhone
await browser.close(); stopAll()
console.info(`${failures.length} failed`)
process.exit(0)
