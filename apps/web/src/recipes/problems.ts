import type { RefusalCode } from '@grotti/shared'

import type { Problems } from '../api.ts'

import { codeOf } from '../api.ts'

export const reading: Problems = {
  not_found: 'recipe_gone',
  not_allowed: 'byggvir_not_listed',
  conflict: 'byggvir_sign_in_again_text',
  other_server_failed: 'byggvir_unread',
}

export const comparing: Problems = { ...reading, not_found: 'problem_not_found' }

export const adding: Problems = {
  ...reading,
  conflict: 'problem_conflict',
  deleted: 'recipe_list_gone',
}

const aboutTheSource: readonly (RefusalCode | undefined)[] = ['conflict', 'not_allowed', 'not_found']

export const telling = async <Value>(act: () => Promise<Value>, onRefused: () => void): Promise<Value> => {
  try {
    return await act()
  } catch (failure) {
    if (aboutTheSource.includes(codeOf(failure))) onRefused()
    throw failure
  }
}
