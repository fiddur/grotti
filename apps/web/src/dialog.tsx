import type { Say } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useId, useLayoutEffect, useRef } from 'preact/hooks'

import { Button } from './form.tsx'
import { Icon } from './icons.tsx'
import { useDoing } from './use.ts'

const heading = () => document.querySelector<HTMLElement>('main h1')

export const focusSomewhere = (before?: HTMLElement | null) => {
  if (document.activeElement !== document.body) return
  const now = heading()
  now?.focus({ preventScroll: now === before })
}

export const focusInPlace = () => {
  const before = heading()

  return () => {
    setTimeout(() => focusSomewhere(before))
  }
}

export const Dialog = ({
  title,
  say,
  onClose,
  children,
}: {
  title: string
  say: Say
  onClose: () => void
  children: ComponentChildren
}) => {
  const dialog = useRef<HTMLDialogElement>(null)
  const is_gone = useRef(false)
  const pressed = useRef<EventTarget | null>(null)
  const id = useId()

  useLayoutEffect(() => {
    const shown = dialog.current
    const focusAfter = focusInPlace()
    shown?.showModal()

    return () => {
      is_gone.current = true
      shown?.close()
      focusAfter()
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onClose={() => {
        if (!is_gone.current) onClose()
      }}
      onPointerDown={({ target }) => {
        pressed.current = target
      }}
      onClick={({ target }) => {
        if (target === dialog.current && pressed.current === target) dialog.current?.close()
      }}
    >
      <div class="dialog">
        <header>
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            class="round"
            aria-label={say('close')}
            onClick={() => dialog.current?.close()}
          >
            <Icon name="cross" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export const Confirm = ({
  title,
  text,
  action,
  say,
  onClose,
  act,
  problems,
}: {
  title: string
  text: string
  action: string
  say: Say
  onClose: () => void
  act: () => Promise<unknown>
  problems?: Parameters<ReturnType<typeof useDoing>['run']>[1]
}) => {
  const doing = useDoing(say)

  return (
    <Dialog title={title} say={say} onClose={onClose}>
      <p aria-live="polite">{text}</p>
      {doing.problem === undefined ? null : (
        <p class="problem" role="alert">
          {doing.problem}
        </p>
      )}
      <div class="buttons">
        <Button
          look="danger"
          busy={doing.busy}
          onClick={() => void doing.run(async () => (await act()) === 'ask again' || onClose(), problems)}
        >
          {action}
        </Button>
        <Button onClick={onClose}>{say('cancel')}</Button>
      </div>
    </Dialog>
  )
}
