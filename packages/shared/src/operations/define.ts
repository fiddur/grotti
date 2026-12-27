import type { z } from 'zod'

import type { Needs } from '../rights.ts'

export interface Operation {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  path: `/api/${string}`
  about: string
  needs: Needs
  reads: boolean
  asks_others?: true
  input: z.ZodObject
  output: z.ZodType
}

export const area = <const Operations extends Record<string, Operation>>(operations: Operations) => operations
