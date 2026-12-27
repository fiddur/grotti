import type { Quantity } from '@grotti/shared'

import { readQuantity } from '@grotti/shared'
import { useEffect, useId, useRef, useState } from 'preact/hooks'

import type { Here } from './here.ts'

import { Problem, TextField } from './form.tsx'

export const AmountField = ({
  here: { say },
  label,
  now,
  small = false,
  onAmount,
}: {
  here: Here
  label: string
  now: string
  small?: boolean
  onAmount: (quantity: Quantity | null) => void
}) => {
  const [text, setText] = useState(now)
  const [isWrong, setWrong] = useState(false)
  const settled = useRef({ text: now, isSent: false })
  const problem = useId()

  const followOthers = () => {
    settled.current = { text: now, isSent: false }
    setText(now)
  }

  useEffect(() => {
    if (text === settled.current.text) followOthers()
  }, [now])

  const save = () => {
    const wanted = text.trim()
    if (text === settled.current.text) {
      setWrong(false)

      return settled.current.isSent ? undefined : followOthers()
    }
    if (wanted === now) {
      setWrong(false)

      return followOthers()
    }
    const quantity = wanted === '' ? null : readQuantity(wanted)
    setWrong(quantity === undefined)
    if (quantity === undefined) return undefined
    settled.current = { text, isSent: true }

    return onAmount(quantity)
  }

  return (
    <form
      data-saves
      class={small ? 'small-amount' : undefined}
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
      onFocusOut={save}
    >
      {small ? (
        <input
          aria-label={label}
          aria-invalid={isWrong || undefined}
          aria-describedby={isWrong ? problem : undefined}
          value={text}
          placeholder={say('amount')}
          autocomplete="off"
          maxLength={60}
          onInput={({ currentTarget }) => setText(currentTarget.value)}
        />
      ) : (
        <TextField label={label} value={text} onValue={setText} autocomplete="off" maxLength={60} />
      )}
      {isWrong ? (
        <div id={problem}>
          <Problem>{say('amount_wrong')}</Problem>
        </div>
      ) : null}
    </form>
  )
}
