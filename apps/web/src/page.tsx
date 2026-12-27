import type { Say } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useEffect } from 'preact/hooks'

import type { Answer } from './use.ts'

import { Problem } from './form.tsx'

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
  useEffect(() => {
    document.title = `${title} · Grotti`
  }, [title])

  return (
    <>
      <header class="page-head">
        <div>
          <h1>{title}</h1>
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

export const Loaded = <Value,>({
  answer,
  say,
  children,
}: {
  answer: Answer<Value>
  say: Say
  children: (value: Value) => ComponentChildren
}) => {
  if (answer.state === 'waiting') return <p class="soft">{say('waiting')}</p>
  if (answer.state === 'failed') return <Problem>{say('load_failed')}</Problem>

  return <>{children(answer.value)}</>
}
