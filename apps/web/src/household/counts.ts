import type { HouseholdSummary, Say } from '@grotti/shared'

export const howManyPeople = ({ people }: HouseholdSummary, say: Say): string =>
  say('people_count', { count: people.length })

export const peopleAndLists = (household: HouseholdSummary, say: Say): string => {
  const { list_count } = household
  const lists = list_count === 0 ? say('lists_none') : say('lists_count', { count: list_count })

  return `${howManyPeople(household, say)}, ${lists}`
}

export const householdOf = ({ people }: HouseholdSummary, say: Say): string =>
  say('household_of', { count: people.length })
