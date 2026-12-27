import type { Say } from '@grotti/shared'

import { useId, useRef, useState } from 'preact/hooks'

import { Icon } from '../icons.tsx'

export const CopyField = ({ label, value, say }: { label: string; value: string; say: Say }) => {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState(false)
  const select = () => field.current?.select()
  const copy = () => {
    select()
    navigator.clipboard?.writeText(value).then(() => setCopied(true), select)
  }

  return (
    <div class="field">
      <label for={id}>{label}</label>
      <div class="beside">
        <input id={id} ref={field} readOnly value={value} onFocus={select} />
        <button type="button" onClick={copy}>
          <Icon name={copied ? 'tick' : 'copy'} />
          <span aria-live="polite">{say(copied ? 'copied' : 'copy')}</span>
        </button>
      </div>
    </div>
  )
}
