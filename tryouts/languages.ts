import type { BrowserContext, Page } from 'playwright-core'

type Ok = (held: boolean, what: string) => void

interface Opened {
  context: BrowserContext
  page: Page
  problems: string[]
}

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name }).waitFor()

const choose = (page: Page, label: string, language: string) =>
  page.getByLabel(label, { exact: true }).selectOption({ label: language })

const isChosen = (page: Page, label: string, language: string) =>
  page
    .getByLabel(label, { exact: true })
    .locator('option:checked', { hasText: language })
    .waitFor({ state: 'attached' })

const seeSwedish = async (ok: Ok, open: () => Promise<Opened>) => {
  const { context, page, problems } = await open()
  await page.goto('/sign-in')
  await heading(page, /^Logga in på/)
  ok(
    (await page.evaluate(() => document.documentElement.lang)) === 'sv',
    'someone new meets the server’s default language',
  )
  await choose(page, 'Språk', 'English')
  await heading(page, /^Sign in to/)
  await page.getByRole('link', { name: 'Privacy', exact: true }).click()
  await heading(page, 'Privacy')
  await page.reload()
  await heading(page, 'Privacy')
  ok(true, 'someone who has not signed in can choose another language, and keeps it')
  ok(problems.length === 0, `no problems when choosing a language ${problems.join(' | ')}`)
  await context.close()
}

export const chooseLanguages = async (ok: Ok, open: () => Promise<Opened>, page: Page) => {
  await page.goto('/server/settings')
  await choose(page, 'Default language', 'Svenska')
  await isChosen(page, 'Default language', 'Svenska')
  await page.goto('/account')
  await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor()
  ok(true, 'the server’s default language leaves those who have chosen one alone')
  await seeSwedish(ok, open)

  await choose(page, 'Language', 'The server’s language (Svenska)')
  await page.getByRole('button', { name: 'Logga ut', exact: true }).click()
  await heading(page, /^Logga in på/)
  ok(true, 'someone who has not chosen a language gets the server’s')
  await choose(page, 'Språk', 'English')
  await page.getByRole('button', { name: 'Sign in with a passkey', exact: true }).click()
  await page.getByRole('link', { name: 'Household', exact: true }).waitFor()
  await page.goto('/account')
  await isChosen(page, 'Language', 'English')
  ok(true, 'a language chosen when signing in is kept on the account')

  await page.goto('/server/settings')
  await choose(page, 'Default language', 'The device’s language')
  await isChosen(page, 'Default language', 'The device’s language')
}
