const MOST_KEPT = 20_000

const kept = new Map<string, string>()

const makeKey = (name: string): string =>
  name.normalize('NFC').trim().replaceAll(/\s+/g, ' ').toLocaleLowerCase('sv')

export const nameKey = (name: string): string => {
  const known = kept.get(name)
  if (known !== undefined) return known
  if (kept.size >= MOST_KEPT) kept.clear()
  const key = makeKey(name)
  kept.set(name, key)

  return key
}
