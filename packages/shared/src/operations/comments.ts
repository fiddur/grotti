import { z } from 'zod'

import { IdSchema, NewIdSchema, sent } from '../schemas/common.ts'
import { WrittenSchema } from '../schemas/lists.ts'
import { area } from './define.ts'

export const comments = area({
  add_comment: {
    method: 'POST',
    path: '/api/comments',
    about:
      'Write a comment on an item or on a thing in the pantry. Give item_id, with the right lists:write, or thing_id, with pantry:write.',
    needs: { one_of: ['lists:write', 'pantry:write'] },
    reads: false,
    input: z.object({
      id: NewIdSchema.optional(),
      item_id: IdSchema.optional(),
      thing_id: IdSchema.optional(),
      text: z.string().trim().min(1).max(2000),
      ...sent,
    }),
    output: WrittenSchema,
  },
  delete_comment: {
    method: 'POST',
    path: '/api/comments/{comment_id}/delete',
    about:
      'Delete a comment that the person wrote. On an item it needs the right lists:write, and on a thing pantry:write.',
    needs: { one_of: ['lists:write', 'pantry:write'] },
    reads: false,
    input: z.object({ comment_id: IdSchema, ...sent }),
    output: WrittenSchema,
  },
})
