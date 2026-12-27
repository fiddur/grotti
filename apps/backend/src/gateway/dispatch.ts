import type { OperationName } from '@grotti/shared/operations'

import { meets } from '@grotti/shared'
import { isBuilt, operationNamed } from '@grotti/shared/operations'
import { ChangeStampSchema } from '@grotti/shared/schemas'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'

import type { Call, Handler } from './handler.ts'
import type { Viewer } from './viewer.ts'

import { sentChange } from '../db/schema.ts'
import { handlers } from '../handlers/index.ts'
import { refused } from '../refusal.ts'

const StampedSchema = z.object({ change: ChangeStampSchema })

const senderOf = ({ account, connection }: Viewer): string => `${account.id}/${connection?.id ?? ''}`

const permit = (viewer: Viewer | null, name: OperationName): void => {
  const { needs } = operationNamed(name)
  if (needs === 'nothing') return
  if (viewer === null) throw refused('not_signed_in')
  if (!meets(needs, viewer.rights)) {
    throw refused(
      'not_allowed',
      `Needs ${typeof needs === 'string' ? needs : Object.values(needs).flat().join(', ')}`,
    )
  }
}

export const runHandler = async (
  call: Call,
  name: OperationName,
  handler: Handler,
  raw: unknown,
): Promise<unknown> => {
  const { db } = call.deps
  const { reads, input } = handler.operation
  const change_id = 'change' in input.shape ? StampedSchema.safeParse(raw).data?.change.id : undefined
  const sent =
    change_id === undefined || call.viewer === null
      ? undefined
      : { sender: senderOf(call.viewer), id: change_id }

  const earlier = () => {
    if (sent === undefined) return undefined
    const found = db
      .select()
      .from(sentChange)
      .where(and(eq(sentChange.sender, sent.sender), eq(sentChange.id, sent.id)))
      .get()
    if (found !== undefined && found.operation !== name) {
      throw refused('conflict', 'This change id has been used for something else')
    }

    return found
  }

  const answered = earlier()
  if (answered !== undefined) return answered.answer

  const finish = await handler.start(call, raw)
  if (reads) return finish()

  return db.transaction(
    () => {
      const meanwhile = earlier()
      if (meanwhile !== undefined) return meanwhile.answer

      const answer = finish()
      if (sent !== undefined) {
        db.insert(sentChange)
          .values({ ...sent, operation: name, answer, received_at: call.now.toISOString() })
          .run()
      }

      return answer
    },
    { behavior: 'immediate' },
  )
}

export const dispatch = async (call: Call, name: OperationName, raw: unknown): Promise<unknown> => {
  permit(call.viewer, name)
  if (!isBuilt(name)) throw refused('not_built', 'This version of Grotti cannot do this yet')

  return runHandler(call, name, handlers[name], raw)
}
