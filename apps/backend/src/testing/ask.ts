import type { InputOf, OperationName, OutputOf } from '@grotti/shared'

import type { Deps } from '../deps.ts'
import type { Someone } from './people.ts'

import { dispatch } from '../gateway/dispatch.ts'
import { refusalIn } from '../refusal.ts'

export const askingIn = (deps: Deps) => {
  const ask = async <Name extends OperationName>(
    someone: Someone | null,
    name: Name,
    input: InputOf<Name>,
  ): Promise<OutputOf<Name>> => {
    const caller = { deps, now: deps.now(), viewer: someone?.viewer() ?? null }

    return JSON.parse(JSON.stringify(await dispatch(caller, name, input)))
  }

  const answerTo = async <Name extends OperationName>(
    someone: Someone | null,
    name: Name,
    input: InputOf<Name>,
  ): Promise<string> =>
    ask(someone, name, input).then(
      () => 'yes',
      (failure: unknown) => refusalIn(failure)?.error ?? String(failure),
    )

  return { ask, answerTo }
}
