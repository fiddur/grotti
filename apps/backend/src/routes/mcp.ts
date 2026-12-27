import type { OperationName } from '@grotti/shared/operations'
import type { CallToolResult, Tool } from '@modelcontextprotocol/server'
import type { FastifyInstance } from 'fastify'

import { meets } from '@grotti/shared'
import { toolSchema } from '@grotti/shared/openapi'
import { isBuilt, isOperation, operationNamed, operationNames } from '@grotti/shared/operations'
import { createMcpHandler, Server } from '@modelcontextprotocol/server'

import type { Deps } from '../deps.ts'
import type { Caller } from '../gateway/handler.ts'

import { dispatch } from '../gateway/dispatch.ts'
import { appViewer } from '../gateway/request.ts'
import { refusalIn, refused } from '../refusal.ts'
import { settingsOf } from '../services/settings.ts'
import { version } from '../version.ts'

const INSTRUCTIONS =
  'Grotti keeps shared shopping lists and a household’s pantry. Start with list_lists to see the lists, and list_households for the households. Write the amount and the unit in their own fields, never in the name.'

const TAKES_AWAY = /^(remove|delete|clear|leave|replace)_|^set_store_order$|^use_up$/

const titleOf = (name: string) => `${name.charAt(0).toUpperCase()}${name.slice(1).replaceAll('_', ' ')}`

const toolOf = (name: OperationName): Tool => {
  const { about, reads, method, asks_others } = operationNamed(name)

  return {
    name,
    title: titleOf(name),
    description: about,
    inputSchema: JSON.parse(JSON.stringify(toolSchema(name))),
    annotations: {
      readOnlyHint: reads,
      destructiveHint: method === 'DELETE' || TAKES_AWAY.test(name),
      openWorldHint: asks_others === true,
    },
  }
}

const textOf = (answer: unknown, isError: boolean): CallToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(answer) }],
  isError,
})

export const registerMcpRoute = (app: FastifyInstance, deps: Deps): void => {
  const tools = operationNames.filter(isBuilt).map((name) => ({ name, tool: toolOf(name) }))

  const serverFor = (call: Caller, onFailure: (failure: unknown) => void) => {
    const { viewer } = call
    const server = new Server(
      { name: 'grotti', title: 'Grotti', version },
      { capabilities: { tools: {} }, instructions: INSTRUCTIONS },
    )
    server.setRequestHandler('tools/list', () => ({
      tools: tools
        .filter(({ name }) => meets(operationNamed(name).needs, viewer?.rights ?? []))
        .map(({ tool }) => tool),
    }))
    server.setRequestHandler('tools/call', async ({ params }) => {
      try {
        if (!isOperation(params.name)) throw refused('not_found', `There is no tool called ${params.name}`)

        return textOf(await dispatch(call, params.name, params.arguments ?? {}), false)
      } catch (failure) {
        const refusal = refusalIn(failure)
        if (refusal === undefined) onFailure(failure)

        return textOf(refusal ?? { error: 'failed' }, true)
      }
    })

    return server
  }

  app.route({
    method: ['GET', 'POST', 'DELETE'],
    url: '/mcp',
    handler: async (request, reply) => {
      if (!settingsOf(deps.db).mcp_on) throw refused('not_found', 'MCP is switched off on this server')
      const now = deps.now()
      const viewer = appViewer(deps, request, now)
      if (viewer === null) throw refused('not_signed_in')

      const handler = createMcpHandler(
        () => serverFor({ deps, now, viewer }, (failure) => request.log.error(failure)),
        {
          responseMode: 'json',
          maxSubscriptions: 0,
          logger: {},
          onerror: (failure) => request.log.warn(failure),
        },
      )
      const headers = new Headers(
        Object.entries(request.headers).flatMap(([name, value]) =>
          typeof value === 'string' && name !== 'content-length' ? [[name, value]] : [],
        ),
      )
      const answer = await handler.fetch(
        new Request('http://localhost/mcp', {
          method: request.method,
          headers,
          body: request.method === 'POST' ? JSON.stringify(request.body) : null,
        }),
        { parsedBody: request.body },
      )

      return reply.send(answer)
    },
  })
}
