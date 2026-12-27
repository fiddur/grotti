import { encode } from 'uqr'

const QUIET = 2

export const Qr = ({ text, label }: { text: string; label: string }) => {
  const { data, size } = encode(text, { border: 0 })
  const dark = data
    .flatMap((row, y) => row.map((is_dark, x) => (is_dark ? `M${x + QUIET} ${y + QUIET}h1v1h-1z` : '')))
    .join('')

  return (
    <svg
      class="qr"
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size + 2 * QUIET} ${size + 2 * QUIET}`}
      shape-rendering="crispEdges"
    >
      <path d={dark} />
    </svg>
  )
}
