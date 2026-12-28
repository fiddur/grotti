import { hasId } from '@grotti/shared'
import { useRef } from 'preact/hooks'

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
