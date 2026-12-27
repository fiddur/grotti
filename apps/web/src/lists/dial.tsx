import type { ListSummary } from '@grotti/shared'

const MOST = 14
const DASH = 0.82

const partsOf = ({ left, ticked }: Pick<ListSummary, 'left' | 'ticked'>) => {
  const all = left + ticked
  const parts = Math.min(Math.max(all, 1), MOST)
  const share = all === 0 ? 0 : (ticked / all) * parts
  const done = left === 0 ? Math.round(share) : Math.min(Math.ceil(share), parts - 1)

  return { parts, done: ticked === 0 ? 0 : Math.max(done, parts === 1 ? 0 : 1) }
}

const dashes = (parts: number, drawn: number): string =>
  drawn === parts && parts === 1
    ? 'none'
    : `${Array.from({ length: drawn }, () => `${DASH} ${1 - DASH}`).join(' ')} 0 ${parts}`

const Ring = ({ kind, parts, drawn }: { kind: string; parts: number; drawn: number }) => (
  <circle
    class={kind}
    cx="24"
    cy="24"
    r="20"
    pathLength={parts}
    stroke-dasharray={dashes(parts, drawn)}
    transform="rotate(-88 24 24)"
  />
)

export const Dial = ({ list }: { list: Pick<ListSummary, 'left' | 'ticked'> }) => {
  const { parts, done } = partsOf(list)

  return (
    <span class="dial" aria-hidden="true">
      <svg viewBox="0 0 48 48">
        <Ring kind="track" parts={parts} drawn={parts} />
        {done === 0 ? null : <Ring kind="done" parts={parts} drawn={done} />}
      </svg>
      <span>{list.left}</span>
    </span>
  )
}
