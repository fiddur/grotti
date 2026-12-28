import type { Say } from '@grotti/shared'

import type { Doing } from '../use.ts'

import { call } from '../api.ts'
import { useDoing } from '../use.ts'
import { webAddress } from './address.ts'

export const useConnecting = (say: Say): Doing & { connect: (address: string) => void } => {
  const doing = useDoing(say)
  const connect = (address: string) =>
    void doing.run(
      async () => {
        const { url } = await call('connect_recipe_source', { address: webAddress(address) })
        location.assign(url)
      },
      {
        not_allowed: 'byggvir_not_listed',
        conflict: 'byggvir_no_address',
        other_server_failed: 'byggvir_failed',
      },
    )

  return { ...doing, connect }
}
