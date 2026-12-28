import { createHash, randomBytes, randomUUID } from 'node:crypto'

const TOKEN_BYTES = 32

export const digestOf = (token: string): string => createHash('sha256').update(token).digest('hex')

export const mintToken = (prefix = ''): { token: string; token_hash: string } => {
  const token = `${prefix}${randomBytes(TOKEN_BYTES).toString('base64url')}`

  return { token, token_hash: digestOf(token) }
}

export const newId = (): string => randomUUID()
