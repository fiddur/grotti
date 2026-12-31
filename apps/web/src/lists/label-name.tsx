import type { Label } from '@grotti/shared'

export const LabelName = ({ label: { name, emoji } }: { label: Pick<Label, 'name' | 'emoji'> }) => (
  <>
    {emoji === null ? null : (
      <span class="before-name" aria-hidden="true">
        {emoji}
      </span>
    )}
    {name}
  </>
)
