import type { Lang } from '@grotti/shared'
import type { Browser, BrowserContext, Page } from 'playwright-core'

import { sayIn } from '@grotti/shared'
import { ShoppingListSchema, ShoppingListsSchema } from '@grotti/shared/schemas'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

import { answerOf, textIn } from './asking.ts'
import { chooseLanguages } from './languages.ts'
import { goShopping } from './lists.ts'
import { planMeals } from './needs.ts'
import { loadsNewVersion } from './new-version.ts'
import { lookAfterPantry } from './pantry.ts'
import { choosePicture } from './picture.ts'
import { untilStill } from './shopping.ts'

export const ok = (held: boolean, what: string) => {
  if (!held) throw new Error(`Tryout failed: ${what}`)
  console.info(`ok  ${what}`)
}

interface Server {
  base: string
  shots: string
  setupCode: string
  newSetupCode: () => string
  has_app: boolean
}

const wide = { width: 1280, height: 800 }

const phone = { width: 390, height: 844 }

const inAndroid =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'

export const looks = [
  { look: 'wide-light', locale: 'en-GB', colorScheme: 'light', viewport: wide },
  { look: 'wide-dark', locale: 'sv-SE', colorScheme: 'dark', viewport: wide },
  { look: 'phone-light', locale: 'sv-SE', colorScheme: 'light', viewport: phone, userAgent: inAndroid },
  { look: 'phone-dark', locale: 'en-GB', colorScheme: 'dark', viewport: phone, userAgent: inAndroid },
] as const

type Look = (typeof looks)[number]

const [wideLight, , phoneLight, phoneDark] = looks

const NO_CONNECTION = 'ERR_INTERNET_DISCONNECTED'

const watch = (context: BrowserContext, base: string) => {
  const problems: string[] = []
  context.on('console', (message) => {
    if (message.type() !== 'error' || message.text().includes(NO_CONNECTION)) return
    problems.push(`${message.page()?.url()}: ${message.text()}`)
  })
  context.on('weberror', (failure) => problems.push(failure.error().message))
  context.on('request', (request) => {
    if (!request.url().startsWith(base)) problems.push(`Fetched from elsewhere: ${request.url()}`)
  })

  return problems
}

export const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name, exact: true }).waitFor()

export const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true }).click()

export const pressStill = async (page: Page, name: string) => {
  await page.getByRole('button', { name, exact: true }).waitFor()
  await untilStill(page)
  await press(page, name)
}

export const write = (page: Page, label: string, text: string) =>
  page.getByLabel(label, { exact: true }).fill(text)

export const walking = (browser: Browser, { base, shots }: Pick<Server, 'base' | 'shots'>) => {
  const shoot = async (
    page: Page,
    what: string,
    { look, viewport }: Look,
    options: { whole?: boolean } = {},
  ) => {
    await page.evaluate(() => document.fonts.ready)
    const isWider = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    ok(!isWider, `${look}: ${what} fits the window`)
    if (options.whole === true) {
      const height = await page.evaluate(() => document.documentElement.scrollHeight)
      await page.setViewportSize({ ...viewport, height })
    }
    await page.screenshot({ path: path.join(shots, `${what}-${look}.png`) })
    if (options.whole === true) await page.setViewportSize(viewport)
  }

  const open = async (
    { look: _, ...settings }: Look,
    state?: Awaited<ReturnType<BrowserContext['storageState']>>,
  ) => {
    const context = await browser.newContext({
      ...settings,
      baseURL: base,
      deviceScaleFactor: 2,
      ...(state === undefined ? {} : { storageState: state }),
    })
    context.setDefaultTimeout(10_000)
    const problems = watch(context, base)
    const page = await context.newPage()

    return { context, page, problems }
  }

  const openWithPasskeys = async (look: Look) => {
    const opened = await open(look)
    const devtools = await opened.context.newCDPSession(opened.page)
    await devtools.send('WebAuthn.enable')
    await devtools.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    })

    return opened
  }

  return { shoot, open, openWithPasskeys }
}

