import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server'

import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'

const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest()

const sized = (major: number, length: number): Buffer => {
  if (length < 24) return Buffer.from([(major << 5) | length])
  if (length < 256) return Buffer.from([(major << 5) | 24, length])

  return Buffer.from([(major << 5) | 25, length >> 8, length & 255])
}

const cborText = (value: string) => Buffer.concat([sized(3, value.length), Buffer.from(value)])

const cborBytes = (value: Buffer) => Buffer.concat([sized(2, value.length), value])

const USER_PRESENT_AND_VERIFIED = 0x05

const HAS_KEY = 0x40

export const createAuthenticator = (origin: string) => {
  const rp_id = new URL(origin).hostname
  const credential_id = randomBytes(16)
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const { x = '', y = '' } = publicKey.export({ format: 'jwk' })
  const cose = Buffer.concat([
    Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]),
    cborBytes(Buffer.from(x, 'base64url')),
    Buffer.from([0x22]),
    cborBytes(Buffer.from(y, 'base64url')),
  ])
  const signs = { count: 0 }

  const data = (flags: number, ...more: Buffer[]) => {
    signs.count += 1
    const count = Buffer.alloc(4)
    count.writeUInt32BE(signs.count)

    return Buffer.concat([sha256(rp_id), Buffer.from([flags]), count, ...more])
  }

  const clientData = (type: 'webauthn.create' | 'webauthn.get', challenge: string) =>
    Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }))

  const id = credential_id.toString('base64url')

  return {
    register: ({ challenge }: PublicKeyCredentialCreationOptionsJSON): RegistrationResponseJSON => {
      const auth_data = data(
        USER_PRESENT_AND_VERIFIED | HAS_KEY,
        Buffer.alloc(16),
        Buffer.from([0, credential_id.length]),
        credential_id,
        cose,
      )
      const attestation = Buffer.concat([
        Buffer.from([0xa3]),
        cborText('fmt'),
        cborText('none'),
        cborText('attStmt'),
        Buffer.from([0xa0]),
        cborText('authData'),
        cborBytes(auth_data),
      ])

      return {
        id,
        rawId: id,
        type: 'public-key',
        clientExtensionResults: {},
        response: {
          clientDataJSON: clientData('webauthn.create', challenge).toString('base64url'),
          attestationObject: attestation.toString('base64url'),
          transports: ['internal'],
        },
      }
    },
    signIn: ({ challenge }: PublicKeyCredentialRequestOptionsJSON): AuthenticationResponseJSON => {
      const auth_data = data(USER_PRESENT_AND_VERIFIED)
      const client_data = clientData('webauthn.get', challenge)
      const signature = sign('sha256', Buffer.concat([auth_data, sha256(client_data)]), privateKey)

      return {
        id,
        rawId: id,
        type: 'public-key',
        clientExtensionResults: {},
        response: {
          clientDataJSON: client_data.toString('base64url'),
          authenticatorData: auth_data.toString('base64url'),
          signature: signature.toString('base64url'),
        },
      }
    },
  }
}
