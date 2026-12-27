import type { Say } from '@grotti/shared'

import { useRef, useState } from 'preact/hooks'

import { Button } from './form.tsx'

export const Copy = ({ label, text, say }: { label: string; text: string; say: Say }) => {
  const field = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    field.current?.select()
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div class="copy">
      <input
        ref={field}
        readOnly
        aria-label={label}
        value={text}
        onFocus={(event) => event.currentTarget.select()}
      />
      <Button icon={copied ? 'tick' : 'copy'} onClick={() => void copy()}>
        <span aria-live="polite">{say(copied ? 'copied' : 'copy')}</span>
      </Button>
    </div>
  )
}

export const CopyField = ({ label, text, say }: { label: string; text: string; say: Say }) => (
  <div class="field">
    <span class="as-label">{label}</span>
    <Copy label={label} text={text} say={say} />
  </div>
)
