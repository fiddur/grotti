const numbersOf = (version: string): number[] =>
  version.split('.').map((part) => Number.parseInt(part, 10) || 0)

export const isOlder = (version: string, than: string): boolean => {
  const numbers = numbersOf(version)
  const difference = numbersOf(than)
    .map((number, place) => number - (numbers[place] ?? 0))
    .find((step) => step !== 0)

  return difference !== undefined && difference > 0
}
