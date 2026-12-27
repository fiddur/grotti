export type Alone = <Result>(work: () => Promise<Result>) => Promise<Result>

export const inTurn = (): Alone => {
  const last: { work: Promise<unknown> } = { work: Promise.resolve() }

  return (work) => {
    const mine = last.work.then(work, work)
    last.work = mine.catch(() => undefined)

    return mine
  }
}

export const inOneTab = (): Alone => {
  if (!('locks' in navigator)) return inTurn()

  return async (work) => navigator.locks.request('grotti', work)
}