type Walking = ReturnType<typeof walking>

const firstStart = async ({ shoot, open, openWithPasskeys }: Walking, { setupCode }: Server) => {
  for (const look of looks) {
    const { context, page, problems } = await open(look)
    await page.goto('/')
    await heading(page, look.locale === 'sv-SE' ? /Kvarnen är igång/ : /The mill is running/)
    const fonts = await page.evaluate(async () =>
      [...(await document.fonts.ready)].filter((font) => font.status === 'loaded').map((font) => font.family),
    )
    ok(
      ['Figtree', 'Gabarito'].every((font) => fonts.some((family) => family.includes(font))),
      `${look.look}: both fonts are loaded`,
    )
    await shoot(page, 'setup', look, { whole: true })
    ok(problems.length === 0, `${look.look}: no problems on the first page ${problems.join(' | ')}`)
    await context.close()
  }

  const first = await openWithPasskeys(wideLight)
  const { page } = first
  await page.goto('/')
  await write(page, 'Setup code', setupCode)
  await write(page, 'Your name', 'Elin')
  await press(page, 'Create a passkey and start')
  await heading(page, 'Who do you shop with?')
  ok(true, 'the setup code makes the first account')
  await shoot(page, 'first-household', wideLight)
  await write(page, 'Name of the household', 'Ekbacken')
  await press(page, 'Start a household')
  await heading(page, 'What do you need to buy?')
  ok(true, 'the first person starts a household')

  return first
}

const saving = async (page: Page, times: number, act: () => Promise<unknown>) => {
  const answered = { times: 0 }
  const enough = page.waitForResponse((response) => {
    if (response.ok() && ['PUT', 'PATCH'].includes(response.request().method())) answered.times += 1

    return answered.times === times
  })
  await act()
  await enough
}

const orderIn = async (page: Page, title: string) =>
  page
    .locator('.card', { has: page.getByRole('heading', { name: title }) })
    .locator('button.row')
    .allTextContents()

const sortStore = async (page: Page) => {
  const before = await orderIn(page, 'Store order')
  const [first = '', second = '', third = ''] = before
  await page.getByRole('button', { name: `Move ${first}.` }).focus()
  await saving(page, 2, async () => {
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
  })
  ok(
    (await orderIn(page, 'Store order')).slice(0, 3).join() === [second, third, first].join(),
    'arrow keys move a section again and again',
  )

  const renamed = `${first} and herbs`
  const other = await page.context().newPage()
  await other.goto('/household')
  await press(other, 'Add a section')
  await other.getByRole('dialog').getByLabel('Name of the section').fill('Garden')
  await other.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click()
  await other.getByRole('button', { name: 'Garden', exact: true }).waitFor()
  await press(other, first)
  await other.getByRole('dialog').getByLabel('Name of the section').fill(renamed)
  await other.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
  await other.getByRole('button', { name: renamed, exact: true }).waitFor()
  await other.close()

  await page.getByRole('button', { name: first, exact: true }).click()
  await press(page, 'Move up')
  await page.getByRole('dialog').getByText(`${first} is now number 2`).waitFor()
  await press(page, 'Move up')
  await page.getByRole('dialog').getByText(`${first} is now number 1`).waitFor()
  await page.keyboard.press('Escape')
  ok(
    (await orderIn(page, 'Store order')).join() === [renamed, ...before.slice(1), 'Garden'].join(),
    'sorting with buttons keeps what someone else added and renamed meanwhile',
  )
  const focused = await page.evaluate(() => document.activeElement?.textContent)
  ok(focused === renamed, 'closing a dialog gives the focus back')
}

