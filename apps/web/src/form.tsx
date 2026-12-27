import type { ComponentChildren, JSX } from 'preact'

import { useId } from 'preact/hooks'

import type { IconName } from './icons.tsx'
import type { Doing } from './use.ts'

import { focusNow } from './focus-now.ts'
import { Icon } from './icons.tsx'

export const Button = ({
  look = 'plain',
  icon,
  children,
  label,
  busy = false,
  off = false,
  focused = false,
  type = 'button',
  onClick,
}: {
  look?: 'main' | 'plain' | 'quiet' | 'danger'
  icon?: IconName
  children: ComponentChildren
  label?: string
  busy?: boolean
  off?: boolean
  focused?: boolean
  type?: 'button' | 'submit'
  onClick?: () => void
}) => (
  <button
    type={type}
    class={`button ${look}`}
    ref={focused ? focusNow : undefined}
    aria-label={label}
    aria-disabled={busy || off || undefined}
    onClick={(event) => {
      if (busy || off) event.preventDefault()
      else onClick?.()
    }}
  >
    {icon === undefined ? null : <Icon name={icon} />}
    {children}
  </button>
)

export const Problem = ({ children }: { children: ComponentChildren }) => (
  <p class="problem" role="alert">
    {children}
  </p>
)

export const Form = ({
  doing: { problem },
  onSubmit,
  children,
}: {
  doing: Pick<Doing, 'problem'>
  onSubmit: () => void
  children: ComponentChildren
}) => (
  <form
    onSubmit={(event) => {
      event.preventDefault()
      onSubmit()
    }}
  >
    {children}
    {problem === undefined ? null : <Problem>{problem}</Problem>}
  </form>
)

type InputFields = Pick<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  | 'type'
  | 'autocomplete'
  | 'required'
  | 'placeholder'
  | 'maxLength'
  | 'inputMode'
  | 'pattern'
  | 'readOnly'
  | 'min'
  | 'max'
>

export const TextField = ({
  label,
  hint,
  value,
  onValue,
  onLeave,
  options,
  ...input
}: InputFields & {
  label: string
  hint?: string
  value: string
  onValue?: (value: string) => void
  onLeave?: () => void
  options?: string[]
}) => {
  const id = useId()

  return (
    <div class="field">
      <label for={id}>{label}</label>
      <input
        maxLength={200}
        {...input}
        id={id}
        value={value}
        list={options === undefined ? undefined : `${id}-options`}
        aria-describedby={hint === undefined ? undefined : `${id}-hint`}
        onInput={(event) => onValue?.(event.currentTarget.value)}
        onBlur={onLeave}
      />
      {options === undefined ? null : (
        <datalist id={`${id}-options`}>
          {options.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      )}
      {hint === undefined ? null : (
        <p class="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  )
}

export const Choice = <Value extends string>({
  label,
  hint,
  value,
  options,
  onValue,
  busy = false,
}: {
  label: string
  hint?: string
  value: Value
  options: readonly { value: Value; label: string }[]
  onValue: (value: Value) => void
  busy?: boolean
}) => {
  const id = useId()

  return (
    <div class="field">
      <label for={id}>{label}</label>
      <select
        id={id}
        value={value}
        aria-disabled={busy || undefined}
        aria-describedby={hint === undefined ? undefined : `${id}-hint`}
        onChange={(event) => {
          const chosen = options.find((option) => option.value === event.currentTarget.value)
          event.currentTarget.value = value
          if (chosen !== undefined && !busy) onValue(chosen.value)
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint === undefined ? null : (
        <p class="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  )
}

export const Switch = ({
  label,
  hint,
  on,
  busy = false,
  onChange,
}: {
  label: string
  hint?: string
  on: boolean
  busy?: boolean
  onChange: (on: boolean) => void
}) => {
  const id = useId()

  return (
    <div class="switch">
      <div>
        <label for={id}>{label}</label>
        {hint === undefined ? null : (
          <p class="hint" id={`${id}-hint`}>
            {hint}
          </p>
        )}
      </div>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={on}
        aria-disabled={busy || undefined}
        aria-describedby={hint === undefined ? undefined : `${id}-hint`}
        onChange={(event) => {
          const wanted = event.currentTarget.checked
          event.currentTarget.checked = on
          if (!busy) onChange(wanted)
        }}
      />
    </div>
  )
}
