import type { Author, Person } from '@grotti/shared'

const colors = ['blue', 'rust', 'violet', 'plum', 'olive'] as const

const colorOf = (id: string) =>
  colors[Array.from(id).reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7) % colors.length]

const accountOf = (person: Person | Author): string =>
  'account_id' in person ? (person.account_id ?? person.id) : person.id

export const Avatar = ({ person }: { person: Person | Author }) => (
  <span
    class="avatar"
    style={{ background: `var(--person-${colorOf(accountOf(person))})` }}
    aria-hidden="true"
  >
    {person.name.charAt(0).toUpperCase()}
  </span>
)
