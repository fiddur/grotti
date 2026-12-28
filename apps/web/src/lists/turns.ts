import { JUST_NOW } from '../moved.ts'

export const createTurns = (now: () => number) => {
  const state: {
    value: boolean | undefined
    asked: boolean | undefined
    changed_at: number
    is_down: boolean
    is_under: boolean
  } = { value: undefined, asked: undefined, changed_at: -Infinity, is_down: false, is_under: false }

  return {
    shows: (value: boolean) => {
      if (value === state.value) return
      if (state.value !== undefined && value !== state.asked) {
        state.changed_at = now()
        state.is_under = state.is_down
      }
      state.value = value
      state.asked = undefined
    },
    press: () => {
      state.is_down = true
      state.is_under = false
    },
    release: () => {
      if (state.is_under) state.changed_at = now()
      state.is_down = false
      state.is_under = false
    },
    mayTurn: (): boolean => {
      if (now() - state.changed_at < JUST_NOW) return false
      state.asked = state.value !== true

      return true
    },
  }
}