const addPlaces = async (page: Page) => {
  await page.getByRole('link', { name: 'Household', exact: true }).click()
  await page.getByRole('heading', { name: 'Storage places' }).waitFor()
  for (const [name, room] of [
    ['Fridge', 'Kitchen'],
    ['Larder', 'Kitchen'],
    ['Freezer', 'Basement'],
  ] as const) {
    await press(page, 'Add place')
    await page.getByRole('dialog').getByLabel('Name of the place', { exact: true }).fill(name)
    await page.getByRole('dialog').getByLabel('Room', { exact: true }).fill(room)
    await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('button', { name, exact: true }).waitFor()
  }
  await saving(page, 1, () => page.getByRole('button', { name: /^Move Larder/ }).press('ArrowUp'))
  await page.reload()
  await page.getByRole('button', { name: 'Larder', exact: true }).waitFor()
  const kept = await page.locator('button.row').allTextContents()
  ok(kept.indexOf('Larder') < kept.indexOf('Fridge'), 'the order of the places is kept')
}

const changePlaceTogether = async (page: Page) => {
  const change = async (tab: Page, label: string, text: string) => {
    await tab.getByRole('dialog').getByLabel(label, { exact: true }).fill(text)
    await tab.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
    await tab.getByRole('dialog').waitFor({ state: 'detached' })
  }
  await press(page, 'Freezer')
  const other = await page.context().newPage()
  await other.goto('/household')
  await press(other, 'Freezer')
  await change(other, 'Room', 'Garage')
  await other.close()
  await change(page, 'Name of the place', 'Chest freezer')
  await page.getByRole('button', { name: 'Chest freezer', exact: true }).waitFor()
  ok(
    (await page.getByRole('heading', { name: 'Garage' }).count()) === 1,
    'changing the name of a place keeps the room that someone else gave it meanwhile',
  )
}

const inviteByLink = async (page: Page, shoot: Walking['shoot']) => {
  await press(page, 'Invite to the household')
  await press(page, 'Make a link')
  const link = await page.getByLabel('Invitation link').inputValue()
  await shoot(page, 'invite', wideLight)
  await press(page, 'Close')

  return link
}

const join = async (
  { shoot, openWithPasskeys }: Walking,
  { link, name, look, what }: { link: string; name: string; look: Look; what: string },
) => {
  const joined = await openWithPasskeys(look)
  const { page } = joined
  const say = sayIn(look.locale === 'sv-SE' ? 'sv' : 'en')
  await page.goto(link)
  await write(page, say('your_name'), name)
  await shoot(page, what, look, { whole: true })
  await press(page, say('join_passkey'))

  return joined
}

const signOutAndIn = async (page: Page) => {
  await page.goto('/account')
  await press(page, 'Sign out')
  await heading(page, /^Sign in to/)
  await page.goto('/household')
  await heading(page, /^Sign in to/)
  await press(page, 'Sign in with a passkey')
  await heading(page, 'Ekbacken')
  ok(page.url().endsWith('/household'), 'after signing in, you are on the page you wanted')
}

