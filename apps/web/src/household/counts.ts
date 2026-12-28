import type { HouseholdSummary, Say } from '@grotti/shared'

export const howManyPeople = ({ people }: HouseholdSummary, say: Say): string =>
  people.length === 1 ? say('people_one') : say('people_many', { people: people.length })

export const peopleAndLists = (household: HouseholdSummary, say: Say): string => {
  const { list_count } = household
  const lists =
    list_count === 0
      ? say('lists_none')
      : list_count === 1
        ? say('lists_one')
        : say('lists_many', { lists: list_count })

  return `${howManyPeople(household, say)}, ${lists}`
}

export const householdOf = ({ people }: HouseholdSummary, say: Say): string =>
  people.length === 1 ? say('households_one') : say('households_many', { people: people.length })
