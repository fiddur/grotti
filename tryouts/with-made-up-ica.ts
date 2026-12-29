import { createServer } from 'node:http'

import { serve } from '../apps/backend/src/serve.ts'
import { askOutside } from '../apps/backend/src/services/outgoing.ts'
import { makeIca } from '../apps/backend/src/testing/ica.ts'

const ica = makeIca()

const startOver = () => {
  ica.lists.length = 0
  ica.add('Groceries', [
    { productName: 'Crushed tomatoes', quantity: 2, unit: 'st' },
    { productName: 'Crispbread' },
  ])
  ica.add('Cabin')
}

const signOut = () => {
  ica.access.clear()
  ica.refresh.clear()
}

const isIca = ({ hostname }: URL): boolean => /(^|\.)(ica|icagruppen)\.se$/.test(hostname)

startOver()
createServer((request, response) => {
  if (request.url === '/start-over') startOver()
  if (request.url === '/sign-out') signOut()
  response.setHeader('content-type', 'application/json')
  response.end(JSON.stringify(ica.lists))
}).listen(Number(process.env['ICA_PORT'] ?? 3002))

await serve({
  ask_outside: (url, asking) => (isIca(url) ? ica.ask_outside(url, asking) : askOutside(url, asking)),
})