const letAppIn = async (page: Page, shoot: Walking['shoot'], { base }: Server) => {
  const back = `${base}/changelog`
  const registering = { client_name: 'Byggvir', redirect_uris: [back] }
  const client_id = textIn(await answerOf(page, 'POST', '/oauth/register', registering), 'client_id')
  const asked = new URLSearchParams({
    response_type: 'code',
    client_id,
    redirect_uri: back,
    scope: 'lists:read lists:add',
    state: 'a&b',
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    code_challenge_method: 'S256',
  })
  await page.goto('/account')
  await press(page, 'Sign out')
  await heading(page, /^Sign in to/)
  await page.goto(`/oauth/authorize?${asked}`)
  await heading(page, /^Sign in to/)
  await press(page, 'Sign in with a passkey')
  await heading(page, /Byggvir wants to use/)
  await shoot(page, 'connect', wideLight)
  await press(page, 'Allow')
  await page.waitForURL(/\/changelog\?/)
  ok(
    new URL(page.url()).searchParams.get('state') === 'a&b' && page.url().includes('code='),
    'another app sends someone to sign in and allow it, and gets its answer',
  )
  const tokens = await page.request.post('/oauth/token', {
    form: {
      grant_type: 'authorization_code',
      client_id,
      code: new URL(page.url()).searchParams.get('code') ?? '',
      code_verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
      redirect_uri: back,
    },
  })
  ok(tokens.ok(), 'the app is connected')
  await page.goto('/account')
  await page.getByRole('link', { name: 'Change Byggvir' }).waitFor()
  await untilStill(page)
  await page.getByRole('link', { name: 'Change Byggvir' }).click()
  await heading(page, 'Byggvir')
  await press(page, 'Save')
  await heading(page, 'Elin')
  await pressStill(page, 'Remove Byggvir')
  await press(page, 'Remove')
  await page.getByRole('link', { name: 'Change Byggvir' }).waitFor({ state: 'detached' })
  ok(true, 'the app can be changed and removed on the account page')
}

const getApp = async ({ shoot, open }: Walking, page: Page, { has_app }: Server) => {
  await page.goto('/app')
  await heading(page, 'Grotti for Android')
  const download = page.getByRole('link', { name: 'Download the app' })
  if (!has_app) {
    await page.locator('main .lead').waitFor()
    ok((await download.count()) === 0, 'no app is offered when the server has none')

    return
  }
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
  ok(file.suggestedFilename() === 'grotti.apk', 'the app can be downloaded')
  await page.getByRole('img', { name: 'Code that opens this page in the phone' }).waitFor()
  const inPhone = await open(phoneDark)
  await inPhone.page.goto('/app')
  const opened = await inPhone.page.getByRole('link', { name: 'Open in the app' }).getAttribute('href')
  ok(
    opened === `grotti://connect?address=${encodeURIComponent(new URL(page.url()).origin)}`,
    'a phone can open the app with the address of the server',
  )
  await inPhone.page.goto('/app/byggvir#state=a%2Bb&code=c')
  const back = await inPhone.page.getByRole('link', { name: 'Back to the app' }).getAttribute('href')
  ok(
    back === `${opened?.replace('connect', 'byggvir')}&state=a%2Bb&code=c`,
    'a phone takes the answer from Byggvir to the app',
  )
  await inPhone.context.close()
  await page.goto('/account')
  await pressStill(page, 'Show the code')
  await page.locator('.qr').waitFor()
  await shoot(page, 'phone-code', wideLight)
  await onOnesOwnPhone(open, page)
}

const onOnesOwnPhone = async (open: Walking['open'], signedIn: Page) => {
  const { context, page } = await open(phoneDark, await signedIn.context().storageState())
  const offer = page.locator('main a[href="/app"].row')
  await page.goto('/')
  await offer.waitFor()
  await untilStill(page)
  await page.getByRole('button', { name: 'Don’t suggest the app again' }).click()
  await offer.waitFor({ state: 'detached' })
  await page.reload()
  await page.getByRole('link', { name: 'Deleted lists' }).waitFor()
  ok((await offer.count()) === 0, 'the offer of the app stays closed')
  await page.goto('/account')
  await page.getByRole('link', { name: 'Server', exact: true }).click()
  await heading(page, 'Users')
  ok(true, 'the server is reached from the account page on a phone')
  await context.close()
}

