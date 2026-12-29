import { once } from 'node:events'
import { createServer } from 'node:http'
import { text } from 'node:stream/consumers'

import { makeByggvir } from '../apps/backend/src/testing/byggvir.ts'

const [address, back] = [process.env['BYGGVIR'], process.env['ADDRESS']]
if (address === undefined || back === undefined) {
  throw new Error('Say where it is as BYGGVIR, and Grotti as ADDRESS')
}

const byggvir = makeByggvir(address)
byggvir.add({
  title: 'Slow cooker rice porridge',
  ingredients: [
    { food: 'short-grain rice', amount: 4, unit: 'dl', g_per_dl: 85 },
    { food: 'Milk', amount: 1.5, unit: 'l' },
    { food: 'Water', amount: 7, unit: 'dl' },
    { food: 'Cinnamon stick', amount: 1, note: 'whole' },
    { food: 'Salt', amount: 1, unit: 'tsk' },
  ],
})
byggvir.add({
  title: 'Gluten-free almond scones',
  is_public: true,
  servings: 8,
  ingredients: [
    { food: 'Almond flour', amount: 150, unit: 'g' },
    { food: 'Psyllium husk', amount: 1, unit: 'msk' },
    { food: 'Whipping cream', amount: 1, unit: 'dl' },
  ],
})

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', address)
  if (url.pathname === '/oauth/authorize') {
    response.writeHead(302, { location: `${back}${byggvir.approve(url.href)}` }).end()

    return
  }
  const { authorization } = request.headers
  const answer = await byggvir.ask_outside(url, {
    method: request.method === 'POST' ? 'POST' : 'GET',
    headers: authorization === undefined ? {} : { authorization },
    body: await text(request),
    limit: 1_000_000,
    patience: 10_000,
  })
  response.writeHead(answer.status, { 'content-type': 'application/json' }).end(answer.body)
})
server.listen(new URL(address).port)
await once(server, 'listening')
process.stdout.write(`A made-up Byggvir answers at ${address}\n`)
