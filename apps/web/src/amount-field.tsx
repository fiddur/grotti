import type { Quantity } from '@grotti/shared'

import { readQuantity } from '@grotti/shared'
import { useId, useLayoutEffect, useState } from 'preact/hooks'

import type { Here } from './here.ts'

import { Problem, TextField } from './form.tsx'
import { useTyped } from './use-typed.ts'

export const AmountField = ({
  here: { say },
  label,
  now,
  said,
  small = false,
  is_faint = false,
  onAmount,
  onGoing,
}: {
  here: Here
  label: string
  now: string
  said?: string
  small?: boolean
  is_faint?: boolean
  onAmount: (quantity: Quantity | null) => void
  onGoing?: (text: string | undefined) => void
}) => {
  const [isWrong, setWrong] = useState(false)
  const problem = useId()
  const { value, going, write, save } = useTyped({
    now,
    said,
    send: (text) => {
      const quantity = text === '' ? null : readQuantity(text)
      setWrong(quantity === undefined)
      if (quantity === undefined) return false
      onAmount(quantity)

      return true
    },
    onSame: () => setWrong(false),
  })

  useLayoutEffect(() => onGoing?.(going), [going])

  return (
    <form
      data-saves
      class={[small ? 'small-amount' : '', is_faint ? 'faint' : ''].join(' ').trim() || undefined}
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
