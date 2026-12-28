import { ChangelogSchema, VersionInfoSchema } from '@grotti/shared/schemas'
import { sql } from 'drizzle-orm'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { buildApp } from './app.ts'
import { carryApp } from './services/android-app.ts'
import { saveSettings } from './services/settings.ts'
import { CAME_FROM, signingBlockIn } from './services/signing-block.ts'
import { madeUpApk } from './testing/apk.ts'
import { tempDir, testDeps } from './testing/harness.ts'

const builtWeb = () => {
  const dist = tempDir()
  mkdirSync(path.join(dist, 'assets'))
  writeFileSync(path.join(dist, 'index.html'), '<title>Grotti</title>')
  writeFileSync(path.join(dist, 'favicon.svg'), '<svg/>')
  writeFileSync(path.join(dist, 'assets', 'index-abc.js'), 'let a')

  return dist
}

describe('versions', () => {
  it('answers health with the build', async () => {
    const app = buildApp(testDeps({ BUILD_SHA: 'abc123' }))

    expect((await app.inject('/api/health')).json()).toEqual({ ok: true, build: 'abc123' })
  })

  it('is not healthy when the database cannot be read', async () => {
    const deps = testDeps()
    deps.db.$client.close()

    expect((await buildApp(deps).inject('/api/health')).statusCode).toBe(500)
  })

  it('answers get_version without an Android app', async () => {
    const answer = await buildApp(testDeps()).inject('/api/version')

    expect(VersionInfoSchema.parse(answer.json()).android_app).toBeNull()
  })

  it('says the version that its build was given, in every place that tells it', async () => {
    const app = buildApp(testDeps({ GROTTI_VERSION: '0.1.57' }))

    expect((await app.inject('/api/version')).json().version).toBe('0.1.57')
    expect((await app.inject('/api/openapi.json')).json().info.version).toBe('0.1.57')
  })

  it('answers get_changelog', async () => {
    const answer = await buildApp(testDeps()).inject('/api/changelog')

    expect(ChangelogSchema.parse(answer.json()).releases.length).toBeGreaterThan(0)
  })
})

it('logs which query failed, but not what somebody wrote', async () => {
  const deps = testDeps()
  const said: string[] = []
  const app = buildApp(deps, { logger: true, stream: { write: (line) => void said.push(line) } })
  app.get('/fails', () => deps.db.run(sql`insert into nowhere values (${'my secret comment'})`))
  app.get('/says', (request) => {
    try {
      deps.db.run(sql`insert into nowhere values (${'my secret comment'})`)
    } catch (err) {
      request.log.info({ err }, 'it went wrong')
    }

    return {}
  })

  expect((await app.inject('/fails')).statusCode).toBe(500)
  expect((await app.inject('/says')).statusCode).toBe(200)
  expect(
    said.filter((line) => line.includes('insert into nowhere') && line.includes('no such table')),
  ).toHaveLength(2)
  expect(said.join('')).not.toContain('my secret comment')
})

it('takes a large body, but not any size', async () => {
  const send = async (size: number) => {
    const payload = JSON.stringify({ name: 'a'.repeat(size) })
    const headers = { 'content-type': 'application/json' }
    const answer = await buildApp(testDeps()).inject({ method: 'POST', url: '/api/lists', headers, payload })

    return [answer.statusCode, answer.json().error]
  }

  expect(await send(3 * 1024 * 1024)).toEqual([401, 'not_signed_in'])
  expect(await send(5 * 1024 * 1024)).toEqual([413, 'too_large'])
})

describe('behind a proxy', () => {
  const addressOf = async (remoteAddress: string, forwarded: string) => {
    const app = buildApp(testDeps())
    app.get('/api/address', (request) => ({ ip: request.ip }))
    const headers = { 'x-forwarded-for': forwarded }

    return (await app.inject({ url: '/api/address', remoteAddress, headers })).json().ip
  }

  it('sees the visitor and not the proxy', async () => {
    for (const proxy of [
      '192.168.1.10',
      '10.0.0.2',
      '172.18.0.1',
      '127.0.0.1',
      '::1',
      'fd00::2',
      '::ffff:10.0.0.2',
    ]) {
      expect([proxy, await addressOf(proxy, '203.0.113.7')]).toEqual([proxy, '203.0.113.7'])
    }
  })

  it('does not believe an address that the visitor made up', async () => {
    expect(await addressOf('192.168.1.10', '198.51.100.1, 203.0.113.7')).toBe('203.0.113.7')
    expect(await addressOf('203.0.113.7', '198.51.100.1')).toBe('203.0.113.7')
    expect(await addressOf('192.168.1.10', '198.51.100.1, 192.168.1.50')).toBe('192.168.1.50')
  })
})

