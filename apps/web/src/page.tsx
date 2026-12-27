import type { Say } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useEffect } from 'preact/hooks'

import type { Asked } from './use.ts'

import { problemIn } from './api.ts'
import { Button, Problem } from './form.tsx'

export const useTitle = (title: string): void => {
  useEffect(() => {
    document.title = `${title} · Grotti`
  }, [title])
}

export const Page = ({
  title,
  text,
  actions,
  children,
}: {
  title: string
  text?: string
  actions?: ComponentChildren
  children?: ComponentChildren
}) => {
  useTitle(title)

  return (
    <>
      <header class="page-head">
        <div>
          <h1 tabIndex={-1}>{title}</h1>
          {text === undefined ? null : <p class="soft">{text}</p>}
        </div>
        {actions === undefined ? null : <div class="buttons">{actions}</div>}
      </header>
      {children}
    </>
  )
}

export const Card = ({
  title,
  text,
  action,
  children,
}: {
  title?: string
  text?: string
  action?: ComponentChildren
  children?: ComponentChildren
}) => (
  <section class="card">
    {title === undefined ? null : (
      <header>
        <div>
          <h2>{title}</h2>
          {text === undefined ? null : <p class="soft">{text}</p>}
        </div>
        {action}
      </header>
    )}
    {children}
  </section>
)

export const NotLoaded = ({ failure, load, say }: { failure: unknown; load: () => void; say: Say }) => (
  <div class="stack">
    <Problem>{problemIn(failure, say)}</Problem>
    <div class="buttons">
      <Button onClick={load}>{say('try_again')}</Button>
    </div>
  </div>
)

export const Loaded = <Value,>({
  asked: { answer, load },
  say,
  children,
}: {
  asked: Asked<Value>
  say: Say
  children: (value: Value) => ComponentChildren
}) => {
  if (answer.state === 'waiting') return <p class="soft">{say('waiting')}</p>
  if (answer.state === 'failed') {
    return <NotLoaded failure={answer.failure} load={() => void load()} say={say} />
  }

  return <>{children(answer.value)}</>
}
