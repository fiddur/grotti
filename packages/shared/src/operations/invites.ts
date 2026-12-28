import { z } from 'zod'

import { DoneSchema, IdSchema, LangSchema } from '../schemas/common.ts'
import {
  InviteOfferSchema,
  InvitesSchema,
  InviteTargetSchema,
  JoinedSchema,
  NewInviteSchema,
} from '../schemas/households.ts'
import { area } from './define.ts'

const TokenSchema = z.string().min(20).max(200).describe('The last part of the invitation’s link')

export const invites = area({
  create_invite: {
    method: 'POST',
    path: '/api/invites',
    about:
      'Make a link that lets someone into the server, a household or a list. It works for one person, or with for_many for everyone who gets it. It works for 7 days, as long as the one who made it could still make it. With an email address it is also sent there, if the server can send email. To a household: for those who run it. To a list: for everyone who sees it. To the server: for admins. An app needs the right lists:write too for a list, and server:write for the server.',
    needs: { all: ['households:write'] },
    reads: false,
    asks_others: true,
    input: z.object({
      to: InviteTargetSchema,
      household_id: IdSchema.optional().describe('For an invitation to a household'),
      list_id: IdSchema.optional().describe('For an invitation to a list'),
      for_many: z
        .boolean()
        .optional()
        .describe(
          'Let everyone who has the link join, such as a family chat. Only for a household, and not together with email. It also stops working when someone who is in the household, or a guest on one of its lists, is removed or paused, or leaves the household',
        ),
      email: z.email().max(200).optional(),
      lang: LangSchema.optional().describe('The language of the email'),
    }),
    output: NewInviteSchema,
  },
  list_invites: {
    method: 'GET',
    path: '/api/invites',
    about:
      'Invitations that still work, to one household, to one list, or without either those to the server. For a list, those who cannot manage it see only the ones they made. Links are not shown again. An app needs the same rights as in create_invite.',
    needs: { all: ['households:write'] },
    reads: true,
    input: z.object({ household_id: IdSchema.optional(), list_id: IdSchema.optional() }),
    output: InvitesSchema,
  },
  revoke_invite: {
    method: 'DELETE',
    path: '/api/invites/{invite_id}',
    about:
      'Stop an invitation from working. Someone who has already joined stays. An app needs the same rights as in create_invite.',
    needs: { all: ['households:write'] },
    reads: false,
    input: z.object({ invite_id: IdSchema }),
    output: DoneSchema,
  },
  read_invite: {
    method: 'POST',
    path: '/api/invites/read',
    about: 'What an invitation gives, and who made it, before accepting it.',
    needs: 'nothing',
    reads: true,
    input: z.object({ token: TokenSchema }),
    output: InviteOfferSchema,
  },
  accept_invite: {
    method: 'POST',
    path: '/api/invites/accept',
    about:
      'Join with an invitation, as the person who is signed in. The link then stops working, unless it is for many or they were in already.',
    needs: { all: ['account:write'] },
    reads: false,
    input: z.object({ token: TokenSchema }),
    output: JoinedSchema,
  },
})