const recover = async ({ openWithPasskeys }: Walking, { newSetupCode }: Server) => {
  const { context, page, problems } = await openWithPasskeys(wideLight)
  await page.goto('/setup')
  await write(page, 'Setup code', newSetupCode())
  await press(page, 'Sign in with the code')
  await heading(page, 'Elin')
  await pressStill(page, 'Add a passkey here')
  await page.getByRole('dialog').getByRole('button', { name: 'Add a passkey here' }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  ok(
    (await page.getByRole('button', { name: /^Remove (?!the picture)/ }).count()) === 2,
    'a locked out superadmin gets in with a code from the container and adds a passkey',
  )
  ok(problems.length === 0, `no problems when getting in again ${problems.join(' | ')}`)
  await context.close()
}

const settled = async (page: Page) => {
  await page.locator('h1').filter({ visible: true }).or(page.locator('.panel h2')).first().waitFor()
  await page.getByText(/^(Loading|Hämtar) …$/).waitFor({ state: 'detached' })
  await page.waitForTimeout(400)
}

const onTheList = async (page: Page) => {
  const { lists } = ShoppingListsSchema.parse(await answerOf(page, 'GET', '/api/lists'))
  const food = lists.find(({ name }) => name === 'Food for the week')?.id ?? ''
  const { items } = ShoppingListSchema.parse(await answerOf(page, 'GET', `/api/lists/${food}`))

  const bought = lists.find(({ name }) => name === 'Sunday shopping')?.id ?? ''

  return { food, bought, item: items.find(({ name }) => name === 'dill')?.id ?? '' }
}

const lookAtList = async (
  page: Page,
  list_id: string,
  lang: Lang,
  shoot: (what: string) => Promise<void>,
) => {
  const say = sayIn(lang)
  await page.goto(`/lists/${list_id}`)
  await settled(page)
  const field = page.getByLabel(say('add_to_list'), { exact: true })
  await field.fill('3 dl mi')
  await page.getByRole('list', { name: say('suggestions') }).waitFor()
  await page.waitForTimeout(400)
  await shoot('list-add')
  await page.goto(`/lists/${list_id}`)
  await press(page, say('list_menu'))
  await shoot('list-menu')
  await page
    .getByRole('dialog')
    .getByRole('button')
    .filter({ hasText: say('name_and_sorting') })
    .click()
  await shoot('list-settings')
  await page.keyboard.press('Escape')
  await untilStill(page)
  for (const at of [0, 1]) await page.locator('.things .selects').nth(at).click()
  await untilStill(page)
  await shoot('list-selected')
  await press(page, say('label_it'))
  await page.getByRole('dialog').waitFor()
  await shoot('list-label')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: say('select_none'), exact: true }).click()
  await untilStill(page)
  await press(page, say('list_menu'))
  await page
    .getByRole('dialog')
    .getByRole('button')
    .filter({ hasText: say('who_sees_it') })
    .click()
  await shoot('list-share')
  await page.context().setOffline(true)
  await page.goto(`/lists/${list_id}`)
  await page.locator('.cut-off').waitFor()
  await shoot('list-offline')
  await page.context().setOffline(false)
  await page.goto('/')
  await settled(page)
  await page
    .getByRole('button', { name: say('new_list') })
    .filter({ visible: true })
    .first()
    .click()
  await shoot('new-list')
}

const lookAtEmptyPantry = async ({ shoot, open }: Walking, owner: Page) => {
  const state = await owner.context().storageState()
  for (const look of looks) {
    await answerOf(owner, 'PATCH', '/api/me', { lang: look.locale === 'sv-SE' ? 'sv' : 'en' })
    const { context, page } = await open(look, state)
    await page.goto('/pantry')
    await settled(page)
    await shoot(page, 'pantry-empty', look, { whole: true })
    await context.close()
  }
  await answerOf(owner, 'PATCH', '/api/me', { lang: 'en' })
}

const lookAtPantry = async (
  page: Page,
  list_id: string,
  lang: Lang,
  shoot: (what: string, options?: { whole?: boolean }) => Promise<void>,
) => {
  const say = sayIn(lang)
  const see = async (what: string) => {
    await settled(page)
    await shoot(what, { whole: true })
  }
  await page.goto('/pantry')
  await see('pantry')
  await press(page, say('add_to_pantry'))
  await shoot('pantry-add')
  await page.keyboard.press('Escape')
  await press(page, say('by_thing'))
  await see('pantry-things')
  await page.getByRole('link', { name: 'porridge rice', exact: true }).click()
  await heading(page, 'porridge rice')
  await see('thing')
  await press(page, say('name_and_more'))
  await shoot('thing-details')
  await page.goto('/pantry/count')
  await see('count-which')
  await page.getByRole('link', { name: /^Larder/ }).click()
  await heading(page, 'Larder')
  await see('count')
  await page.goto(`/lists/${list_id}/put-away`)
  await see('put-away')
}

