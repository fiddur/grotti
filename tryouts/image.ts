import { VersionInfoSchema } from '@grotti/shared/schemas'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import path from 'node:path'

import { ok, walk } from './walk.ts'

const image = process.argv[2]
const how = process.argv[3] ?? 'walk'
if (image === undefined || !['start', 'walk'].includes(how)) {
  throw new Error('Usage: pnpm tryout <image> [start|walk]')
}

const shots = process.env.SHOTS ?? path.join(import.meta.dirname, '..', 'shots')
const name = `grotti-tryout-${randomBytes(4).toString('hex')}`
const expectedVersion: unknown =
  process.env.GROTTI_VERSION ?? createRequire(import.meta.url)('../package.json').version

const docker = (...args: string[]) =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

const logs = () => {
  const { stdout, stderr } = spawnSync('docker', ['logs', name], { encoding: 'utf8' })

  return `${stdout}${stderr}`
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

const newSetupCode = () => {
  const said = docker('exec', name, 'node', 'apps/backend/src/cli/setup-code.ts')
  const code = /[0-9A-Z]{4}-[0-9A-Z]{4}/.exec(said)?.[0]
  if (code === undefined) throw new Error(`No setup code in: ${said}`)

  return code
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

  const has_app = version.android_app !== null
  const expected = process.env.EXPECT_APP
  ok(
    expected === undefined || String(has_app) === expected,
    `the server carries ${has_app ? 'an' : 'no'} app`,
  )
  if (version.android_app !== null) {
    const app = await fetch(`${base}/app/grotti.apk`)
    const sha256 = createHash('sha256')
      .update(Buffer.from(await app.arrayBuffer()))
      .digest('hex')
    ok(app.ok && sha256 === version.android_app.sha256, 'the app that is downloaded is the one it tells of')
  }

  await fetch(`${base}/nowhere?code=hush`)
  await until('the log has the request', () => logs().includes('/nowhere'))
  ok(!logs().includes('hush'), 'the log leaves out what comes after the question mark')

  docker('restart', name)
  await until('the container is healthy again after a restart', healthy)
  await until('the log has the setup code again', () => setupCodes().length === 2)
  const [setupCode, again] = setupCodes()
  ok(setupCode !== undefined && setupCode === again, 'the setup code is the same after a restart')

  if (how === 'walk') {
    await walk({
      base: address().replace('127.0.0.1', 'localhost'),
      shots,
      setupCode: setupCode ?? '',
      newSetupCode,
      has_app,
    })

    docker('restart', name)
    await until('the container is healthy after another restart', healthy)
    ok(setupCodes().length === 2, 'the setup code is not logged once there is an account')
  }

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
