import { z } from 'zod'

import { change, IdSchema, NewIdSchema } from '../schemas/common.ts'
import { WrittenSchema } from '../schemas/lists.ts'
import { area } from './define.ts'

export const comments = area({
  add_comment: {
    method: 'POST',
    path: '/api/comments',
    about: 'Write a comment on an item or on a thing in the pantry. Give item_id or thing_id.',
    needs: { one_of: ['lists:write', 'pantry:write'] },
    reads: false,
    input: z.object({
      id: NewIdSchema.optional(),
      item_id: IdSchema.optional(),
      thing_id: IdSchema.optional(),
      text: z.string().trim().min(1).max(2000),
      change,
    }),
    output: WrittenSchema,
  },
  delete_comment: {
    method: 'POST',
    path: '/api/comments/{comment_id}/delete',
    about: 'Delete a comment that the person wrote.',
    needs: { one_of: ['lists:write', 'pantry:write'] },
    reads: false,
    input: z.object({ comment_id: IdSchema, change }),
    output: WrittenSchema,
  },
})