const lookEverywhere = async ({ shoot, open }: Walking, owner: Page, invitation: string) => {
  const state = await owner.context().storageState()
  const { food, bought, item } = await onTheList(owner)
  const link = textIn(
    await answerOf(owner, 'POST', `/api/server/users/${await idOf(owner)}/sign-in-link`, {}),
    'url',
  )
  for (const look of looks) {
    const lang = look.locale === 'sv-SE' ? 'sv' : 'en'
    const stranger = await open(look)
    for (const { what, url } of [
      { what: 'sign-in', url: '/sign-in' },
      { what: 'join-new', url: invitation },
      { what: 'sign-in-link', url: link },
      { what: 'app', url: '/app' },
      { what: 'privacy', url: '/privacy' },
      { what: 'terms', url: '/terms' },
      { what: 'app-link', url: '/app/link#code' },
      { what: 'app-byggvir', url: '/app/byggvir#state=made-up&code=made-up' },
    ]) {
      await stranger.page.goto(url)
      await stranger.page.getByRole('heading', { level: 1 }).waitFor()
      await shoot(stranger.page, what, look, { whole: true })
    }
    ok(stranger.problems.length === 0, `${look.look}: signed out ${stranger.problems.join(' | ')}`)
    await stranger.context.close()

    await answerOf(owner, 'PATCH', '/api/me', { lang })
    const { context, page, problems } = await open(look, state)
    for (const { what, url } of [
      { what: 'home', url: '/' },
      { what: 'list', url: `/lists/${food}` },
      { what: 'list-item', url: `/lists/${food}/${item}` },
      { what: 'deleted-lists', url: '/lists/deleted' },
      { what: 'household', url: '/household' },
      { what: 'recipes-none', url: '/recipes' },
      { what: 'account', url: '/account' },
      { what: 'users', url: '/server' },
      { what: 'settings', url: '/server/settings' },
      { what: 'changelog', url: '/changelog' },
      { what: 'not-found', url: '/nowhere' },
    ]) {
      await page.goto(url)
      await settled(page)
      await shoot(page, what, look, { whole: true })
    }
    await lookAtList(page, food, lang, (what) => shoot(page, what, look))
    await lookAtPantry(page, bought, lang, (what, options) => shoot(page, what, look, options))
    await page.goto('/household')
    await page.locator('.switcher .chosen').click()
    await shoot(page, 'switcher', look)
    await press(page, sayIn(lang)('start_household'))
    await page.getByRole('dialog').waitFor()
    await shoot(page, 'start-household', look)
    await page.goto('/server')
    await page.locator('.users').getByRole('button', { name: 'Olle' }).click()
    await shoot(page, 'user', look)
    ok(problems.length === 0, `${look.look}: signed in ${problems.join(' | ')}`)
    await context.close()
  }
  await answerOf(owner, 'PATCH', '/api/me', { lang: 'en' })
}

const idOf = async (page: Page) => textIn(await answerOf(page, 'GET', '/api/me'), 'id')

