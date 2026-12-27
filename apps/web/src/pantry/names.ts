import { nameKey } from '@grotti/shared'

const namesIn = (text: string): string[] => [
  ...new Map(
    text
      .split(',')
      .map((name) => name.trim())
      .filter((name) => name !== '')
      .map((name) => [nameKey(name), name]),
  ).values(),
]

export const namesAfter = (names: readonly string[], before: string, now: string): string[] => {
  const had = new Set(namesIn(before))
  const has = new Set(namesIn(now))
  const isTakenAway = (name: string) => namesIn(name).every((part) => had.has(part) && !has.has(part))
  const left = names.filter((name) => !isTakenAway(name))
  const known = new Set(left.map(nameKey))

  return [...left, ...[...has].filter((name) => !had.has(name) && !known.has(nameKey(name)))]
}
