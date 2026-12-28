import { hasId } from '@grotti/shared'
import { useMemo, useRef } from 'preact/hooks'

type WithIds = Parameters<typeof hasId>[0] & { id: string }

export const useKeys = () => {
  const first = useRef<readonly string[]>([])

  return (one: WithIds): string => {
    const known = first.current.find((id) => hasId(one, id))
    if (known !== undefined) return known
    first.current = [...first.current, one.id]

    return one.id
  }
}

export const inOrder = <One extends WithIds>(before: readonly string[], all: readonly One[]): One[] => {
  const known = [...new Set(before.flatMap((id) => all.find((one) => hasId(one, id)) ?? []))]

  return [...known, ...all.filter((one) => !known.includes(one))]
}

export const useInOrder = <One extends WithIds>(all: readonly One[], sorted_as = ''): One[] => {
  const before = useRef<{ sorted_as: string; ids: readonly string[] }>({ sorted_as, ids: [] })
  const ordered = useMemo(
    () => inOrder(before.current.sorted_as === sorted_as ? before.current.ids : [], all),
    [all, sorted_as],
  )
  before.current = { sorted_as, ids: ordered.map(({ id }) => id) }

  return ordered
}