const tellWhoRunsIt = async ({ open }: Walking, page: Page) => {
  const stranger = await open(wideLight)
  await stranger.page.goto('/sign-in')
  await stranger.page.getByRole('link', { name: 'Privacy', exact: true }).click()
  await heading(stranger.page, 'Privacy')
  await stranger.page.getByText('Whoever runs this server has not written their name here yet.').waitFor()

  await page.goto('/server/settings')
  await write(page, 'Who runs the server', 'Elin Ek')
  await write(page, 'Email for questions', 'elin@example.org')
  await saving(page, 1, () => press(page, 'Save'))

  await stranger.page.reload()
  await stranger.page.getByText('Grotti is run by Elin Ek.').waitFor()
  await stranger.page.getByRole('link', { name: 'elin@example.org' }).waitFor()
  await stranger.page.getByRole('link', { name: 'Terms', exact: true }).click()
  await heading(stranger.page, 'Terms')
  await stranger.page.getByText('Grotti is run by Elin Ek.').waitFor()
  ok(
    (await stranger.page.evaluate(() => scrollY)) === 0,
    'anyone can read who runs the server, and the next page starts at its top',
  )
  ok(stranger.problems.length === 0, `no problems on the open pages ${stranger.problems.join(' | ')}`)
  await stranger.context.close()
}

const changeSettingsTogether = async (page: Page) => {
  const google = page.getByRole('listitem').filter({ hasText: 'Google' })
  const save = async (tab: Page, client_id: string) => {
    await tab.getByRole('dialog').getByLabel('Client ID', { exact: true }).fill(client_id)
    await tab.getByRole('dialog').getByLabel('Client secret', { exact: true }).fill('secret')
    await tab.getByRole('dialog').getByRole('button', { name: 'Turn on', exact: true }).click()
  }
  await page.goto('/server/settings')
  await google.getByRole('button', { name: 'Set up' }).click()
  const other = await page.context().newPage()
  await other.goto('/server/settings')
  await other
    .getByRole('listitem')
    .filter({ hasText: 'Google' })
    .getByRole('button', { name: 'Set up' })
    .click()
  await save(other, 'second-id')
  await other.getByRole('dialog').waitFor({ state: 'detached' })
  await other.close()
  await save(page, 'first-id')
  await page.getByText(/^Nothing was saved, since someone else changed this/).waitFor()
  await page.keyboard.press('Escape')
  await google.getByRole('button', { name: 'Change' }).click()
  ok(
    (await page.getByRole('dialog').getByLabel('Client ID', { exact: true }).inputValue()) === 'second-id',
    'a setting that someone else changed meanwhile is not written over',
  )
  await page.keyboard.press('Escape')
  await google.getByRole('button', { name: 'Turn off' }).click()
  await google.getByRole('button', { name: 'Set up' }).waitFor()
}

const seeLongList = async (pages: readonly Page[]) => {
  const [first] = pages
  if (first === undefined) return
  const made = await answerOf(first, 'POST', '/api/lists', { name: 'A long list', household_id: null })
  const list_id = textIn(made, 'list', 'id')
  await answerOf(first, 'POST', `/api/lists/${list_id}/items`, {
    items: Array.from({ length: 30 }, (_, index) => ({ name: `Thing ${index + 1}` })),
  })
  for (const page of pages) {
    await page.goto(`/lists/${list_id}`)
    await page.getByRole('link', { name: 'Thing 30', exact: true }).waitFor({ state: 'attached' })
    ok(
      await page
        .locator('.things, .things > ul')
        .evaluateAll((groups) => groups.every((group) => group.scrollHeight <= group.clientHeight + 1)),
      'everything on a long list is shown',
    )
  }
}

const deleteForGood = async (page: Page, account_id: string) => {
  const household_id = textIn(await answerOf(page, 'POST', '/api/households', { name: 'Cottage' }), 'id')
  await answerOf(page, 'POST', `/api/households/${household_id}/things`, {
    things: Array.from({ length: 200 }, (_, index) => ({ name: `Thing ${index}` })),
  })
  await answerOf(page, 'POST', `/api/households/${household_id}/leave`, { and_delete: true })
  await answerOf(page, 'DELETE', `/api/server/users/${account_id}`)
  ok(true, 'a household with a pantry can be deleted, and so can someone who has been shopping')
}

