const UNSURE = 5000

export const clockAfter = (before: number, date: string | null, now: number): number => {
  const server = Date.parse(date ?? '')
  if (Number.isNaN(server)) return before
  const differs = Math.abs(server - now) < UNSURE ? 0 : server - now

  return Math.abs(differs - before) < UNSURE ? before : differs
}
