import type { Quantity } from '@grotti/shared'

import { readQuantity } from '@grotti/shared'
import { useEffect, useId, useState } from 'preact/hooks'

import type { Here } from './here.ts'
import type { Typing } from './typed.ts'

import { Problem, TextField } from './form.tsx'
import { afterChange, asSent, textIn, toSend, typedInto } from './typed.ts'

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
  const [typing, setTyping] = useState<Typing>()
  const [isWrong, setWrong] = useState(false)
  const problem = useId()
  const value = textIn(typing, now)
  const write = (text: string) => setTyping((typed) => typedInto(typed, text, now))

  useEffect(() => setTyping((typed) => afterChange(typed, now)), [now])

  const save = () => {
    const text = toSend(typing, now)
    if (text === undefined) {
      setWrong(false)

      return typing?.is_sent === true ? undefined : setTyping(undefined)
    }
    const quantity = text === '' ? null : readQuantity(text)
    setWrong(quantity === undefined)
    if (quantity === undefined) return undefined
    setTyping(asSent(text, now))

    return onAmount(quantity)
  }

  useEffect(() => {
    const saveHidden = () => {
      if (document.visibilityState === 'hidden') save()
    }
    document.addEventListener('visibilitychange', saveHidden)

    return () => document.removeEventListener('visibilitychange', saveHidden)
  })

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
          value={value}
          placeholder={say('amount')}
          autocomplete="off"
          maxLength={60}
          onInput={({ currentTarget }) => write(currentTarget.value)}
        />
      ) : (
        <TextField
          label={label}
          value={value}
          onValue={write}
          autocomplete="off"
          maxLength={60}
          aria-invalid={isWrong}
        />
      )}
      {isWrong ? (
        <div id={problem}>
          <Problem>{say('amount_wrong')}</Problem>
        </div>
      ) : null}
    </form>
  )
}
