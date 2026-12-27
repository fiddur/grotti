import type { HouseholdSummary, Say } from '@grotti/shared'

export const peopleAndLists = ({ people, list_count }: HouseholdSummary, say: Say): string => {
  const how_many = people.length === 1 ? say('people_one') : say('people_many', { people: people.length })
  const lists =
    list_count === 0
      ? say('lists_none')
      : list_count === 1
        ? say('lists_one')
        : say('lists_many', { lists: list_count })

  return `${how_many}, ${lists}`
}

export const householdOf = ({ people }: HouseholdSummary, say: Say): string =>
  people.length === 1 ? say('households_one') : say('households_many', { people: people.length })
