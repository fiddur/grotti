import type { Author, Person } from '@grotti/shared'

import { createContext } from 'preact'
import { useContext, useEffect, useState } from 'preact/hooks'

import type { Faces } from './faces.ts'

import { pictureOf } from './faces.ts'

const colors = ['blue', 'rust', 'violet', 'plum', 'olive'] as const

const colorOf = (id: string) =>
  colors[Array.from(id).reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7) % colors.length]

const accountOf = (person: Person | Author): string =>
  'account_id' in person ? (person.account_id ?? person.id) : person.id

export const KnownFaces = createContext<{ known: Faces; has_contact: boolean }>({
  known: new Map(),
  has_contact: false,
})

export const Avatar = ({ person, large = false }: { person: Person | Author; large?: boolean }) => {
  const { known, has_contact } = useContext(KnownFaces)
  const picture = pictureOf(known, person)
  const [missing, setMissing] = useState<string>()
  useEffect(() => {
    if (has_contact) setMissing(undefined)
  }, [has_contact])

  return (
    <span
      class={large ? 'avatar large' : 'avatar'}
      style={{ background: `var(--person-${colorOf(accountOf(person))})` }}
      aria-hidden="true"
    >
      {picture === undefined || picture === missing ? (
        person.name.charAt(0).toUpperCase()
      ) : (
        <img key={picture} src={`/api/pictures/${picture}`} alt="" onError={() => setMissing(picture)} />
      )}
    </span>
  )
}
