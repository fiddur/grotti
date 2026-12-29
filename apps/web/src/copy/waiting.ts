import type { InputOf, RefusalCode } from '@grotti/shared'

export type Sendable =
  | 'add_items'
  | 'update_item'
  | 'set_item_amount'
  | 'tick_item'
  | 'untick_item'
  | 'put_off_item'
  | 'bring_back_item'
  | 'remove_item'
  | 'resolve_kept'
  | 'clear_ticked'
  | 'add_comment'
  | 'delete_comment'
  | 'start_shopping'
  | 'stop_shopping'
  | 'put_away'
  | 'add_things'
  | 'update_thing'
  | 'remove_thing'
  | 'restore_thing'
  | 'set_stock'
  | 'move_stock'
  | 'use_up'

export type Making = {
  [Name in Sendable]: { operation: Name; input: Omit<InputOf<Name>, 'change' | 'acting_for'> }
}[Sendable]

export type Waiting = Making & {
  id: string
  made_at: string
  seen: number
  version: string
  refused: RefusalCode | null
}

const tellingOthers: readonly Sendable[] = ['start_shopping', 'stop_shopping']

export const changesSomething = ({ operation }: Pick<Waiting, 'operation'>): boolean =>
  !tellingOthers.includes(operation)

export interface InputStep {
  version: string
  operation: Sendable
  change: (made: Making) => Making
}

export const inputSteps: readonly InputStep[] = []

const numbersIn = (version: string): number[] => version.split('.').map(Number)

const isOlder = (one: string, other: string): boolean => {
  const [mine, theirs] = [numbersIn(one), numbersIn(other)]
  const at = theirs.findIndex((number, index) => number !== mine[index])

  return at !== -1 && (mine[at] ?? 0) < (theirs[at] ?? 0)
}

export const asWrittenNow = (
  waiting: Waiting,
  version: string,
  steps: readonly InputStep[] = inputSteps,
): Waiting => {
  if (!isOlder(waiting.version, version)) return waiting
  const made = steps
    .filter((step) => step.operation === waiting.operation && isOlder(waiting.version, step.version))
    .toSorted((one, other) => (isOlder(one.version, other.version) ? -1 : 1))
    .reduce<Making>((changed, step) => step.change(changed), waiting)

  return { ...waiting, ...made, version }
}
