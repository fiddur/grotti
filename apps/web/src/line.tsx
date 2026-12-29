import type { IconName } from './icons.tsx'

import { Icon } from './icons.tsx'

export const Line = ({
  icon,
  title,
  text,
  off = false,
  onClick,
}: {
  icon: IconName
  title: string
  text: string
  off?: boolean
  onClick: () => void
}) => (
  <li>
    <button
      type="button"
      class="row"
      aria-disabled={off || undefined}
      onClick={() => {
        if (!off) onClick()
      }}
    >
      <Icon name={icon} />
      <span class="grow">
        <strong>{title}</strong>
        <small>{text}</small>
      </span>
    </button>
  </li>
)
