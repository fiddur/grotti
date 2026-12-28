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
  const isTakenAway = (name: string) => {
    const parts = namesIn(name)

    return parts.every((part) => had.has(part)) && parts.some((part) => !has.has(part))
  }
  const left = names.filter((name) => !isTakenAway(name))
  const known = new Set([...left, ...left.flatMap(namesIn)].map(nameKey))
  const from_taken = new Set(names.filter(isTakenAway).flatMap(namesIn))
  const isNew = (name: string) => (!had.has(name) || from_taken.has(name)) && !known.has(nameKey(name))

  return [...left, ...[...has].filter(isNew)]
}
