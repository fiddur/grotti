import type { Say } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useEffect } from 'preact/hooks'

import type { Problems } from './api.ts'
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
  still,
  children,
}: {
  title?: string
  text?: string
  action?: ComponentChildren
  still?: string
  children?: ComponentChildren
}) => (
  <section class="card" data-still={still}>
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

export const NotLoaded = ({
  failure,
  load,
  say,
  problems,
}: {
  failure: unknown
  load: () => void
  say: Say
  problems?: Problems
}) => (
  <div class="stack">
    <Problem>{problemIn(failure, say, problems)}</Problem>
    <div class="buttons">
      <Button onClick={load}>{say('try_again')}</Button>
    </div>
  </div>
)

export const Loaded = <Value,>({
  asked: { answer, load },
  say,
  problems = {},
  children,
}: {
  asked: Asked<Value>
  say: Say
  problems?: Problems
  children: (value: Value) => ComponentChildren
}) => {
  if (answer.state === 'waiting') return <p class="soft">{say('waiting')}</p>
  if (answer.state === 'failed') {
    return <NotLoaded failure={answer.failure} load={() => void load()} say={say} problems={problems} />
  }

  return <>{children(answer.value)}</>
}