describe('the Android app', () => {
  it('is described and served when the server carries it', async () => {
    const apk = path.join(tempDir(), 'grotti.apk')
    writeFileSync(apk, 'not really an app')
    const app = buildApp(testDeps({ APK_FILE: apk }, { android_app: carryApp(apk) }))

    expect((await app.inject('/api/version')).json().android_app).toEqual({
      size: 17,
      sha256: createHash('sha256').update('not really an app').digest('hex'),
    })
    const file = await app.inject('/app/grotti.apk')
    expect(file.headers['content-type']).toBe('application/vnd.android.package-archive')
    expect(file.body).toBe('not really an app')
  })

  it('knows the address of the server that it is downloaded from', async () => {
    const apk = path.join(tempDir(), 'grotti.apk')
    writeFileSync(apk, madeUpApk())
    const deps = testDeps({ APK_FILE: apk }, { android_app: carryApp(apk) })
    const app = buildApp(deps)
    const download = async () => (await app.inject('/app/grotti.apk')).rawPayload
    const addressIn = (file: Buffer) =>
      signingBlockIn(file)
        ?.entries.find(({ id }) => id === CAME_FROM)
        ?.content.toString()

    expect(await download()).toEqual(madeUpApk())
    for (const address of ['https://grotti.example.org', 'https://moved.example.org']) {
      saveSettings(deps.db, { address })
      const file = await download()

      expect(addressIn(file)).toBe(address)
      expect((await app.inject('/api/version')).json().android_app).toEqual({
        size: file.length,
        sha256: createHash('sha256').update(file).digest('hex'),
      })
    }
  })

  it('can be downloaded from where it stopped, unless the file has changed since', async () => {
    const apk = path.join(tempDir(), 'grotti.apk')
    writeFileSync(apk, 'not really an app')
    const app = buildApp(testDeps({ APK_FILE: apk }, { android_app: carryApp(apk) }))
    const { etag } = (await app.inject('/app/grotti.apk')).headers
    const ask = async (headers: Record<string, string>) => {
      const answer = await app.inject({ url: '/app/grotti.apk', headers })

      return [answer.statusCode, answer.headers['content-range'], answer.body]
    }

    const rest = [206, 'bytes 4-16/17', 'really an app']
    const whole = [200, undefined, 'not really an app']
    expect(await ask({ range: 'bytes=4-' })).toEqual(rest)
    expect(await ask({ range: 'bytes=4-', 'if-range': String(etag) })).toEqual(rest)
    expect(await ask({ range: 'bytes=4-', 'if-range': '"another"' })).toEqual(whole)
    expect(await ask({ range: 'bytes=4-8' })).toEqual(whole)
    expect(await ask({ range: 'bytes=17-' })).toEqual([416, 'bytes */17', ''])
  })

  it('is not found when the server carries none', async () => {
    const app = buildApp(testDeps({ WEB_DIST: builtWeb() }))

    expect((await app.inject('/app/grotti.apk')).statusCode).toBe(404)
  })
})

describe('the web app', () => {
  it('is served at the start page and at every page address', async () => {
    const app = buildApp(testDeps({ WEB_DIST: builtWeb() }))

    for (const url of ['/', '/pantry', '/lists/abc?from=mail', '/app', '/privacy', '/terms']) {
      const page = await app.inject(url)
      expect([url, page.statusCode, page.body]).toEqual([url, 200, '<title>Grotti</title>'])
      expect(page.headers['cache-control']).toBe('no-cache')
      expect(page.headers['content-security-policy']).toContain("default-src 'self'")
    }
  })

  it('lets browsers keep only the files with a hash in their name', async () => {
    const app = buildApp(testDeps({ WEB_DIST: builtWeb() }))

    expect((await app.inject('/assets/index-abc.js')).headers['cache-control']).toContain('immutable')
    expect((await app.inject('/favicon.svg')).headers['cache-control']).toBe('no-cache')
  })

  it('does not answer a page for a missing file, an unknown operation or a write', async () => {
    const app = buildApp(testDeps({ WEB_DIST: builtWeb() }))

    for (const url of ['/api/nothing', '/api', '/assets/gone', '/old.js', '/.well-known/x']) {
      const answer = await app.inject(url)
      expect([url, answer.statusCode, answer.json()]).toEqual([url, 404, { error: 'not_found' }])
    }
    expect((await app.inject({ method: 'POST', url: '/pantry' })).statusCode).toBe(404)
  })

  it('says so when it has not been built', async () => {
    const app = buildApp(testDeps({ WEB_DIST: path.join(tempDir(), 'missing') }))

    expect((await app.inject('/')).statusCode).toBe(503)
    expect((await app.inject('/api/health')).statusCode).toBe(200)
  })
})
