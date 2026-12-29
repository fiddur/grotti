import type { BrowserContext, Page } from 'playwright-core'

import { sayIn } from '@grotti/shared'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

import { answerOf } from './asking.ts'
import { weak } from './contrast.ts'

export const say = sayIn('en')
const here = import.meta.dirname
const asked = process.argv[2] ?? 'phone'
export const look: string = asked === 'wide' ? 'wide' : 'phone'
const tones = ['light', 'dark'] as const
export const shots = path.join(process.env['SHOTS'] ?? '/tmp/w8/shots', asked)
mkdirSync(shots, { recursive: true })

const base_port = 4000 + (asked === "wide" ? 500 : asked === "narrow" ? 1000 : asked === "middle" ? 1500 : 0) + (process.argv[3] ?? "").length * 20
const taken = { ports: 0 }
export const nextPort = () => {
  taken.ports += 1
  return base_port + taken.ports
}
const children: ReturnType<typeof spawn>[] = []
export const stopAll = () => children.forEach((child) => child.kill())

const until = async (what: string, check: () => Promise<boolean> | boolean) => {
  const deadline = Date.now() + 30_000
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Gave up: ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
}

const quiet: NodeJS.ProcessEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/proxy/i.test(name)),
)

const start = async (file: string, env: NodeJS.ProcessEnv, url: string) => {
  const said = { text: '' }
  const child = spawn('node', [path.join(here, file)], { env: { ...quiet, ...env }, stdio: 'pipe' })
  children.push(child)
  child.stdout.on('data', (data) => (said.text += String(data)))
  child.stderr.on('data', (data) => (said.text += String(data)))
  await until(`${file} at ${url}`, () =>
    fetch(url).then(
      () => true,
      () => false,
    ),
  )
  return { said, stop: () => child.kill() }
}

export interface Server {
  base: string
  ica: string
  code: () => string
  cookies: Record<string, string>
  data: string
  stop: () => void
  recipes: string
}

const app = { APK_FILE: '/tmp/w8/app.apk', APK_ID: 'io.github.fiddur.grotti.develop' }

const DAY = 86_400_000

const haveBought = (file: string) => {
  const db = new DatabaseSync(file)
  const list = db.prepare("select id, household_id from list where name = 'Weekly shop'").get()
  const elin = db.prepare("select id from account where name = 'Elin Ek'").get()
  for (const [name, every, times] of [
    ['Milk', 4, 9],
    ['Bread', 5, 6],
    ['Eggs', 7, 5],
    ['Bananas', 7, 4],
    ['Yoghurt', 7, 4],
    ['Coffee', 14, 3],
    ['Butter', 14, 3],
    ['Cheese', 21, 2],
  ] as const) {
    const thing = db.prepare('select id from thing where name = ? and household_id = ?').get(name, list?.['household_id'] ?? null)
    for (let at = 0; at < times; at += 1) {
      db.prepare(
        'insert into bought (id, list_id, household_id, account_id, thing_id, name, name_key, at) values (?,?,?,?,?,?,?,?)',
      ).run(
        crypto.randomUUID(),
        list?.['id'] ?? null,
        list?.['household_id'] ?? null,
        elin?.['id'] ?? null,
        thing?.['id'] ?? null,
        name,
        name.toLowerCase(),
        new Date(Date.now() - (at * every + 3) * DAY).toISOString(),
      )
    }
  }
  if (process.env["LANGUAGE_"] !== "sv") db.prepare("update account set lang = 'en', own_lang = 'en'").run()
  db.close()
}

export const startServer = async ({ seeded, byggvir }: { seeded: boolean; byggvir: boolean }): Promise<Server> => {
  const data = mkdtempSync(path.join(tmpdir(), 'tour-'))
  const [port, ica_port, byggvir_port] = [nextPort(), nextPort(), nextPort()]
  const base = `http://localhost:${port}`
  const recipes = `http://localhost:${byggvir_port}`
  const cookies: Record<string, string> = {}
  if (seeded) {
    const said = execFileSync('node', [path.join(here, 'seed.ts'), data], {
      encoding: 'utf8',
      env: { ...quiet, ADDRESS: base, INIT_CWD: '/', ...(byggvir ? { BYGGVIR: recipes } : {}) },
    })
    for (const [, who = '', token = ''] of said.matchAll(/^(\w+) +grotti_session=(\S+)$/gm)) cookies[who] = token
    haveBought(path.join(data, 'grotti.sqlite'))
  }
  if (byggvir) await start('made-up-byggvir.ts', { BYGGVIR: recipes, ADDRESS: base }, recipes)
  const { said, stop } = await start(
    'with-made-up-ica.ts',
    { DATA_DIR: data, PORT: String(port), ICA_PORT: String(ica_port), ...app },
    base,
  )
  return {
    base,
    ica: `http://localhost:${ica_port}`,
    code: () => /[0-9A-Z]{4}-[0-9A-Z]{4}/.exec(said.text)?.[0] ?? '',
    cookies,
    data,
    stop,
    recipes,
  }
}

