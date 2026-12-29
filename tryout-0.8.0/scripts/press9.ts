import { sayIn } from '@grotti/shared'
import type { Page } from 'playwright-core'

import { answerOf } from './asking.ts'
import { untilStill } from './shopping.ts'
import { failures, go, inDialog, lists, open, startServer, step, stopAll } from './tour-tools.ts'

const say = sayIn('en')
const server = await startServer({ seeded: true, byggvir: false })
const { page } = await open(server, 'elin')
const olle = (await open(server, 'olle')).page
await page.goto('/'); await olle.goto('/')
await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })
const menu = async (p: Page, name: string) => { await p.getByRole('button', { name: say('list_menu') }).click(); await p.getByRole('dialog').getByRole('button').filter({ hasText: name }).first().click() }
const where = (p: Page) => new URL(p.url()).pathname
/** Presses with the mouse at once when it comes, and says where that led. */
const atOnce = async (what: string, when = what) => page.evaluate(([sel, first]) => new Promise<number>((done) => {
  const look = () => { const it = document.querySelector<HTMLElement>(sel!); if (!it || !document.querySelector(first!)) return requestAnimationFrame(look)
    const r = it.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; const at = performance.now()
    for (const type of ['pointerdown', 'pointerup', 'click']) document.elementFromPoint(x, y)?.dispatchEvent(new (type === 'click' ? MouseEvent : PointerEvent)(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 }))
    done(performance.now() - at) }
  look()
}), [what, when])

await step('put in the pantry', async () => {
  const ids = await lists(page)
  const households: any = await answerOf(page, 'GET', '/api/households')
  const ek = households.households.find((h: any) => h.name === 'Ekbacken')
  const made: any = await answerOf(page, 'POST', '/api/lists', { name: 'Kort', household_id: ek.id })
  const id = made.list?.id ?? made.id
  await answerOf(page, 'POST', `/api/lists/${id}/items`, { items: [{ name: 'Kaffe' }, { name: 'Salt' }] })
  await go(page, `/lists/${id}`); console.log('at', id)
  const items = ((await answerOf(page, 'GET', `/api/lists/${id}`)) as any).items
  await answerOf(olle, 'POST', `/api/lists/${id}/items/${items[0].id}/tick`, {}); await page.waitForTimeout(6000)
  const early = atOnce('.all-done a.button')
  await answerOf(olle, 'POST', `/api/lists/${id}/items/${items[1].id}/tick`, {})
  await early; await page.waitForTimeout(150)
  console.log('PRESS all done, at once:', where(page).endsWith('put-away') ? 'opened' : 'stayed')
  if (where(page).endsWith('put-away')) { await page.goBack(); }
  await page.waitForTimeout(800)
  await page.getByRole('link', { name: say('put_away'), exact: true }).last().click(); await page.waitForTimeout(500)
  console.log('PRESS all done, after 0.8 s:', where(page).endsWith('put-away') ? 'opened' : 'STAYED')
  await go(page, `/lists/${id}`); await page.waitForTimeout(700)
  await page.locator('.all-done a.button').click(); await page.waitForTimeout(500)
  console.log('PRESS all done, page just opened + 0.7 s:', where(page).endsWith('put-away') ? 'opened' : 'STAYED')
  await go(page, `/lists/${id}`); await page.waitForTimeout(900)
  await page.locator('.all-done a.button').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
  console.log('PRESS all done, with the keyboard:', where(page).endsWith('put-away') ? 'opened' : 'STAYED')
}, page)

await step('ica', async () => {
  const weekly = (await lists(page))['Veckohandling'] ?? ''
  await go(page, '/server/settings')
  await page.getByRole('switch', { name: 'Let users link lists to ICA' }).click()
  await page.getByRole('switch', { name: 'Let users link lists to ICA', checked: true }).waitFor()
  await go(page, `/lists/${weekly}`)
  await menu(page, 'ICA')
  await page.getByLabel('Personnummer').fill('199001019802'); await page.getByLabel('ICA password').fill('Långt lösenord 7')
  await inDialog(page, 'Sign in to ICA').click()
  await page.getByRole('radio', { name: /Handla/ }).check(); await inDialog(page, 'Link the lists').click()
  await page.getByRole('heading', { name: 'Goes with Handla in ICA' }).waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
  await page.waitForTimeout(4000)
  await fetch(`${(server as any).ica}/sign-out`)
  await page.getByText('ICA wants you to sign in again').first().waitFor({ timeout: 90_000 })
  await page.goto('/'); await page.waitForTimeout(1500)
  const box = (await page.locator(`a[href="/lists/${weekly}"]`).filter({ visible: true }).first().boundingBox())!
  const early = atOnce('.ica-again button')
  await page.mouse.click(box.x + 60, box.y + 20)
  await early; await page.waitForTimeout(150)
  console.log('PRESS ica, at once:', (await page.getByRole('dialog').count()) ? 'opened' : 'stayed')
  if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape')
  await page.waitForTimeout(800)
  await page.locator('.ica-again button').click(); await page.waitForTimeout(500)
  console.log('PRESS ica, after 0.8 s:', (await page.getByRole('dialog').count()) ? 'opened' : 'STAYED')
  await page.keyboard.press('Escape'); await page.waitForTimeout(900)
  await page.locator('.thing:not(.ticked) [role=checkbox]').first().click(); await page.waitForTimeout(500)
  await page.getByRole('button', { name: say('shop'), exact: true }).filter({ visible: true }).first().click(); await page.waitForTimeout(5500)
  const top = async () => (await page.locator('.ica-again').boundingBox())?.y
  const before = await top()
  const moved = atOnce('.ica-again button', '.cart-card')
  await page.getByRole('button', { name: say('done'), exact: true }).filter({ visible: true }).first().click()
  await moved; await page.waitForTimeout(150)
  console.log('PRESS ica, as the card pushes it from', before, 'to', await top(), (await page.getByRole('dialog').count()) ? 'OPENED' : 'stayed')
  if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape')
  await page.waitForTimeout(800)
  await page.locator('.ica-again button').click(); await page.waitForTimeout(500)
  console.log('PRESS ica, 0.8 s after it moved:', (await page.getByRole('dialog').count()) ? 'opened' : 'STAYED')
}, page)
console.log(`${failures.length ?? failures} failed`)
await stopAll()
process.exit()
