import type { FastifyInstance } from 'fastify'

import type { Deps } from '../deps.ts'

import { pictureById } from '../services/pictures.ts'

export const registerPictureRoute = (app: FastifyInstance, { db }: Deps): void => {
  app.get<{ Params: { id: string } }>('/api/pictures/:id', (request, reply) => {
    const found = pictureById(db, request.params.id)
    if (found === undefined) {
      return reply.code(404).header('cache-control', 'no-store').send({ error: 'not_found' })
    }

    return reply
      .type(found.type)
      .header('cache-control', 'private, max-age=31536000, immutable')
      .send(found.content)
  })
}
