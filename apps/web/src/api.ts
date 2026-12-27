import type { InputOf, OperationName, OutputOf } from '@grotti/shared'

import { requestFor } from '@grotti/shared'

export const call = async <Name extends OperationName>(
  name: Name,
  input: InputOf<Name>,
): Promise<OutputOf<Name>> => {
  const { method, url, body } = requestFor(name, input)
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    ...(body === undefined ? {} : { body, headers: { 'content-type': 'application/json' } }),
  })
  if (!response.ok) throw new Error(`${name} answered ${response.status}`)

  return response.json()
}

export const api = {
  getVersion: () => call('get_version', {}),
  getChangelog: () => call('get_changelog', {}),
}
