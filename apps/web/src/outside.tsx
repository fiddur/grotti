import type { ComponentChildren } from 'preact'

import { useEffect } from 'preact/hooks'

import logo from './assets/logo-on-dark.svg'

export const Outside = ({
  title,
  lead,
  children,
  below,
}: {
  title: string
  lead?: ComponentChildren
  children: ComponentChildren
  below?: ComponentChildren
}) => {
  useEffect(() => {
    document.title = `${title} · Grotti`
  }, [title])

  return (
    <div class={lead === undefined ? 'outside' : 'outside wide'}>
      <img class="logo" src={logo} alt="Grotti" width="128" height="34" />
      {lead === undefined ? null : <div class="lead-in">{lead}</div>}
      <main class="outside-card">{children}</main>
      {below === undefined ? null : <div class="below">{below}</div>}
    </div>
  )
}
