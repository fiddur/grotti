import type { Item, Label } from '@grotti/shared'

import { hasId } from '@grotti/shared'
import { useEffect, useState } from 'preact/hooks'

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

export const useSelecting = (items: readonly Item[], began_at: string | undefined) => {
  const [ids, setIds] = useState<readonly string[]>([])
  const selected = began_at === undefined ? selectedIn(items, ids) : []
  const selectNone = () => setIds([])

  useEffect(selectNone, [began_at])

  useEffect(() => {
    if (ids.length === 0) return undefined
    const leave = ({ key }: KeyboardEvent) => {
      if (key === 'Escape' && document.querySelector('dialog[open]') === null) selectNone()
    }
    document.addEventListener('keydown', leave)

    return () => document.removeEventListener('keydown', leave)
  }, [ids])

  return {
    selected,
    selectNone,
    selecting: {
      isSelected: (item: Item) => selected.includes(item),
      onSelect: (item: Item) => setIds((before) => turned(before, item)),
    },
  }
}
