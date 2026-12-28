import type { ChangeStamp } from '@grotti/shared'
import type { OperationName } from '@grotti/shared/operations'

import { hasRight, meets } from '@grotti/shared'
import { isBuilt, operationNamed } from '@grotti/shared/operations'
import { ActingForSchema, ChangeStampSchema } from '@grotti/shared/schemas'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'

import type { Call, Caller, Handler } from './handler.ts'
import type { Viewer } from './viewer.ts'

import { sentChange } from '../db/schema.ts'
import { handlers } from '../handlers/index.ts'
import { refused } from '../refusal.ts'

const SentSchema = z.object({
  change: ChangeStampSchema.optional(),
  acting_for: ActingForSchema.optional(),
})

const senderOf = ({ account, connection }: Viewer): string =>
  connection === null || connection.kind === 'phone' ? account.id : `${account.id}/${connection.id}`

const madeOf = (now: Date, change: ChangeStamp | undefined): Call['made'] =>
  change === undefined
    ? { at: now.toISOString(), seen: 'everything' }
    : {
        at: new Date(Math.min(Date.parse(change.made_at), now.getTime())).toISOString(),
        seen: change.seen ?? 'everything',
      }

const permitActing = (viewer: Viewer | null): void => {
  if (!hasRight(viewer?.rights ?? [], 'people:act')) throw refused('not_allowed', 'Needs people:act')
}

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
  caller: Caller,
  name: OperationName,
  handler: Handler,
  raw: unknown,
): Promise<unknown> => {
  const { db } = caller.deps
  const { reads, input } = handler.operation
  const { change, acting_for } = 'change' in input.shape ? (SentSchema.safeParse(raw).data ?? {}) : {}
  if (acting_for !== undefined) permitActing(caller.viewer)

  const call = { ...caller, made: madeOf(caller.now, change), acting_for: acting_for ?? null }
  const sent =
    change === undefined || caller.viewer === null
      ? undefined
      : { sender: senderOf(caller.viewer), id: change.id }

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

export const dispatch = async (call: Caller, name: OperationName, raw: unknown): Promise<unknown> => {
  permit(call.viewer, name)
  if (!isBuilt(name)) throw refused('not_built', 'This version of Grotti cannot do this yet')

  return runHandler(call, name, handlers[name], raw)
}
