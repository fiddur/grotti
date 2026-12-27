import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http'
import type { Page } from 'playwright-core'

import { createServer, request } from 'node:http'

const without = (headers: IncomingHttpHeaders, names: readonly string[]): IncomingHttpHeaders =>
  Object.fromEntries(Object.entries(headers).filter(([name]) => !names.includes(name)))

const listening = async (base: string) => {
  const state = { is_new: false }
  const streams = new Set<ServerResponse>()

  const renewed = (url: string, body: string) =>
    !state.is_new
      ? body
      : url === '/sw.js'
        ? body.replace("CACHE = 'grotti-", "CACHE = 'grotti-newer-")
        : body.replace('</head>', '<meta name="tried" content="newer"></head>')

  const passOn = (asked: IncomingMessage, answer: ServerResponse) => {
    const url = asked.url ?? '/'
    const isChanged =
      url === '/sw.js' || url === '/index.html' || asked.headers['sec-fetch-dest'] === 'document'
    if (url.startsWith('/api/events')) {
      streams.add(answer)
      answer.on('close', () => streams.delete(answer))
    }
    const onwards = request(
      new URL(url, base),
      {
        method: asked.method,
        headers: {
          ...(isChanged
            ? without(asked.headers, ['if-none-match', 'if-modified-since', 'accept-encoding'])
            : asked.headers),
          host: new URL(base).host,
        },
      },
      (told) => {
        if (!isChanged) {
          answer.writeHead(told.statusCode ?? 500, told.headers)
          told.pipe(answer)

          return
        }
        const pieces: Buffer[] = []
        told.on('data', (piece: Buffer) => pieces.push(piece))
        told.on('end', () => {
          answer.writeHead(told.statusCode ?? 500, without(told.headers, ['content-length', 'etag']))
          answer.end(renewed(url, Buffer.concat(pieces).toString()))
        })
      },
    )
    onwards.on('error', () => answer.destroy())
    answer.on('close', () => onwards.destroy())
    asked.pipe(onwards)
  }

  const server = createServer(passOn)
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('No port')

  return {
    url: `http://localhost:${address.port}`,
    restartWithNew: () => {
      state.is_new = true
      for (const stream of streams) stream.destroy()
    },
    close: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}

const isNewer = (page: Page) => page.locator('meta[name=tried]').count()

export const loadsNewVersion = async (
  ok: (held: boolean, what: string) => void,
  base: string,
  page: Page,
) => {
  const between = await listening(base)
  try {
    await page.goto(between.url)
    await page.locator('.list-card').first().click()
    const field = page.getByLabel('Add to the list', { exact: true })
    await page.evaluate(async () => navigator.serviceWorker.ready)
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
    await field.fill('2 l mil')

    between.restartWithNew()
    await page.waitForFunction(async () =>
      (await caches.keys()).every((name) => name.startsWith('grotti-newer-')),
    )
    await page.waitForTimeout(5000)
    ok(
      (await isNewer(page)) === 0 && (await field.inputValue()) === '2 l mil',
      'a new version waits while someone is writing',
    )
    await field.fill('')
    await page.getByRole('heading', { level: 1 }).click()
    await page.locator('meta[name=tried]').waitFor({ state: 'attached' })
    await page.locator('.thing').first().waitFor()
    ok(true, 'the new version is loaded by itself when nobody is writing')
  } finally {
    between.close()
  }
}
