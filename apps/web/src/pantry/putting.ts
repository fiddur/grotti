import type { Item, PutAway, Quantity, Thing } from '@grotti/shared'

import type { ShownPantry } from '../copy/shown.ts'
import type { Making } from '../copy/waiting.ts'

import { isMade, thingFor } from '../copy/shown.ts'
import { amountInput } from './amounts.ts'
import { stockHere } from './words.ts'

export const NOT_KEPT = 'not kept'
export const NOWHERE = ''

const mostCommon = (all: readonly string[]): string | undefined => {
  const counts = [...new Set(all)].map((one) => ({
    one,
    count: all.filter((other) => other === one).length,
  }))

  return counts.toSorted((one, other) => other.count - one.count)[0]?.one
}

const placeOfThing = (pantry: ShownPantry, thing: Thing): string | undefined => {
  const isPlace = (id: string | null | undefined) => pantry.places.some((place) => place.id === id)
  const { usual_place_id } = thing
  if (usual_place_id !== null && isPlace(usual_place_id)) return usual_place_id

  return stockHere(thing, pantry).find(({ place_id }) => isPlace(place_id))?.place_id ?? undefined
}

const placesOfSections = (pantry: ShownPantry): ReadonlyMap<string, string> => {
  const placed = pantry.things.flatMap((thing) => {
    const place = placeOfThing(pantry, thing)

    return thing.section_id === null || place === undefined ? [] : [{ section: thing.section_id, place }]
  })

  return new Map(
    pantry.sections.flatMap(({ id }) => {
      const usual = mostCommon(placed.flatMap(({ section, place }) => (section === id ? [place] : [])))

      return usual === undefined ? [] : [[id, usual] as const]
    }),
  )
}

export const whereItGoes = (pantry: ShownPantry) => {
  const usual = placesOfSections(pantry)

  return (item: Pick<Item, 'thing_id' | 'name' | 'section_id'>): string => {
    const thing = thingFor(pantry.things, item)
    if (thing?.skips_pantry === true) return NOT_KEPT

    return (
      (thing === undefined ? undefined : placeOfThing(pantry, thing)) ??
      usual.get(item.section_id ?? thing?.section_id ?? '') ??
      pantry.places[0]?.id ??
      NOWHERE
    )
  }
}

export interface Row {
  item: Item
  place: string
  spot?: string | undefined
  quantities: readonly Quantity[]
}

const wantedFor = ({ item: { id: item_id }, place, spot, quantities }: Row): PutAway[] => {
  if (place === NOT_KEPT) return [{ item_id, skip_pantry: true }]
  const at = {
    item_id,
    ...(place === NOWHERE ? {} : { place_id: place, ...(spot === undefined ? {} : { spot }) }),
  }

  return quantities.length === 0 ? [at] : quantities.map((quantity) => ({ ...at, ...amountInput(quantity) }))
}

export const puttingAway = (
  { household_id, things }: ShownPantry,
  list_id: string,
  rows: readonly Row[],
  newId: () => string,
): Making[] => {
  const unknown = rows.filter(({ item }) => thingFor(things, item) === undefined)

  return [
    ...(unknown.length === 0
      ? []
      : [
          {
            operation: 'add_things' as const,
            input: {
              household_id,
              things: unknown.map(({ item: { name, section_id } }) => ({
                id: newId(),
                name,
                ...(section_id === null || !isMade(section_id) ? {} : { section_id }),
              })),
            },
          },
        ]),
    { operation: 'put_away', input: { list_id, items: rows.flatMap(wantedFor) } },
  ]
}
