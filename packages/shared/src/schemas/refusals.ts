import { z } from 'zod'

import type { RefusalCode } from '../refusals.ts'

import { refusals } from '../refusals.ts'
import { named } from './named.ts'

const isCode = (code: string): code is RefusalCode => code in refusals

export const RefusalSchema = named(
  'Refusal',
  'Why it was not done. What does not exist and what the caller may not see both give not_found',
  z.object({
    error: z.enum(Object.keys(refusals).filter(isCode)),
    message: z.string().optional().describe('In English, for whoever writes the app'),
  }),
)
