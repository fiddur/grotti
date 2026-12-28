export interface PickedWhoSees {
  household_id: string | null
  shown: string | undefined
}

export const whoSees = (
  picked: PickedWhoSees | null,
  shown: string | undefined,
  households: readonly { id: string }[],
): string | null => {
  if (picked === null) return shown ?? null
  if (picked.household_id === null) return null
  const isThere = households.some(({ id }) => id === picked.household_id)

  return picked.shown === shown && isThere ? picked.household_id : (shown ?? null)
}
