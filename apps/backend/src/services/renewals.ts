export interface Renewals {
  (key: string, renew: () => Promise<void>): Promise<void>
  stop: () => Promise<void>
}

export const createRenewals = (): Renewals => {
  const under_way = new Map<string, Promise<void>>()
  const over = { is: false }

  const share = (key: string, renew: () => Promise<void>): Promise<void> => {
    const other = under_way.get(key)
    if (other !== undefined) return other
    if (over.is) return Promise.reject(new Error('Nothing is renewed while the server stops'))

    const started = renew().finally(() => under_way.delete(key))
    under_way.set(key, started)

    return started
  }

  const stop = async (): Promise<void> => {
    over.is = true
    await Promise.allSettled(under_way.values())
  }

  return Object.assign(share, { stop })
}
