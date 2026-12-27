interface Placed {
  id: string
}

export const without = <Item extends Placed>(items: readonly Item[], { id }: Placed): Item[] =>
  items.filter((item) => item.id !== id)

export const isIn = (items: readonly Placed[], { id }: Placed): boolean =>
  items.some((item) => item.id === id)

export const indexAmong = (all: readonly Placed[], order: readonly Placed[], moved: Placed): number => {
  const others = without(all, moved)
  const place = order.findIndex(({ id }) => id === moved.id)
  const next = order.slice(place + 1).find((one) => isIn(others, one))
  if (next !== undefined) return others.findIndex(({ id }) => id === next.id)
  const before = order.slice(0, Math.max(place, 0)).findLast((one) => isIn(others, one))

  return before === undefined ? others.length : others.findIndex(({ id }) => id === before.id) + 1
}
