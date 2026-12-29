import type { Page } from 'playwright-core'

import { answerOf, textIn } from './asking.ts'
import { untilStill } from './shopping.ts'
import { householdId, menu } from './tour-lists.ts'
import { button, closeDialog, go, inDialog, lists, look, open, press, say, shot, startServer, step } from './tour-tools.ts'

const isPhone = look === 'phone'
const card = (page: Page, name: string) => page.locator('.card', { has: page.getByRole('heading', { name, exact: true }) })

const users = async (page: Page): Promise<any[]> => ((await answerOf(page, 'GET', '/api/server/users')) as any).users

export const tourStart = async () => {
  const server = await startServer({ seeded: false, byggvir: false })
  const { page } = await open(server)
  await step('first start', async () => {
    await go(page, '/')
    await shot(page, 'start-1-setup', 'whole')
    await page.getByLabel('Setup code').fill(server.code())
    await page.getByLabel('Your name').fill('Elin Ek')
    await press(page, 'Create a passkey and start')
    await page.getByRole('heading', { level: 1, name: 'Who do you shop with?' }).waitFor()
    await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })
    await shot(page, 'start-2-household', 'whole')
    await go(page, '/pantry')
    await shot(page, 'pantry-without-household', 'whole')
    await go(page, '/')
    await page.getByLabel('Name of the household').first().fill('Ekbacken')
    await press(page, 'Start a household')
    await page.getByRole('heading', { level: 1, name: 'What do you need to buy?' }).waitFor()
    await shot(page, 'start-3-first-list', 'whole')
    await go(page, '/pantry')
    await shot(page, 'pantry-empty', 'whole')
    await press(page, 'Add Fridge')
    await press(page, 'Add Larder')
    await page.waitForTimeout(500)
    await shot(page, 'pantry-empty-places-added', 'whole')
    await go(page, '/household')
    await shot(page, 'household-new', 'whole')
    await go(page, '/')
    await page.getByLabel('Name of the list').fill('Weekly shopping')
    await press(page, 'Make the list')
    await page.getByRole('heading', { level: 1, name: 'Weekly shopping' }).waitFor()
    await shot(page, 'list-new')
    await go(page, '/')
    await shot(page, 'start-4-home', 'whole')
  }, page)
  server.stop()
}

