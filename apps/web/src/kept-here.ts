import { useState } from 'preact/hooks'

const readAll = (key: string): string[] => {
  const kept: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]')

  return Array.isArray(kept) ? kept.filter((one) => typeof one === 'string') : []
}

export const useKeptHere = (key: string): [readonly string[], (all: readonly string[]) => void] => {
  const [kept, setKept] = useState<readonly string[]>(() => readAll(key))

  return [
    kept,
    (all) => {
      sessionStorage.setItem(key, JSON.stringify(all))
      setKept(all)
    },
  ]
}
