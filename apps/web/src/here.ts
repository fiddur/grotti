import type { HouseholdSummary, Lang, ListPresence, Me, Say, SignInState } from '@grotti/shared'

import type { Copy } from './copy/copy.ts'
import type { Live, LiveNow } from './copy/live.ts'
import type { ShownList, ShownPantry } from './copy/shown.ts'

export interface Words {
  lang: Lang
  say: Say
}

export interface Outer extends Words {
  state: SignInState
  chooseLang: ((lang: Lang) => void) | undefined
}

export interface Here extends Outer {
  me: Me
  households: HouseholdSummary[]
  household: HouseholdSummary | undefined
  choose: (household_id: string) => void
  refresh: () => Promise<void>
  live: Live
  copy: Copy
  lists: ShownList[]
  pantries: ShownPantry[]
  contact: LiveNow['contact']
  present: ListPresence[]
  sent: LiveNow['sent']
}

const KEPT = 'grotti_household'

export const keptHousehold = (): string | null => localStorage.getItem(KEPT)

export const keepHousehold = (household_id: string): void => localStorage.setItem(KEPT, household_id)

const NO_APP_OFFER = 'grotti_no_app_offer'

export const hasHiddenAppOffer = (): boolean => localStorage.getItem(NO_APP_OFFER) !== null

export const hideAppOffer = (): void => localStorage.setItem(NO_APP_OFFER, 'yes')

export const INVITATION = 'grotti_invitation'