export const tourRest = async () => {
  const server = await startServer({ seeded: true, byggvir: true })
  const { page } = await open(server, 'elin')
  const maja = (await open(server, 'maja')).page
  await page.goto('/')
  await maja.goto('/')

  await step('household', async () => {
    await go(page, '/household')
    await shot(page, 'household', 'whole')
    await go(maja, '/household')
    await shot(maja, 'household-as-member', 'whole')
    await untilStill(page)
    await card(page, 'People').getByRole('button').filter({ hasText: 'Maja Ek' }).click()
    await shot(page, 'household-person', 'whole')
    await inDialog(page, 'Remove from the household').click()
    await shot(page, 'household-person-remove')
    await closeDialog(page)
    await untilStill(page)
    await press(page, 'Leave the household')
    await shot(page, 'household-leave')
    await closeDialog(page)
    await press(page, 'Invite to the household')
    await shot(page, 'household-invite', 'whole')
    await inDialog(page, 'Make a link').click()
    await page.waitForTimeout(400)
    await shot(page, 'household-invite-link', 'whole')
    await closeDialog(page)
    await press(page, 'Add place')
    await shot(page, 'household-place-new')
    await closeDialog(page)
    await press(page, 'Larder')
    await shot(page, 'household-place', 'whole')
    await closeDialog(page)
    await press(page, 'Dry goods')
    await shot(page, 'household-section', 'whole')
    await closeDialog(page)
    await card(page, 'Always at home').getByRole('button', { name: 'Add', exact: true }).click()
    await shot(page, 'household-always-at-home')
    await closeDialog(page)
  }, page)

  await step('invitations', async () => {
    const household_id = await householdId(page)
    const ids = await lists(page)
    const links = {
      household: textIn(await answerOf(page, 'POST', '/api/invites', { to: 'household', household_id }), 'url'),
      list: textIn(await answerOf(page, 'POST', '/api/invites', { to: 'list', list_id: ids['New Year dinner'] }), 'url'),
      server: textIn(await answerOf(page, 'POST', '/api/invites', { to: 'server' }), 'url'),
    }
    const stranger = (await open(server)).page
    await go(stranger, links.household)
    await shot(stranger, 'join-household', 'whole')
    await stranger.goto('about:blank')
    await go(stranger, links.list)
    await shot(stranger, 'join-list', 'whole')
    await stranger.goto('about:blank')
    await go(stranger, links.server)
    await shot(stranger, 'join-server', 'whole')
    await stranger.goto('about:blank')
    const gone: any = await answerOf(page, 'POST', '/api/invites', { to: 'server' })
    await answerOf(page, 'DELETE', `/api/invites/${gone.invite.id}`)
    await stranger.goto(gone.url)
    await shot(stranger, 'join-gone')
    const nils = (await open(server, 'nils')).page
    await go(nils, links.household)
    await shot(nils, 'join-signed-in', 'whole')
  }, page)

  await step('signed out', async () => {
    const elins = (await users(page)).find(({ name }) => name === 'Elin Ek')?.id
    const stranger = (await open(server)).page
    await go(stranger, '/sign-in')
    await shot(stranger, 'sign-in', 'whole')
    await page.request.fetch('/api/server/settings-and-secrets', {
      method: 'PUT',
      data: {
        settings: {
          google_client_id: 'made-up',
          google_on: true,
          oidc_name: 'Ekbacken ID',
          oidc_address: 'https://id.example.org',
          oidc_client_id: 'grotti',
          oidc_on: true,
          run_by: 'Elin Ek',
          contact_email: 'elin@example.org',
        },
        secrets: { google_client_secret: 'made-up', oidc_client_secret: 'made-up' },
      },
    }).then(async (answer) => console.info('settings', answer.status(), answer.ok() ? '' : await answer.text()))
    await go(stranger, '/sign-in')
    await shot(stranger, 'sign-in-services', 'whole')
    const link = textIn(await answerOf(page, 'POST', `/api/server/users/${elins}/sign-in-link`, {}), 'url')
    await go(stranger, link)
    await shot(stranger, 'sign-in-link', 'whole')
    await go(stranger, '/app')
    await shot(stranger, 'app-page', 'whole')
    await go(stranger, '/app/link#code')
    await shot(stranger, 'app-link', 'whole')
    await go(stranger, '/app/byggvir#state=made-up&code=made-up')
    await shot(stranger, 'app-byggvir', 'whole')
    await go(stranger, '/privacy')
    await shot(stranger, 'privacy', 'whole')
    await go(stranger, '/terms')
    await shot(stranger, 'terms', 'whole')
    await go(stranger, '/setup')
    await shot(stranger, 'recover', 'whole')
  }, page)

  await step('server', async () => {
    await go(page, '/server')
    await shot(page, 'server-users', 'whole')
    await page.locator('.users').getByRole('button', { name: 'Olle Ek' }).click()
    await shot(page, 'server-user', 'whole')
    await inDialog(page, 'Make a sign-in link').click()
    await page.waitForTimeout(400)
    await shot(page, 'server-user-sign-in-link', 'whole')
    await inDialog(page, 'Pause').click()
    await shot(page, 'server-user-pause')
    await closeDialog(page)
    await press(page, 'Invite a user')
    await shot(page, 'server-invite', 'whole')
    await closeDialog(page)
    await go(page, '/server/settings')
    await shot(page, 'server-settings', 'whole')
    const google = page.getByRole('listitem').filter({ hasText: 'Google' })
    await google.getByRole('button', { name: 'Change' }).click()
    await shot(page, 'server-settings-google', 'whole')
    await closeDialog(page)
    await page.getByRole('listitem').filter({ hasText: 'Ekbacken ID' }).getByRole('button', { name: 'Change' }).click()
    await shot(page, 'server-settings-oidc', 'whole')
    await closeDialog(page)
  }, page)

  await step('account', async () => {
    await go(page, '/account')
    await page.getByLabel('Address of your Byggvir').fill(server.recipes)
    await untilStill(page)
    await press(page, 'Continue to Byggvir')
    await page.locator('.source').waitFor()
    await go(page, '/account')
    await shot(page, 'account', 'whole')
    await untilStill(page)
    await press(page, 'Show the code')
    await page.locator('.qr').first().waitFor()
    await page.locator('.qr').first().scrollIntoViewIfNeeded()
    await shot(page, 'account-phone-code')
    await press(page, 'Add a passkey here')
    await shot(page, 'account-passkey-new')
    await closeDialog(page)
    await untilStill(page)
    await press(page, 'Add a passkey here')
    await page.waitForTimeout(500)
    await page.getByRole('dialog').getByRole('button').filter({ hasText: /passkey/i }).last().click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await untilStill(page)
    await page.getByRole('button', { name: /^Remove / }).filter({ visible: true }).first().click()
    await shot(page, 'account-way-remove')
    await closeDialog(page)
    await go(page, '/account/apps/new')
    await shot(page, 'account-new-key', 'whole')
    await page.getByLabel('Name', { exact: false }).first().fill('Home Assistant')
    await press(page, 'Make the key')
    await page.getByRole('heading', { level: 1, name: 'The key is made' }).or(page.getByRole('heading', { name: 'Home Assistant' })).first().waitFor()
    await shot(page, 'account-key-made', 'whole')
    await go(page, '/account')
    await page.getByRole('link', { name: 'Change Home Assistant' }).click()
    await page.getByRole('heading', { level: 1, name: 'Home Assistant' }).waitFor()
    await shot(page, 'account-app-change', 'whole')
    await go(page, '/account')
    await page.getByRole('button', { name: 'Remove Home Assistant' }).click()
    await shot(page, 'account-app-remove')
  }, page)

  await step('letting an app in', async () => {
    const backTo = `${server.base}/changelog`
    const registering = { client_name: 'Byggvir', redirect_uris: [backTo] }
    const client_id = textIn(await answerOf(page, 'POST', '/oauth/register', registering), 'client_id')
    const asked = {
      response_type: 'code',
      redirect_uri: backTo,
      state: 'a',
      code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      code_challenge_method: 'S256',
    }
    await go(page, `/oauth/authorize?${new URLSearchParams({ ...asked, client_id, scope: 'lists:read lists:add' })}`)
    await shot(page, 'connect-app', 'whole')
    await go(
      page,
      `/oauth/authorize?${new URLSearchParams({ ...asked, client_id: 'grotti-android', redirect_uri: 'io.github.fiddur.grotti:/signed-in', device_name: 'Pixel 8' })}`,
    )
    await shot(page, 'connect-phone', 'whole')
  }, page)

  await step('the rest', async () => {
    await go(page, '/changelog')
    await shot(page, 'changelog', 'whole')
    await go(page, '/nowhere')
    await shot(page, 'not-found')
    await go(page, '/')
    await page.locator('.switcher .chosen').click()
    await press(page, 'Use an invitation')
    await shot(page, 'household-use-invitation')
    await closeDialog(page)
    await go(page, '/')
    await page.locator('.switcher .chosen').click()
    await page.getByRole('button', { name: /Summer cabin/ }).first().click()
    await page.waitForTimeout(400)
    await shot(page, 'lists-home-other-household', 'whole')
  }, page)
  server.stop()
}

