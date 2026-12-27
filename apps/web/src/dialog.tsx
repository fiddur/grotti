import type { Say } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useEffect, useId, useRef } from 'preact/hooks'

import { Button } from './form.tsx'
import { Icon } from './icons.tsx'
import { useDoing } from './use.ts'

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
  const id = useId()

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current?.close()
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
      <p>{text}</p>
      {doing.problem === undefined ? null : (
        <p class="problem" role="alert">
          {doing.problem}
        </p>
      )}
      <div class="buttons">
        <Button
          look="danger"
          busy={doing.busy}
          onClick={() =>
            void doing.run(act, problems).then((done) => {
              if (done) onClose()
            })
          }
        >
          {action}
        </Button>
        <Button onClick={onClose}>{say('cancel')}</Button>
      </div>
    </Dialog>
  )
}
