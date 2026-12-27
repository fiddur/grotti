import type { Page } from 'playwright-core'

import { VersionInfoSchema } from '@grotti/shared/schemas'
import { execFileSync, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import path from 'node:path'
import { chromium } from 'playwright-core'

const image = process.argv[2]
if (image === undefined) throw new Error('Usage: pnpm tryout <image>')

const shots = process.env.SHOTS ?? path.join(import.meta.dirname, '..', 'shots')
const name = `grotti-tryout-${randomBytes(4).toString('hex')}`
const expectedVersion: unknown = createRequire(import.meta.url)('../package.json').version

const docker = (...args: string[]) =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

const logs = () => {
  const { stdout, stderr } = spawnSync('docker', ['logs', name], { encoding: 'utf8' })

  return `${stdout}${stderr}`
}

const ok = (held: boolean, what: string) => {
  if (!held) throw new Error(`Tryout failed: ${what}`)
  console.info(`ok  ${what}`)
}

const until = async (what: string, check: () => boolean) => {
  const deadline = Date.now() + 60_000
  while (!check()) {
    if (docker('inspect', '-f', '{{.State.Status}}', name) === 'exited') {
      throw new Error(`Tryout failed: the container stopped before ${what}`)
    }
    if (Date.now() > deadline) throw new Error(`Tryout failed: gave up waiting until ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  console.info(`ok  ${what}`)
}

const healthy = () => docker('inspect', '-f', '{{.State.Health.Status}}', name) === 'healthy'

const setupCodes = () =>
  [...logs().matchAll(/Setup code: ([0-9A-Z]{4}-[0-9A-Z]{4})/g)].map((found) => found[1])

const address = () => `http://${docker('port', name, '3000/tcp').split('\n')[0]}`

const leaveRequestOpen = (base: string) =>
  new Promise<void>((resolve, reject) => {
    const socket = connect(Number(new URL(base).port), '127.0.0.1', () => {
      socket.write('GET / HTTP/1.1\r\n', () => setTimeout(resolve, 200))
    })
    socket.once('error', reject)
    socket.once('connect', () => socket.removeListener('error', reject).on('error', () => {}))
  })

const overflows = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)

const looks = [
  { look: 'wide-light', locale: 'en-GB', colorScheme: 'light', viewport: { width: 1280, height: 800 } },
  { look: 'wide-dark', locale: 'sv-SE', colorScheme: 'dark', viewport: { width: 1280, height: 800 } },
  { look: 'phone-light', locale: 'sv-SE', colorScheme: 'light', viewport: { width: 390, height: 844 } },
  { look: 'phone-dark', locale: 'en-GB', colorScheme: 'dark', viewport: { width: 390, height: 844 } },
] as const

const words = {
  'sv-SE': {
    start: 'Kvarnen är igång',
    pantry: 'Skafferi',
    news: 'Nyheter',
    lost: 'Sidan finns inte',
    app: 'Grotti för Android',
    download: 'Ladda ner appen',
    scan: 'Skanna koden i appen',
  },
  'en-GB': {
    start: 'The mill is running',
    pantry: 'Pantry',
    news: 'What’s new',
    lost: 'There is no such page',
    app: 'Grotti for Android',
    download: 'Download the app',
    scan: 'Scan the code in the app',
  },
}

const lookAround = async (base: string, carriesApp: boolean) => {
  mkdirSync(shots, { recursive: true })
  const browser = await chromium.launch(
    process.env.CHROMIUM === undefined ? { channel: 'chrome' } : { executablePath: process.env.CHROMIUM },
  )

  try {
    for (const { look, ...settings } of looks) {
      const say = words[settings.locale]
      const context = await browser.newContext({ ...settings, deviceScaleFactor: 2 })
      const page = await context.newPage()
      const problems: string[] = []
      const outside: string[] = []
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(message.text())
      })
      page.on('pageerror', (failure) => problems.push(failure.message))
      page.on('request', (request) => {
        if (!request.url().startsWith(base)) outside.push(request.url())
      })
      const heading = (text: string) => page.getByRole('heading', { level: 1, name: text }).waitFor()
      const shoot = async (what: string) => {
        await page.evaluate(() => document.fonts.ready)
        ok(!(await overflows(page)), `${look}: ${what} fits the window`)
        await page.screenshot({ path: path.join(shots, `${what}-${look}.png`) })
      }

      await page.goto(base)
      await heading(say.start)
      const fonts = await page.evaluate(() =>
        [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family),
      )
      ok(
        ['Figtree', 'Gabarito'].every((font) => fonts.some((family) => family.includes(font))),
        `${look}: both fonts are loaded`,
      )
      await shoot('start')

      await page.getByRole('link', { name: say.pantry }).click()
      await heading(say.pantry)
      ok(
        (await page.locator('nav [aria-current=page]').textContent()) === say.pantry,
        `${look}: the menu shows where you are`,
      )
      await shoot('pantry')
      await page.reload()
      await heading(say.pantry)

      await page.getByRole('link', { name: say.news }).click()
      await heading(say.news)
      await page.locator('.news li').first().waitFor()
      await shoot('changelog')

      await page.goto(`${base}/app`)
      await heading(say.app)
      const download = page.getByRole('link', { name: say.download })
      if (carriesApp) {
        const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
        ok(file.suggestedFilename() === 'grotti.apk', `${look}: the app can be downloaded`)
      } else {
        await page.locator('main .lead').waitFor()
        ok((await download.count()) === 0, `${look}: no app is offered when the image has none`)
      }
      await shoot('app')
      await page.goto(`${base}/app/link#code`)
      await heading(say.scan)
      await shoot('app-link')

      await page.goto(`${base}/nowhere`)
      await heading(say.lost)

      ok(problems.length === 0, `${look}: no errors in the browser ${problems.join(' | ')}`)
      ok(outside.length === 0, `${look}: nothing is fetched from elsewhere ${outside.join(' ')}`)
      await context.close()
    }
  } finally {
    await browser.close()
  }
}

try {
  docker(
    'run',
    '--detach',
    '--name',
    name,
    '--volume',
    `${name}:/data`,
    '--publish',
    '127.0.0.1::3000',
    '--read-only',
    '--init',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges:true',
    '--health-interval',
    '1s',
    '--pull',
    'never',
    image,
  )
  await until('the container starts on an empty volume and is healthy', healthy)
  await until('the log has a setup code', () => setupCodes().length === 1)
  ok(docker('exec', name, 'id', '-u') === '1000', 'the server does not run as root')

  const base = address()
  const version = VersionInfoSchema.parse(await (await fetch(`${base}/api/version`)).json())
  ok(version.version === expectedVersion, `the server says it is version ${version.version}`)
  const build = process.env.BUILD_SHA
  ok(build === undefined || version.build === build, `the server says it is build ${version.build}`)

  await fetch(`${base}/nowhere?code=hush`)
  await until('the log has the request', () => logs().includes('/nowhere'))
  ok(!logs().includes('hush'), 'the log leaves out what comes after the question mark')

  const hasApp = version.android_app !== null
  const expectApp = process.env.EXPECT_APP
  ok(
    expectApp === undefined || String(hasApp) === expectApp,
    `the server carries ${hasApp ? 'an' : 'no'} app`,
  )

  await lookAround(base, hasApp)

  docker('restart', name)
  await until('the container is healthy again after a restart', healthy)
  await until('the log has the setup code again', () => setupCodes().length === 2)
  ok(new Set(setupCodes()).size === 1, 'the setup code is the same after a restart')

  await leaveRequestOpen(address())
  docker('stop', name)
  ok(
    docker('inspect', '-f', '{{.State.ExitCode}}', name) === '0',
    'the server stops when it is told to, also with a request open',
  )
} catch (failure) {
  console.error(logs())
  throw failure
} finally {
  docker('rm', '--force', '--volumes', name)
  docker('volume', 'rm', '--force', name)
}
