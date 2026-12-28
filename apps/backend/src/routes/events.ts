import type { FastifyInstance, FastifyRequest } from 'fastify'

import { IdSchema } from '@grotti/shared/schemas'
import { PassThrough } from 'node:stream'
import { z } from 'zod'

import type { Deps } from '../deps.ts'
import type { Send } from '../services/stream.ts'

import { keepSession } from '../gateway/cookies.ts'
import { callOf, refuseOldApp } from '../gateway/request.ts'
import { refused } from '../refusal.ts'
import { noteHere } from '../services/accounts.ts'
import { createStream, mayStream } from '../services/stream.ts'

const BEAT_EVERY = 25 * 1000

const PULSE_EVERY = 5 * 1000

const LAST_WORDS = 5 * 1000

const NumberSchema = z
  .string()
  .regex(/^\d{1,15}$/)
  .transform(Number)

const AskedSchema = z.object({
  after: NumberSchema.optional(),
  open: IdSchema.optional(),
  stream: IdSchema.optional(),
})

const EndedSchema = z.object({ stream: IdSchema })

const askedIn = ({ query, headers }: FastifyRequest): z.output<typeof AskedSchema> => {
  const asked = AskedSchema.safeParse(query)
  if (!asked.success) throw refused('bad_request', z.prettifyError(asked.error))
  const last = NumberSchema.safeParse(headers['last-event-id'])

  return last.success ? { ...asked.data, after: last.data } : asked.data
}

export const registerEventsRoute = (app: FastifyInstance, deps: Deps): void => {
  app.addHook('onResponse', (request, _reply, done) => {
    if (request.method !== 'GET' || request.url.startsWith('/api/auth/')) deps.live.wake()
    done()
  })
  app.addHook('preClose', (done) => {
    deps.live.close()
    done()
  })

  app.post('/api/events/end', (request, reply) => {
    const { viewer } = callOf(deps, request)
    const asked = EndedSchema.safeParse(request.query)
    if (!asked.success) throw refused('bad_request', z.prettifyError(asked.error))
    if (viewer !== null) deps.live.end(viewer.account.id, asked.data.stream)

    return reply.code(204).send()
  })

  app.route({
    method: 'GET',
    url: '/api/events',
    exposeHeadRoute: false,
    handler: (request, reply) => {
      refuseOldApp(request)
      const { viewer, now } = callOf(deps, request)
      if (viewer === null) throw refused('not_signed_in')
      if (!mayStream(viewer)) throw refused('not_allowed', 'Needs lists:read or pantry:read')
      const { after, open = null, stream: id = null } = askedIn(request)
      const isOwnApp = viewer.connection === null || viewer.connection.kind === 'phone'

      noteHere(deps.db, viewer.account.id, now)
      if (viewer.connection === null) keepSession(deps, request, reply, now)

      const out = new PassThrough()
      const send: Send = (kind, data, seq) =>
        out.write(
          `event: ${kind}\n${seq === undefined ? '' : `id: ${seq}\n`}data: ${JSON.stringify(data)}\n\n`,
        )
      const end = () => {
        leave()
        out.end()
        setTimeout(() => out.destroy(), LAST_WORDS).unref()
      }
      const stream = createStream({ caller: () => callOf(deps, request), after, send, end })

      const safely = (run: () => void) => () => {
        if (out.writableEnded || out.writableNeedDrain) return
        try {
          run()
        } catch (failure) {
          request.log.error(failure)
          end()
        }
      }
      const look = safely(stream.look)
      const leave = deps.live.join({
        id,
        account_id: viewer.account.id,
        list_id: isOwnApp ? open : null,
        look,
        end,
      })
      const beating = setInterval(safely(stream.beat), BEAT_EVERY)
      const pulsing = setInterval(safely(stream.pulse), PULSE_EVERY)
      out.on('drain', look)
      out.on('close', () => {
        clearInterval(beating)
        clearInterval(pulsing)
        leave()
      })
      safely(stream.start)()

      return reply
        .type('text/event-stream; charset=utf-8')
        .header('cache-control', 'no-store')
        .header('x-accel-buffering', 'no')
        .send(out)
    },
  })
}
