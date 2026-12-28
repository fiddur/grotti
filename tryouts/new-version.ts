import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http'
import type { Page } from 'playwright-core'

import { createServer, request } from 'node:http'

import { untilStill } from './shopping.ts'

const without = (headers: IncomingHttpHeaders, names: readonly string[]): IncomingHttpHeaders =>
  Object.fromEntries(Object.entries(headers).filter(([name]) => !names.includes(name)))

const listening = async (base: string) => {
  const state = { times: 0 }
  const streams = new Set<ServerResponse>()

  const renewed = (url: string, body: string) =>
    state.times === 0
      ? body
      : url === '/sw.js'
        ? body.replace("CACHE = 'grotti-", `CACHE = 'grotti-newer-${state.times}-`)
        : body.replace('</head>', `<meta name="tried" content="${state.times}"></head>`)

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
      state.times += 1
      for (const stream of streams) stream.destroy()
    },
    close: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}

const loaded = async (page: Page): Promise<number> =>
  (await page.locator('meta[name=tried]').count()) === 0
    ? 0
    : Number(await page.locator('meta[name=tried]').getAttribute('content'))

const isThere = (page: Page, times: number) =>
  page.waitForFunction(
    async (start) => (await caches.keys()).every((name) => name.startsWith(start)),
    `grotti-newer-${times}-`,
  )

const loadsByItself = async (page: Page) => {
  try {
    await page.locator('meta[name=tried]').waitFor({ state: 'attached', timeout: 30_000 })
  } catch (failure) {
    const seen = await page.evaluate(async () => ({
      path: location.pathname,
      visible: document.visibilityState,
      focused: document.activeElement?.outerHTML.slice(0, 200),
      busy: [...document.querySelectorAll('dialog[open], [aria-busy=true]')].map(
        ({ className }) => className,
      ),
      written: [...document.querySelectorAll('input')].map(({ value }) => value),
      worker: navigator.serviceWorker.controller?.state,
      caches: await caches.keys(),
    }))
    throw new Error(`The new version was not loaded by itself: ${JSON.stringify(seen)}`, { cause: failure })
  }
}

export const loadsNewVersion = async (
  ok: (held: boolean, what: string) => void,
  base: string,
  page: Page,
) => {
  const between = await listening(base)
  try {
    await page.goto(between.url)
    await untilStill(page)
    await page.locator('.list-card').first().click()
    const field = page.getByLabel('Add to the list', { exact: true })
    await page.evaluate(async () => navigator.serviceWorker.ready)
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
    await field.fill('2 l mil')

    between.restartWithNew()
    await isThere(page, 1)
    await page.waitForTimeout(5000)
    ok(
      (await loaded(page)) === 0 && (await field.inputValue()) === '2 l mil',
      'a new version waits while someone is writing',
    )
    await field.fill('')
    await page.getByRole('heading', { level: 1 }).click()
    await loadsByItself(page)
    await page.locator('.thing').first().waitFor()
    ok(true, 'the new version is loaded by itself when nobody is writing')

    await page.goto(`${between.url}/account/apps/new`)
    const right = page.getByRole('checkbox').first()
    const was = await right.isChecked()
    await right.click()
    between.restartWithNew()
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update())
    await isThere(page, 2)
    await page.waitForTimeout(7000)
    ok(
      (await loaded(page)) === 1 && (await right.isChecked()) !== was,
      'a new version waits while someone picks what an app may do',
    )
    await page.goto(between.url)
    ok((await loaded(page)) === 2, 'the next page that is opened is the new version')
  } finally {
    between.close()
  }
}