export const openBrowser = (): Promise<Browser> =>
  chromium.launch(
    process.env.CHROMIUM === undefined ? { channel: 'chrome' } : { executablePath: process.env.CHROMIUM },
  )

export const walk = async (server: Server) => {
  mkdirSync(server.shots, { recursive: true })
  const browser = await openBrowser()
  const steps = walking(browser, server)

  try {
    const elin = await firstStart(steps, server)
    await addPlaces(elin.page)
    await changePlaceTogether(elin.page)
    await sortStore(elin.page)

    const link = await inviteByLink(elin.page, steps.shoot)
    const olle = await join(steps, { link, name: 'Olle', look: phoneDark, what: 'join-household' })
    await heading(olle.page, 'What do you need to buy?')
    await olle.page.goto('/household')
    await olle.page.getByText('Olle (you)').waitFor()
    ok(true, 'a second person joins the household through a link')
    await answerOf(olle.page, 'POST', '/api/invites/read', { token: link.split('#')[1] })
    ok(true, 'the link still works for the rest of the family')
    ok(
      (await olle.page.getByRole('button', { name: 'Add place' }).count()) === 0,
      'a member sees the places but cannot change them',
    )
    await steps.shoot(olle.page, 'household-member', phoneDark, { whole: true })

    await answerOf(olle.page, 'PATCH', '/api/me', { lang: 'en' })
    const shootTry = (page: Page, what: string) =>
      steps.shoot(page, `try-${what}`, page === elin.page ? wideLight : phoneDark)
    await goShopping(ok, shootTry, elin.page, olle.page)
    await lookAtEmptyPantry(steps, elin.page)
    await lookAfterPantry(ok, shootTry, elin.page, olle.page)
    await planMeals(ok, shootTry, elin.page, olle.page)
    const other = await steps.open(wideLight, await elin.context.storageState())
    await loadsNewVersion(ok, server.base, other.page)
    await other.context.close()

    const dinner = await answerOf(elin.page, 'POST', '/api/lists', {
      name: 'New Year’s dinner',
      household_id: null,
    })
    const list_id = textIn(dinner, 'list', 'id')
    const to_list = await answerOf(elin.page, 'POST', '/api/invites', { to: 'list', list_id })
    const sara = await join(steps, {
      link: textIn(to_list, 'url'),
      name: 'Sara',
      look: phoneLight,
      what: 'join-list',
    })
    await heading(sara.page, 'New Year’s dinner')
    ok(
      JSON.stringify(await answerOf(sara.page, 'GET', '/api/households')) === '{"households":[]}',
      'a third person joins one list, and no household',
    )
    ok(
      (await sara.page.request.get(`/api/invites?list_id=${list_id}`)).status() === 200,
      'the third person sees the list',
    )

    await signOutAndIn(elin.page)
    await choosePicture(ok, elin.page)
    await recover(steps, server)
    await letAppIn(elin.page, steps.shoot, server)
    await getApp(steps, elin.page, server)
    const waiting = await answerOf(elin.page, 'POST', '/api/invites', { to: 'server' })
    await tellWhoRunsIt(steps, elin.page)
    await chooseLanguages(ok, () => steps.open(wideLight), elin.page)
    await lookEverywhere(steps, elin.page, textIn(waiting, 'url'))
    const inPhone = await steps.open(phoneDark, await elin.context.storageState())
    await seeLongList([elin.page, inPhone.page])
    await inPhone.context.close()
    await changeSettingsTogether(elin.page)
    const olles_id = await idOf(olle.page)
    await Promise.all([elin, olle].map(({ page }) => page.goto('about:blank')))
    await deleteForGood(elin.page, olles_id)

    for (const { problems } of [elin, olle, sara]) {
      ok(problems.length === 0, `no problems along the way ${problems.join(' | ')}`)
    }
  } finally {
    await browser.close()
  }
}
