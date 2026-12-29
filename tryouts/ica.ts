import type { Locator, Page } from 'playwright-core'

import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Deps } from '../apps/backend/src/deps.ts'

import { buildApp } from '../apps/backend/src/app.ts'
import { readConfig } from '../apps/backend/src/config.ts'
import { createDb } from '../apps/backend/src/db/client.ts'
import { runMigrations } from '../apps/backend/src/db/migrate.ts'
import { SESSION_COOKIE } from '../apps/backend/src/gateway/request.ts'
import { createAttempts } from '../apps/backend/src/services/attempts.ts'
import { createIcaRounds } from '../apps/backend/src/services/ica-rounds.ts'
import { createLive } from '../apps/backend/src/services/live.ts'
import { createRenewals } from '../apps/backend/src/services/renewals.ts'
import { readKey } from '../apps/backend/src/services/secrets.ts'
import { saveSettings } from '../apps/backend/src/services/settings.ts'
import { seedEkbacken } from '../apps/backend/src/testing/ekbacken.ts'
import { makeIca } from '../apps/backend/src/testing/ica.ts'
import { answerOf } from './asking.ts'
import { add, untilStill } from './shopping.ts'
import { seenAtOnce } from './still.ts'
import { looks, ok, openBrowser, press, pressStill, walking, write } from './walk.ts'

const root = path.join(import.meta.dirname, '..')
const shots = process.env['SHOTS'] ?? path.join(root, 'shots')
const folder = mkdtempSync(path.join(tmpdir(), 'grotti-ica-'))

const startGrotti = async () => {
  const handle = createDb(path.join(folder, 'grotti.sqlite'))
  runMigrations(handle)
  const now = () => new Date()
  const { people, households, lists } = seedEkbacken({ db: handle.db, now })
  const ica = makeIca()
  const deps: Deps = {
    db: handle.db,
    config: readConfig({ ...process.env, DATA_DIR: folder }),
    android_app: null,
    now,
    key: readKey(folder),
    attempts: createAttempts(now),
    live: createLive(),
    renewals: createRenewals(),
    fetch,
    ask_outside: ica.ask_outside,
    send_mail: () => Promise.reject(new Error('No mail in this tryout')),
  }
  const app = buildApp(deps, { logger: false })
  const base = await app.listen({ port: 0, host: 'localhost' })
  saveSettings(handle.db, { address: base })
  const rounds = createIcaRounds(deps, () => undefined)
  const every = setInterval(() => void rounds.tick(), 500)
  const stop = async () => {
    clearInterval(every)
    app.server.closeAllConnections()
    await app.close()
    handle.close()
  }

  return { base, ica, people, households, lists, stop }
}

