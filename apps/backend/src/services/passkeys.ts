import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
  WebAuthnCredential,
} from '@simplewebauthn/server'

import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { isoBase64URL } from '@simplewebauthn/server/helpers'
import { and, eq } from 'drizzle-orm'

import type { Database } from '../db/client.ts'

import { account, passkey } from '../db/schema.ts'
import { refused } from '../refusal.ts'
import { newId } from '../tokens.ts'
import { keepChallenge, spendChallenge } from './challenges.ts'
import { settingsOf } from './settings.ts'
import { partyOf } from './ways.ts'

const ED25519 = -8
const ES256 = -7
const RS256 = -257

const transports = ['ble', 'cable', 'hybrid', 'internal', 'nfc', 'smart-card', 'usb'] as const

const knownTransports = (reported: readonly string[]) =>
  transports.filter((known) => reported.includes(known))

const party = (db: Database, address?: string) => {
  const found = partyOf(address ?? settingsOf(db).address)
  if (found === undefined) throw refused('conflict', 'The server does not know its own address yet')

  return found
}

const challengeIn = (client_data: string): string => {
  try {
    const read: unknown = JSON.parse(Buffer.from(client_data, 'base64url').toString('utf8'))
    if (
      typeof read === 'object' &&
      read !== null &&
      'challenge' in read &&
      typeof read.challenge === 'string'
    ) {
      return read.challenge
    }
  } catch {
    throw refused('bad_request', 'The passkey answer cannot be read')
  }
  throw refused('bad_request', 'The passkey answer has no challenge')
}

const accepted = async <Verified>(verifying: Promise<Verified>, otherwise: Error): Promise<Verified> =>
  verifying.catch(() => {
    throw otherwise
  })

export interface Registering {
  purpose: string
  person: { id: string; name: string }
  address?: string
}

export const registrationOptions = async (
  db: Database,
  { purpose, person, address }: Registering,
  now: Date,
) => {
  const held = db.select().from(passkey).where(eq(passkey.account_id, person.id)).all()
  const { id: rpID } = party(db, address)
  const options = await generateRegistrationOptions({
    rpName: settingsOf(db).name,
    rpID,
    userName: person.name,
    userDisplayName: person.name,
    userID: new TextEncoder().encode(person.id),
    attestationType: 'none',
    supportedAlgorithmIDs: [ED25519, ES256, RS256],
    excludeCredentials: held
      .filter(({ rp_id }) => rp_id === rpID)
      .map(({ credential_id }) => ({ id: credential_id })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
  })
  keepChallenge(db, { challenge: options.challenge, purpose: `passkey ${purpose}`, nonce: person.id }, now)

  return options
}

export interface NewPasskey {
  person_id: string
  credential: WebAuthnCredential
  rp_id: string
}

export const readRegistration = async (
  db: Database,
  { purpose, response, address }: { purpose: string; response: RegistrationResponseJSON; address?: string },
  now: Date,
): Promise<NewPasskey> => {
  const { id, origin } = party(db, address)
  const spent = spendChallenge(db, challengeIn(response.response.clientDataJSON), `passkey ${purpose}`, now)
  const rejected = refused('bad_request', 'The passkey was not accepted. Try again')
  if (spent === undefined || spent.nonce === null) throw rejected

  const verified = await accepted(
    verifyRegistrationResponse({
      response,
      expectedChallenge: spent.challenge,
      expectedOrigin: origin,
      expectedRPID: id,
      requireUserVerification: false,
    }),
    rejected,
  )
  if (!verified.verified) throw rejected

  return { person_id: spent.nonce, credential: verified.registrationInfo.credential, rp_id: id }
}

export const savePasskey = (
  db: Database,
  { person_id, credential, rp_id }: NewPasskey,
  { name, at }: { name: string; at: string },
): void => {
  if (db.select().from(passkey).where(eq(passkey.credential_id, credential.id)).get() !== undefined) {
    throw refused('conflict', 'This passkey is saved already')
  }
  db.insert(passkey)
    .values({
      id: newId(),
      account_id: person_id,
      credential_id: credential.id,
      rp_id,
      public_key: isoBase64URL.fromBuffer(credential.publicKey),
      counter: credential.counter,
      transports: credential.transports?.join(',') ?? null,
      name,
      created_at: at,
    })
    .run()
}

export const signInOptions = async (db: Database, now: Date) => {
  const options = await generateAuthenticationOptions({
    rpID: party(db).id,
    userVerification: 'preferred',
  })
  keepChallenge(db, { challenge: options.challenge, purpose: 'passkey sign_in' }, now)

  return options
}

export const accountByPasskey = async (
  db: Database,
  response: AuthenticationResponseJSON,
  now: Date,
): Promise<string> => {
  const { id, origin } = party(db)
  const spent = spendChallenge(db, challengeIn(response.response.clientDataJSON), 'passkey sign_in', now)
  if (spent === undefined) throw refused('bad_request', 'That took too long. Try again')

  const unknown = refused('not_found', 'The server does not know this passkey')
  const found = db
    .select({ passkey, account })
    .from(passkey)
    .innerJoin(account, eq(account.id, passkey.account_id))
    .where(and(eq(passkey.credential_id, response.id), eq(passkey.rp_id, id)))
    .get()
  if (found === undefined) throw unknown

  const { credential_id, public_key, counter, transports: kept } = found.passkey
  const verified = await accepted(
    verifyAuthenticationResponse({
      response,
      expectedChallenge: spent.challenge,
      expectedOrigin: origin,
      expectedRPID: id,
      requireUserVerification: false,
      credential: {
        id: credential_id,
        publicKey: isoBase64URL.toBuffer(public_key),
        counter,
        transports: knownTransports(kept?.split(',') ?? []),
      },
    }),
    unknown,
  )
  if (!verified.verified) throw unknown
  if (found.account.paused_at !== null) throw refused('not_allowed', 'The account is paused')

  db.update(passkey)
    .set({ counter: verified.authenticationInfo.newCounter, last_used_at: now.toISOString() })
    .where(eq(passkey.id, found.passkey.id))
    .run()

  return found.account.id
}
