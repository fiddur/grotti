declare const self: ServiceWorkerGlobalScope
declare const FILES: readonly string[]
declare const CACHE: string
declare const NOT_PAGES: RegExp

const SHELL = '/index.html'

const keep = async () => {
  const cache = await caches.open(CACHE)
  await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))
  await self.skipWaiting()
}

const forgetOlder = async () => {
  const names = await caches.keys()
  await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)))
  await self.clients.claim()
}

const answer = async (request: Request, file: string): Promise<Response> => {
  const cache = await caches.open(CACHE)

  return (await cache.match(file)) ?? fetch(request)
}

self.addEventListener('install', (event) => event.waitUntil(keep()))

self.addEventListener('activate', (event) => event.waitUntil(forgetOlder()))

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    if (!NOT_PAGES.test(pathname)) event.respondWith(answer(request, SHELL))
  } else if (FILES.includes(pathname)) event.respondWith(answer(request, pathname))
})
