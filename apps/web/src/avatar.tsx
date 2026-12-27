import type { Person } from '@grotti/shared'

const colors = ['blue', 'rust', 'violet', 'plum', 'olive'] as const

const colorOf = (id: string) =>
  colors[Array.from(id).reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7) % colors.length]

export const Avatar = ({ person: { id, name } }: { person: Person }) => (
  <span class="avatar" style={{ background: `var(--person-${colorOf(id)})` }} aria-hidden="true">
    {name.charAt(0).toUpperCase()}
  </span>
)
