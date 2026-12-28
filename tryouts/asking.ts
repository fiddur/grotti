import type { Page } from 'playwright-core'

export const answerOf = async (page: Page, method: string, url: string, data?: object): Promise<unknown> => {
  const answer = await page.request.fetch(url, { method, ...(data === undefined ? {} : { data }) })
  if (!answer.ok()) throw new Error(`${method} ${url} answered ${answer.status()}: ${await answer.text()}`)

  return answer.json()
}

export const textIn = (value: unknown, ...keys: string[]): string => {
  const found = keys.reduce<unknown>(
    (inside, key) =>
      typeof inside === 'object' && inside !== null
        ? Object.entries(inside).find(([one]) => one === key)?.[1]
        : null,
    value,
  )
  if (typeof found !== 'string') throw new Error(`No ${keys.join('.')} in ${JSON.stringify(value)}`)

  return found
}
