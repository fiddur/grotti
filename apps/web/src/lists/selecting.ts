import type { Item, Label } from '@grotti/shared'

import { hasId } from '@grotti/shared'
import { useLocation } from 'preact-iso'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { Making } from '../copy/waiting.ts'

import { isTicked } from '../copy/shown.ts'

export const selectedIn = (items: readonly Item[], ids: readonly string[]): Item[] =>
  items.filter((item) => ids.some((id) => hasId(item, id)))

export const turned = (ids: readonly string[], item: Item): string[] => {
  const others = ids.filter((id) => !hasId(item, id))

  return others.length === ids.length ? [...ids, item.id] : others
}

export const howManyHave = (items: readonly Item[], { id }: Pick<Label, 'id'>): number =>
  items.filter(({ label_ids = [] }) => label_ids.includes(id)).length

export const labelling = (items: readonly Item[], { id }: Pick<Label, 'id'>): Making[] => {
  const isOnAll = howManyHave(items, { id }) === items.length

  return items
    .filter(({ label_ids = [] }) => label_ids.includes(id) === isOnAll)
    .map((item) => ({
      operation: 'update_item',
      input: {
        list_id: item.list_id,
        item_id: item.id,
        ...(isOnAll ? { remove_labels: [id] } : { add_labels: [id] }),
      },
    }))
}

export const removing = (items: readonly Item[]): Making[] =>
  items.map(({ list_id, id }) => ({ operation: 'remove_item', input: { list_id, item_id: id } }))

export const bringingBack = (items: readonly Item[]): Making[] =>
  items.map(({ id }) => ({ operation: 'resolve_kept', input: { item_id: id, keep: true } }))

export const puttingBack = (items: readonly Item[]): Making[] =>
  items
    .filter(isTicked)
    .map(({ list_id, id }) => ({ operation: 'untick_item', input: { list_id, item_id: id } }))

const UNDO_FOR = 10 * 1000

const useRemoved = () => {
  const [removed, setRemoved] = useState<readonly Item[]>([])
  const forgetRemoved = () => setRemoved([])

  useEffect(() => {
    if (removed.length === 0) return undefined
    const timer = setTimeout(forgetRemoved, UNDO_FOR)

    return () => clearTimeout(timer)
  }, [removed])

  return { removed, setRemoved, forgetRemoved }
}

const rememberInAddress = (ids: string | undefined) => {
  const address = new URL(location.href)
  if (ids === undefined) address.searchParams.delete('selected')
  else address.searchParams.set('selected', ids)
  history.replaceState(history.state, '', `${address.pathname}${address.search}`)
}

export const rememberSelected = (items: readonly Item[]) =>
  rememberInAddress(items.map(({ id }) => id).join())

const useRemembered = (): string[] => {
  const { selected } = useLocation().query

  useEffect(() => {
    if (selected !== undefined) rememberInAddress(undefined)
  }, [])

  return selected?.split(',') ?? []
}

export const useSelecting = (items: readonly Item[], began_at: string | undefined) => {
  const [ids, setIds] = useState<readonly string[]>(useRemembered())
  const of_removed = useRemoved()
  const selected = began_at === undefined ? selectedIn(items, ids) : []
  const selectNone = () => setIds([])
  const began = useRef(began_at)

  useEffect(() => {
    if (began.current !== began_at) selectNone()
    began.current = began_at
  }, [began_at])

  useLayoutEffect(() => {
    if (ids.length === 0) return undefined
    const leave = ({ key }: KeyboardEvent) => {
      if (key === 'Escape' && document.querySelector('dialog[open]') === null) selectNone()
    }
    document.addEventListener('keydown', leave)

    return () => document.removeEventListener('keydown', leave)
  }, [ids])

  return {
    ...of_removed,
    selected,
    selectNone,
    selecting: {
      isSelected: (item: Item) => selected.includes(item),
      onSelect: (item: Item) => setIds((before) => turned(before, item)),
    },
  }
}
