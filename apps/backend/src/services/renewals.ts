export interface Renewals {
  (key: string, renew: () => Promise<void>): Promise<void>
  done: () => Promise<void>
}

export const createRenewals = (): Renewals => {
  const under_way = new Map<string, Promise<void>>()

  const share = (key: string, renew: () => Promise<void>): Promise<void> => {
    const other = under_way.get(key)
    if (other !== undefined) return other

    const started = renew().finally(() => under_way.delete(key))
    under_way.set(key, started)

    return started
  }

  const done = async (): Promise<void> => {
    while (under_way.size > 0) await Promise.allSettled(under_way.values())
  }

  return Object.assign(share, { done })
}
