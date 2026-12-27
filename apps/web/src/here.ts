import type { HouseholdSummary, Lang, Me, Say, SignInState } from '@grotti/shared'

export interface Words {
  lang: Lang
  say: Say
}

export interface Outer extends Words {
  state: SignInState
}

export interface Here extends Outer {
  me: Me
  households: HouseholdSummary[]
  household: HouseholdSummary | undefined
  choose: (household_id: string) => void
  refresh: () => Promise<void>
}

const KEPT = 'grotti_household'

export const keptHousehold = (): string | null => localStorage.getItem(KEPT)

export const keepHousehold = (household_id: string): void => localStorage.setItem(KEPT, household_id)

export const INVITATION = 'grotti_invitation'
