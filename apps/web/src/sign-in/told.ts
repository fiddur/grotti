import type { Say } from '@grotti/shared'

import { signInProblems } from '@grotti/shared'

export const takeParam = (name: string): string | null => {
  const here = new URL(location.href)
  const value = here.searchParams.get(name)
  if (value !== null) {
    here.searchParams.delete(name)
    history.replaceState(history.state, '', here)
  }

  return value
}

export const signInProblem = (say: Say): string | undefined => {
  const told = takeParam('problem')
  const problem = signInProblems.find((one) => one === told)

  return problem === undefined ? undefined : say(`problem_${problem}`)
}
