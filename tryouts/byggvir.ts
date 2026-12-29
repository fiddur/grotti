import type { Page } from 'playwright-core'

import { requestFor, showQuantity } from '@grotti/shared'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { answerOf, textIn } from './asking.ts'
import { untilStill } from './shopping.ts'
import { heading, looks, ok, openBrowser, press, pressStill, walking, write } from './walk.ts'

const asked_for = process.argv.at(2)
if (asked_for === undefined) {
  throw new Error('Usage: pnpm tryout:byggvir <image, or folder with the source of Byggvir>')
}

const source_folder = path.resolve(process.env.INIT_CWD ?? '.', asked_for)
const byggvir = existsSync(source_folder) ? source_folder : asked_for

const root = path.join(import.meta.dirname, '..')
const folder = mkdtempSync(path.join(tmpdir(), 'grotti-byggvir-'))
const shots = process.env.SHOTS ?? path.join(root, 'shots')
const container = `byggvir-tryout-${randomBytes(4).toString('hex')}`
const setup_token = randomBytes(24).toString('base64url')
const stops: (() => void)[] = []

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const held = server.address()
      server.close(() =>
        held === null || typeof held === 'string' ? reject(new Error('No port')) : resolve(held.port),
      )
    })
  })

const startNode = (source: string, env: Record<string, string>) => {
  const running = spawn(process.execPath, ['src/server.ts'], {
    cwd: path.join(source, 'apps', 'backend'),
    env: { ...process.env, ...env },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  stops.push(() => running.kill())
}

const startByggvir = (port: number, address: string) => {
  const env = { PUBLIC_URL: address, SETUP_TOKEN: setup_token }
  if (existsSync(byggvir)) {
    startNode(byggvir, { ...env, PORT: String(port), DATA_DIR: path.join(folder, 'byggvir') })

    return
  }
  const given = Object.entries(env).flatMap(([name, value]) => ['--env', `${name}=${value}`])
  const published = `127.0.0.1:${port}:3000`
  execFileSync('docker', [
    'run',
    '--detach',
    '--rm',
    '--name',
    container,
    '--publish',
    published,
    ...given,
    byggvir,
  ])
  stops.push(() => execFileSync('docker', ['stop', container]))
}

const startGrotti = (port: number, address: string): string => {
  const data = path.join(folder, 'grotti')
  mkdirSync(data)
  const said = execFileSync(process.execPath, [path.join(root, 'tryouts', 'seed.ts'), data], {
    encoding: 'utf8',
    env: { ...process.env, ADDRESS: address },
  })
  const token = /elin\s+grotti_session=(\S+)/.exec(said)?.[1]
  if (token === undefined) throw new Error(`No cookie for Elin in: ${said}`)
  startNode(root, { PORT: String(port), DATA_DIR: data })

  return token
}

const untilAnswers = async (address: string) => {
  const deadline = Date.now() + 60_000
  for (;;) {
    const answered = await fetch(`${address}/api/health`).then(
      (answer) => answer.ok,
      () => false,
    )
    if (answered) return
    if (Date.now() > deadline) throw new Error(`Tryout failed: ${address} did not start`)
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}

const row = (text: string, amount: number | null, unit: string | null, food: string, note?: string) => ({
  text,
  amount,
  unit,
  food,
  note: note ?? null,
})

const porridge = {
  title: 'Risgrynsgröt i slökokare',
  servings: 4,
  servings_text: 'portioner',
  is_public: false,
  categories: ['Jul'],
  ingredients: [
    { text: 'Gröten', is_header: true },
    row('3 dl rundkornigt ris (grötris)', 3, 'dl', 'rundkornigt ris', 'grötris'),
    row('1 l mjölk', 1, 'l', 'mjölk'),
    row('6 dl vatten', 6, 'dl', 'vatten'),
    row('1 krm salt', 1, 'krm', 'salt'),
    row('1 kanelstång', 1, null, 'kanelstänger'),
  ],
}

const scones = {
  title: 'Glutenfria mandelscones',
  servings: 4,
  servings_text: 'bitar',
  is_public: true,
  categories: ['Bröd', 'Frukost'],
  ingredients: [
    row('2 ägg', 2, null, 'ägg'),
    row('1 msk fiberhusk', 1, 'msk', 'fiberhusk'),
    row('200 g mandelmjöl', 200, 'g', 'mandelmjöl'),
    row('1 tsk bakpulver', 1, 'tsk', 'bakpulver'),
    row('1 krm vaniljpulver', 1, 'krm', 'vaniljpulver'),
    row('2 msk skirat smör', 2, 'msk', 'skirat smör'),
    row('1 krm salt', 1, 'krm', 'salt'),
    row('1 msk rapsolja', 1, 'msk', 'rapsolja'),
  ],
}

const writeRecipes = async (page: Page, address: string) => {
  await page.goto(`${address}/app/join?token=${setup_token}`)
  await page.getByLabel(/^(Your name|Ditt namn)$/).fill('Elin Ek')
  await page.locator('input[type=checkbox]').uncheck()
  await page.getByRole('button', { name: /passkey/i }).click()
  await page.getByRole('link', { name: /^(New recipe|Nytt recept)$/ }).waitFor()
  for (const recipe of [porridge, scones]) {
    const answer = await page.request.post(`${address}/api/recipes`, {
      data: recipe,
      headers: { origin: address },
    })
    if (!answer.ok()) throw new Error(`Byggvir answered ${answer.status()}: ${await answer.text()}`)
  }
  ok(true, 'Byggvir has a private recipe and a public one')
}

const connect = async (page: Page, address: string) => {
  await page.goto('/account')
  await write(page, 'Address of your Byggvir', address)
  await pressStill(page, 'Continue to Byggvir')
  await page.getByText('This server may not connect that address.').waitFor()
  ok(true, 'an address on the own network has to be listed first')

  await page.goto('/server/settings')
  await write(page, 'Add an address', address)
  await page
    .locator('form', { has: page.getByLabel('Add an address') })
    .getByRole('button')
    .click()
  await page.getByRole('button', { name: `Remove ${address}` }).waitFor()

  for (const { answer, said } of [
    { answer: 'deny', said: 'You said no in Byggvir, so nothing was connected.' },
    { answer: 'allow', said: 'Byggvir is connected.' },
  ]) {
    await page.goto('/account')
    await write(page, 'Address of your Byggvir', address)
    await pressStill(page, 'Continue to Byggvir')
    await page.locator(`button[value=${answer}]`).click()
    await page.getByText(said).waitFor()
    ok(true, `after "${answer}" in Byggvir: ${said}`)
  }
}

const milkFor = async (page: Page, list_id: string) => {
  const { method, url } = requestFor('get_list', { list_id })
  const answer: unknown = await answerOf(page, method, url)
  const items =
    typeof answer === 'object' && answer !== null && 'items' in answer && Array.isArray(answer.items)
      ? answer.items
      : []
  const [milk] = items
  ok(items.length === 1 && textIn(milk, 'name') === 'Mjölk', 'only the milk is on the list')
  const [part] = milk.parts
  ok(
    milk.parts.length === 1 && showQuantity(part, { lang: 'sv', measures: 'kitchen' }) === '7 dl',
    'it is the 7 dl that are short',
  )
  ok(textIn(part, 'label') === porridge.title, 'it says which recipe it is for')
}

const shop = async (page: Page) => {
  await page.goto('/recipes')
  await page.getByLabel('Find a recipe').fill('mjölk')
  await page.getByRole('link', { name: /Glutenfria mandelscones/ }).waitFor({ state: 'detached' })
  await page.getByRole('link', { name: /Risgrynsgröt i slökokare.*Private/ }).click()
  await page.getByText('Short by 7 dl, 3 dl in Kylskåpet').waitFor()
  ok(true, 'Grotti reads the private recipe and knows that 7 dl of milk are short')
  ok(
    (await page.getByRole('checkbox', { checked: true }).count()) === 1,
    'only what is short is ticked from the start',
  )
  const adding = page.locator('.add-to button[type=submit]')
  const topOfAdding = async () => (await adding.boundingBox())?.y ?? 0
  await adding.scrollIntoViewIfNeeded()
  const first = await topOfAdding()
  await page.getByLabel('Put them on').focus()
  await page.getByLabel('Put them on').selectOption({ label: 'New list' })
  await page.getByLabel('Name of the new list').waitFor()
  ok(
    Math.abs((await topOfAdding()) - first) < 2,
    `the button stays when another list is chosen (${first}, ${await topOfAdding()})`,
  )
  await write(page, 'Name of the new list', 'Till gröten')
  const groups = await page.locator('.ingredients h3').allTextContents()
  ok(groups.join() === 'Short,You have these', `what is short comes first (${groups.join()})`)
  await untilStill(page)
  const before = await topOfAdding()
  await press(page, 'Add 1 thing')
  await page.getByText('1 thing is now on Till gröten.').waitFor()
  const [strip, after] = [await page.locator('.added').boundingBox(), await topOfAdding()]
  ok(
    strip !== null && strip.y >= 0 && strip.y + strip.height <= after,
    'it says what was added above the button, where it shows',
  )
  ok(Math.abs(after - before) < 2, `the button stays under the finger (${before}, ${after})`)
  const link = await page.getByRole('link', { name: 'Open the list' }).getAttribute('href')
  await milkFor(page, link?.split('/').at(-1) ?? '')
}

const rememberName = async (page: Page) => {
  await page.goto('/recipes')
  await page.getByRole('link', { name: /Glutenfria mandelscones/ }).click()
  await page.getByText('Short by 100 g, 100 g in Skafferiet').waitFor()
  await pressStill(page, 'We have skirat smör')
  await page.getByRole('dialog').getByLabel('Find in the pantry').fill('smör')
  await page.getByRole('dialog').getByRole('button', { name: 'Smör', exact: true }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'We have skirat smör' }).waitFor({ state: 'detached' })
  ok(
    await page
      .getByRole('checkbox', { name: /skirat smör/ })
      .evaluate((box) => box === document.activeElement),
    'the keyboard is still at that ingredient',
  )
  ok(true, 'someone says what an ingredient is at home, and Grotti remembers it')
}

const takeBack = async (page: Page, address: string) => {
  await page.goto('/account')
  await pressStill(page, `Disconnect ${address}`)
  await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click()
  await page.getByRole('button', { name: `Disconnect ${address}` }).waitFor({ state: 'detached' })
  await page.goto('/recipes')
  await page.getByRole('link', { name: 'Connect Byggvir' }).waitFor()
  ok(true, 'a disconnected Byggvir is gone')
}

const browser = await openBrowser()
try {
  const [byggvirPort, grottiPort] = [await freePort(), await freePort()]
  const there = `http://localhost:${byggvirPort}`
  const base = `http://localhost:${grottiPort}`
  startByggvir(byggvirPort, there)
  const token = startGrotti(grottiPort, base)
  await Promise.all([untilAnswers(there), untilAnswers(base)])

  mkdirSync(shots, { recursive: true })
  const { shoot, open, openWithPasskeys } = walking(browser, { base, shots })
  const [first] = looks
  const { context, page } = await openWithPasskeys(first)
  await context.addCookies([{ name: 'grotti_session', value: token, url: base }])
  await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })
  await page.goto('/recipes')
  await heading(page, 'Recipes')
  await page.getByRole('link', { name: 'Connect Byggvir' }).waitFor()
  await writeRecipes(page, there)
  await connect(page, there)
  await shop(page)

  const state = await context.storageState()
  for (const look of looks) {
    await answerOf(page, 'PATCH', '/api/me', { lang: look.locale === 'sv-SE' ? 'sv' : 'en' })
    const own = await open(look, state)
    await own.page.goto('/recipes')
    await own.page.getByRole('link', { name: /Glutenfria mandelscones/ }).waitFor()
    await shoot(own.page, 'recipes', look, { whole: true })
    await own.page.getByRole('link', { name: /Glutenfria mandelscones/ }).click()
    await own.page.locator('.ingredients .status').first().waitFor()
    await shoot(own.page, 'recipe', look, { whole: true })
    await untilStill(own.page)
    await own.page.locator('.ingredients li button').last().click()
    await own.page.getByRole('dialog').getByRole('button', { name: 'Smör', exact: true }).waitFor()
    await shoot(own.page, 'recipe-have-it', look)
    await own.page.goto('/account')
    await own.page.locator('.source').waitFor()
    await shoot(own.page, 'account-byggvir', look, { whole: true })
    await own.page.goto('/server/settings')
    await own.page.getByRole('heading', { name: 'Byggvir' }).waitFor()
    await shoot(own.page, 'settings-byggvir', look, { whole: true })
    ok(own.problems.length === 0, `${look.look}: recipes ${own.problems.join(' | ')}`)
    await own.context.close()
  }
  await answerOf(page, 'PATCH', '/api/me', { lang: 'en' })

  await rememberName(page)
  await takeBack(page, there)
} finally {
  await browser.close()
  for (const stop of stops) stop()
  rmSync(folder, { recursive: true, force: true })
}