export const tourIca = async () => {
  const server = await startServer({ seeded: true, byggvir: false })
  const { page } = await open(server, 'elin')
  const maja = (await open(server, 'maja')).page
  await page.goto('/')
  const weekly = (await lists(page))['Weekly shop'] ?? ''
  const at_weekly = `/lists/${weekly}`
  const signIn = async (password: string) => {
    await page.getByLabel('Personnummer').fill('199001019802')
    await page.getByLabel('ICA password').fill(password)
    await inDialog(page, 'Sign in to ICA').click()
  }
  const closeIca = async () => {
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  }

  await step('ica', async () => {
    await go(page, '/server/settings')
    await page.getByRole('switch', { name: 'Let users link lists to ICA' }).click()
    await page.getByRole('switch', { name: 'Let users link lists to ICA', checked: true }).waitFor()
    await go(page, at_weekly)
    await press(page, say('list_menu'))
    await shot(page, 'ica-1-menu', 'whole')
    await closeDialog(page)
    await menu(page, 'ICA')
    await page.getByLabel('Personnummer').waitFor()
    await shot(page, 'ica-2-sign-in', 'whole')
    await signIn('wrong')
    await page.getByText('ICA did not take that personnummer and password.').waitFor()
    await shot(page, 'ica-3-wrong', 'whole')
    await signIn('Långt lösenord 7')
    await page.getByRole('radio', { name: /Handla/ }).check()
    await shot(page, 'ica-4-pick', 'whole')
    await inDialog(page, 'Link the lists').click()
    await page.getByRole('heading', { name: 'Goes with Handla in ICA' }).waitFor()
    await shot(page, 'ica-5-linked', 'whole')
    await closeIca()
    await page.waitForTimeout(isPhone ? 4000 : 0)
    if (!isPhone) await page.getByRole('button', { name: 'In step with ICA' }).waitFor()
    await page.waitForTimeout(3000)
    await go(page, at_weekly)
    await untilStill(page)
    await shot(page, 'ica-6-list', 'whole')
    await answerOf(page, 'PATCH', `/api/lists/${weekly}`, { lang: 'sv' })
    await go(page, at_weekly)
    await page.getByLabel('Add to the list', { exact: true }).click()
    await page.getByLabel('Add to the list', { exact: true }).fill('spri')
    await page.waitForTimeout(1500)
    await shot(page, 'ica-7-goods')
    await answerOf(page, 'PATCH', `/api/lists/${weekly}`, { lang: 'en' })
    await go(page, at_weekly)
    await menu(page, 'ICA')
    await page.waitForTimeout(600)
    await shot(page, 'ica-8-not-known', 'whole')
    await closeIca()
    await go(page, '/account')
    await card(page, 'ICA').scrollIntoViewIfNeeded()
    await shot(page, 'ica-account')
    await fetch(`${server.ica}/sign-out`)
    await go(page, at_weekly)
    await page.getByText('ICA wants you to sign in again').first().waitFor({ timeout: 60_000 })
    await go(page, at_weekly)
    await shot(page, 'ica-9-again', 'whole')
    await go(maja, at_weekly)
    await shot(maja, 'ica-9-again-for-others')
    await go(page, '/')
    await shot(page, 'ica-9-again-home')
  }, page)
  void button
  void isPhone
  server.stop()
}