const until = async (what: string, isSo: () => boolean) => {
  const deadline = Date.now() + 15_000
  while (!isSo()) {
    if (Date.now() > deadline) {
      throw new Error(`Tryout failed: ${what}. ICA has ${JSON.stringify(there.rows)}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  ok(true, what)
}

const grotti = await startGrotti()
const { base, ica, people, households, lists } = grotti
const there = ica.add('Handla', [
  { productName: 'Krossade tomater', quantity: 2, unit: 'st' },
  { productName: 'Knäckebröd' },
])
const namesThere = () => there.rows.map((row) => String(row['productName']))

const askIca = async (page: Page, menu: string) => {
  await press(page, menu)
  await page.getByRole('dialog').getByRole('button', { name: /^ICA/ }).click()
}

const closeIca = (page: Page) =>
  page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()

const signIn = async (page: Page, password: string) => {
  await write(page, 'Personnummer', ica.person.number)
  await write(page, 'ICA password', password)
  await page.getByRole('dialog').getByRole('button', { name: 'Sign in to ICA' }).click()
}

const missesATapAtOnce = async (page: Page, field: Locator, what: string) => {
  const picked = page.getByRole('button', { name: 'Kardemumma' })
  await field.fill('kard')
  await seenAtOnce(picked)
  const { x = 0, y = 0 } = (await picked.boundingBox()) ?? {}
  await page.mouse.click(x + 10, y + 10)
  await page.waitForTimeout(200)
  const missed = await field.inputValue()
  await untilStill(page)
  await picked.click()
  ok(
    missed === 'kard' && (await field.inputValue()) === 'Kardemumma',
    `a tap just as names from ICA come picks none, and a later one does, ${what} (${missed})`,
  )
}

const browser = await openBrowser()
try {
  mkdirSync(shots, { recursive: true })
  const { shoot, open } = walking(browser, { base, shots })
  const [first, , , onPhone] = looks
  const at_list = `/lists/${lists.veckohandling}`
  const signedIn = async (look: (typeof looks)[number], token: string) => {
    const opened = await open(look)
    await opened.context.addCookies([{ name: SESSION_COOKIE, value: token, url: base }])

    return opened
  }
  const inEveryLook = async (what: string, address: string, act: (page: Page) => Promise<unknown>) => {
    for (const look of looks) {
      const lang = look.locale === 'sv-SE' ? 'sv' : 'en'
      const own = await signedIn(look, people.elin.token)
      await answerOf(own.page, 'PATCH', '/api/me', { lang })
      await own.page.goto(address)
      await act(own.page)
      await shoot(own.page, what, look, { whole: true })
      ok(own.problems.length === 0, `${look.look}: ${what} ${own.problems.join(' | ')}`)
      await own.context.close()
    }
  }
  const menu = /^(More about the list|Mer om listan)$/
  const openMenu = async (page: Page) => {
    await page.getByRole('button', { name: menu }).click()
    const line = page.getByRole('dialog').getByRole('button', { name: /^ICA/ })
    await line.waitFor()

    return line
  }

  const { page, problems } = await signedIn(first, people.elin.token)
  await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })
  await page.goto(at_list)
  await press(page, 'More about the list')
  ok((await page.getByRole('button', { name: /^ICA/ }).count()) === 0, 'ICA is hidden until it is turned on')
  await page.goto('/server/settings')
  await page.getByRole('switch', { name: 'Let users link lists to ICA' }).click()
  await page.getByRole('switch', { name: 'Let users link lists to ICA', checked: true }).waitFor()

  await inEveryLook('ica-sign-in', at_list, async (own) => {
    await (await openMenu(own)).click()
    await own.getByLabel('Personnummer').waitFor()
  })
  await page.goto(at_list)
  await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })
  await page.reload()
  await askIca(page, 'More about the list')
  await signIn(page, 'fel')
  await page.getByText('ICA did not take that personnummer and password.').waitFor()
  problems.length = 0
  await signIn(page, ica.person.password)
  await page.getByRole('radio', { name: /Handla/ }).waitFor()
  ok(true, 'someone signs in to ICA, after a wrong password')

  await inEveryLook('ica-pick', at_list, async (own) => {
    await (await openMenu(own)).click()
    await own.getByRole('radio', { name: /Handla/ }).check()
  })
  await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })
  await page.getByRole('radio', { name: /Handla/ }).check()
  await press(page, 'Link the lists')
  await page.getByRole('heading', { name: 'Goes with Handla in ICA' }).waitFor()
  await closeIca(page)
  await page.getByRole('button', { name: 'In step with ICA' }).waitFor()
  await page.getByText('Knäckebröd').waitFor()
  await until('what was on the list in Grotti is on the one in ICA', () =>
    namesThere().some((name) => name.toLowerCase().includes('mjölk')),
  )

  await add(page, '3 dl grädde')
  await until('something new gets there by itself', () =>
    there.rows.some((row) => /^grädde$/i.test(String(row['productName'])) && row['quantity'] === 3),
  )
  there.rows = there.rows.map((row) =>
    row['productName'] === 'Knäckebröd' ? { ...row, isStrikedOver: true } : row,
  )
  await askIca(page, 'More about the list')
  await press(page, 'Send and fetch now')
  await page.getByText(/Last sent .*, last fetched/).waitFor()
  await closeIca(page)
  await page.getByRole('checkbox', { name: 'Tick off Knäckebröd', checked: true }).waitFor()
  ok(true, 'what is ticked off in ICA is ticked off here')

  const adding = /^(Add to the list|Lägg till på listan)$/
  await inEveryLook('ica-goods', at_list, async (own) => {
    await own.getByLabel(adding).fill('sall')
    await own.getByRole('button', { name: /^Salladslök/ }).waitFor()
  })
  await page.goto(at_list)
  await add(page, 'Grottipåse')
  await until('something ICA has never heard of gets there too', () => namesThere().includes('Grottipåse'))
  await inEveryLook('ica-not-known', at_list, async (own) => {
    await (await openMenu(own)).click()
    await own.getByRole('dialog').getByRole('link', { name: 'Grottipåse' }).waitFor()
  })
  await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })
  await page.reload()
  await askIca(page, 'More about the list')
  await page.getByRole('dialog').getByRole('link', { name: 'Grottipåse' }).waitFor()
  await untilStill(page)
  await page.getByRole('dialog').getByRole('link', { name: 'Grottipåse' }).click()
  await page.getByRole('heading', { level: 2, name: 'Grottipåse' }).waitFor()
  const opened = page.url()
  await inEveryLook('ica-name', opened, async (own) => {
    await own.getByLabel(/^(Name|Namn)$/).fill('kard')
    await own.getByRole('button', { name: 'Kardemumma' }).waitFor()
  })
  await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })
  const inHand = await signedIn(onPhone, people.elin.token)
  await inHand.page.goto(opened)
  const named = inHand.page.getByLabel('Name', { exact: true })
  await missesATapAtOnce(inHand.page, named, 'on a phone')
  await named.fill('Grottipåse')
  await named.press('Enter')
  await inHand.context.close()

  await page.goto(opened)
  const topOfAmount = async () => (await page.getByLabel('Amount', { exact: true }).boundingBox())?.y
  await page.getByLabel('Name', { exact: true }).fill('k')
  const typed = await topOfAmount()
  await page.getByLabel('Name', { exact: true }).fill('kard')
  await page.getByRole('button', { name: 'Kardemumma' }).waitFor()
  const answered = await topOfAmount()
  await untilStill(page)
  await page.getByRole('button', { name: 'Kardemumma' }).press('Enter')
  ok(
    await page.getByLabel('Name', { exact: true }).evaluate((field) => field === document.activeElement),
    'a name that is picked with the keyboard leaves the person in the field',
  )
  await page.getByLabel('Name', { exact: true }).press('Enter')
  await page.getByRole('heading', { level: 2, name: 'Kardemumma' }).waitFor()
  ok(
    typed !== undefined && typed === answered && typed === (await topOfAmount()),
    'nothing moves when names from ICA come and go',
  )
  await until('a name that ICA has is picked, and gets its place in the store', () =>
    there.rows.some((row) => row['productName'] === 'Kardemumma' && row['articleGroupId'] === 9),
  )
  ok(!namesThere().includes('Grottipåse'), 'and what ICA had never heard of is gone there')

  const in_pantry = `/api/households/${households.ekbacken}/things`
  await answerOf(page, 'POST', in_pantry, {
    things: [{ name: 'Porridge rice', lang_names: [{ lang: 'sv', name: 'Grötris extra fin' }] }],
  })
  await answerOf(page, 'PATCH', `/api/lists/${lists.veckohandling}`, { lang: 'en' })
  await page.goto(at_list)
  await add(page, 'Porridge rice')
  await until('a list in English gives ICA the Swedish name', () =>
    namesThere().includes('Grötris extra fin'),
  )
  const rice = /^Porridge rice/
  await inEveryLook('ica-not-known-in-pantry', at_list, async (own) => {
    await (await openMenu(own)).click()
    await own.getByRole('dialog').getByRole('link', { name: rice }).waitFor()
  })
  await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })
  const nils = await signedIn(first, people.nils.token)
  await nils.page.goto(at_list)
  await askIca(nils.page, 'More about the list')
  await nils.page.getByRole('dialog').getByText('Porridge rice').waitFor()
  ok(
    (await nils.page.getByRole('dialog').getByRole('link', { name: rice }).count()) === 0,
    'someone who does not see the pantry is not led there',
  )
  await nils.context.close()
  const later = await signedIn(onPhone, people.elin.token)
  await later.page.goto(at_list)
  await askIca(later.page, 'More about the list')
  await later.page.getByRole('dialog').getByRole('link', { name: rice }).waitFor()
  await untilStill(later.page)
  await later.page.getByRole('dialog').getByRole('link', { name: rice }).click()
  await press(later.page, 'Name and more')
  const swedish = later.page.getByLabel('Name in Swedish')
  const others = later.page.getByLabel('Other names')
  await missesATapAtOnce(later.page, swedish, 'in the pantry')
  const top = (await others.boundingBox())?.y
  await swedish.fill('Grötris extra fin')
  const again = (await others.boundingBox())?.y
  ok(top !== undefined && top === again, `what is below stays where it is (${top}, ${again})`)
  await swedish.fill('Grötris')
  await press(later.page, 'Save')
  await until('the Swedish name in the pantry is what to change', () =>
    there.rows.some((row) => row['productName'] === 'Grötris' && row['articleGroupId'] === 9),
  )
  ok(later.problems.length === 0, `in the pantry ${later.problems.join(' | ')}`)
  await later.context.close()
  await answerOf(page, 'PATCH', `/api/lists/${lists.veckohandling}`, { lang: 'as_written' })

  await inEveryLook('ica-list', at_list, (own) => own.getByText('Knäckebröd').waitFor())
  await inEveryLook('ica-menu', at_list, openMenu)
  await inEveryLook('ica-linked', at_list, async (own) => {
    await (await openMenu(own)).click()
    await own.getByRole('heading', { name: /Handla/ }).waitFor()
  })
  await inEveryLook('account-ica', '/account', (own) => own.getByRole('link', { name: /Handla/ }).waitFor())
  await inEveryLook('settings-ica', '/server/settings', (own) =>
    own.getByRole('heading', { name: 'ICA' }).waitFor(),
  )

  ica.refresh.clear()
  ica.access.clear()
  await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })
  await page.getByText('ICA wants you to sign in again').waitFor({ timeout: 45_000 })
  ok(true, 'the list says when ICA wants a new sign-in')
  await inEveryLook('ica-again', at_list, (own) =>
    own.locator('.notice .button').filter({ visible: true }).waitFor(),
  )
  await inEveryLook('ica-again-start', '/', (own) => own.locator('.notice').waitFor())
  await inEveryLook('ica-again-account', '/account', (own) => own.getByText(/Handla/).waitFor())
  const maja = await signedIn(first, people.maja.token)
  await maja.page.goto(at_list)
  await maja.page.locator('.notice', { hasText: 'Elin' }).waitFor()
  ok((await maja.page.locator('.notice .button').count()) === 0, 'only Elin can sign in again')
  await maja.context.close()

  await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })
  await page.reload()
  await press(page, 'Sign in to ICA')
  await signIn(page, ica.person.password)
  await page.getByRole('button', { name: 'Send and fetch now' }).waitFor()
  await closeIca(page)
  await page.getByRole('button', { name: 'In step with ICA' }).waitFor()
  ok(true, 'it carries on after that')

  const before = [namesThere().join(), await page.locator('.open-it').count()]
  await askIca(page, 'More about the list')
  await press(page, 'Remove the link to ICA')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'In step with ICA' }).waitFor({ state: 'detached' })
  const after = [namesThere().join(), await page.locator('.open-it').count()]
  ok(before.join() === after.join(), 'both lists keep what they have when the link is removed')

  await page.goto('/account')
  await pressStill(page, 'Link a list')
  await page.getByRole('radio', { name: /Handla/ }).check()
  await press(page, 'Link the lists')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.getByRole('link', { name: /Handla/ }).waitFor()
  ok(true, 'a list is linked from the account page too, and the dialog closes')
  ok(problems.length === 0, `no problems ${problems.join(' | ')}`)
} finally {
  await browser.close()
  await grotti.stop()
  rmSync(folder, { recursive: true, force: true })
}
