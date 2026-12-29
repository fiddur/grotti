import { expect, it } from 'vitest'

import { createRenewals } from './renewals.ts'

const slowly = () => {
  const { promise, resolve } = Promise.withResolvers<void>()

  return { renew: () => promise, end: resolve }
}

it('renews once for all who ask at the same time', async () => {
  const renewals = createRenewals()
  const [first, second] = [slowly(), slowly()]
  const both = [renewals('byggvir', first.renew), renewals('byggvir', second.renew)]
  first.end()

  await expect(Promise.all(both)).resolves.toHaveLength(2)
})

it('waits for what is under way when it stops, and begins nothing new', async () => {
  const renewals = createRenewals()
  const [first, second] = [slowly(), slowly()]
  const said: string[] = []
  const under_way = renewals('byggvir', first.renew).then(() => said.push('renewed'))
  const stopped = renewals.stop().then(() => said.push('stopped'))
  const joined = renewals('byggvir', second.renew)

  await expect(renewals('ica', second.renew)).rejects.toThrow('while the server stops')
  expect(said).toEqual([])
  first.end()
  await Promise.all([under_way, stopped, joined])
  expect(said).toEqual(['renewed', 'stopped'])
})