const inAndroid =
  'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
export const viewport = { wide: { width: 1280, height: 800 }, middle: { width: 800, height: 1000 }, narrow: { width: 320, height: 640 } }[asked] ?? { width: 390, height: 844 }

export const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server'] })

export const open = async (server: Server, who?: string): Promise<{ page: Page; context: BrowserContext }> => {
  const context = await browser.newContext({
    baseURL: server.base,
    colorScheme: 'dark',
    locale: 'en-GB',
    timezoneId: 'Europe/Stockholm',
    viewport,
    deviceScaleFactor: Number(process.env['SCALE'] ?? 1),
    ...(look === 'phone' ? { userAgent: inAndroid, hasTouch: true, isMobile: true } : {}),
  })
  context.setDefaultTimeout(12_000)
  const token = who === undefined ? undefined : server.cookies[who]
  if (token !== undefined) await context.addCookies([{ name: 'grotti_session', value: token, url: server.base }])
  const page = await context.newPage()
  const devtools = await context.newCDPSession(page)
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
  return { page, context }
}

export const settle = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready)
  await page.locator('h1, h2').filter({ visible: true }).first().waitFor()
  await page.getByText(/^Loading …$/).waitFor({ state: 'detached' })
  await page.waitForTimeout(450)
}

const taken_shots: string[] = []

export const shot = async (page: Page, name: string, how: 'screen' | 'whole' = 'screen') => {
  await settle(page)
  const file = path.join(shots, `${name}.png`)
  await page.mouse.move(0, 0)
  await page.waitForTimeout(120)
  if (taken_shots.includes(name)) throw new Error(`${name} is taken twice`)
  taken_shots.push(name)
  const whole_height = how === 'whole' ? await page.evaluate(() => {
      const dialog = document.querySelector<HTMLElement>('dialog[open]')
      if (dialog === null) return document.documentElement.scrollHeight
      const hidden = [dialog, ...dialog.querySelectorAll<HTMLElement>('*')].reduce((most, one) => {
        const { overflowY } = getComputedStyle(one)
        return ['auto', 'scroll'].includes(overflowY) ? Math.max(most, one.scrollHeight - one.clientHeight) : most
      }, 0)
      return hidden === 0 ? innerHeight : innerHeight + Math.ceil(hidden * 1.15) + 40
    }) : 0
  for (const tone of tones) {
    await page.emulateMedia({ colorScheme: tone })
    await page.waitForTimeout(250)
    await page.screenshot({ path: file.replace('.png', `.${tone}.png`) })
    for (const one of await weak(page)) console.info(`WEAK ${asked} ${tone} ${name}: ${one}`)
  }
  if (whole_height > viewport.height + 4) {
    await page.setViewportSize({ ...viewport, height: whole_height })
    for (const tone of tones) {
      await page.emulateMedia({ colorScheme: tone })
      await page.waitForTimeout(250)
      await page.screenshot({ path: file.replace('.png', `.whole.${tone}.png`) })
    }
    await page.setViewportSize(viewport)
    await page.waitForTimeout(150)
  }
  console.info(`shot ${name}`)
}

export const failures: string[] = []

export const step = async (what: string, act: () => Promise<unknown>, page?: Page) => {
  try {
    await act()
  } catch (failure) {
    const text = failure instanceof Error ? failure.message.split('\n').slice(0, 6).join(' | ') : String(failure)
    failures.push(`${what}: ${text}`)
    console.error(`FAILED ${what}: ${text}`)
    if (page !== undefined && !page.isClosed()) {
      await page.screenshot({ path: path.join(shots, `failed-${what.replaceAll(/\W+/g, '-')}.png`) }).catch(() => undefined)
    }
  }
}

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) }).filter({ visible: true }).first()

export const press = (page: Page, name: string | RegExp) => button(page, name).click()

export const inDialog = (page: Page, name: string | RegExp) =>
  page.getByRole('dialog').getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) }).first()

export const closeDialog = async (page: Page) => {
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
}

export const go = async (page: Page, url: string) => {
  await page.goto(url)
  await settle(page)
}

export const lists = async (page: Page): Promise<Record<string, string>> => {
  const answer: any = await answerOf(page, 'GET', '/api/lists')
  return Object.fromEntries(answer.lists.map((one: any) => [one.name, one.id]))
}

export const itemId = async (page: Page, list_id: string, name: string): Promise<string> => {
  const answer: any = await answerOf(page, 'GET', `/api/lists/${list_id}`)
  return answer.items.find((one: any) => one.name === name)?.id ?? ''
}
