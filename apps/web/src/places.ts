import type { IconName } from './icons.tsx'

export interface Place {
  path: string
  name: IconName & ('lists' | 'pantry' | 'recipes' | 'household' | 'server' | 'account')
}

export const home: Place[] = [
  { path: '/', name: 'lists' },
  { path: '/pantry', name: 'pantry' },
  { path: '/recipes', name: 'recipes' },
  { path: '/household', name: 'household' },
]

export const own: Place[] = [
  { path: '/server', name: 'server' },
  { path: '/account', name: 'account' },
]
