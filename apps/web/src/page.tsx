import type { ComponentChildren } from 'preact'

import { useEffect } from 'preact/hooks'

export const Page = ({ title, children }: { title: string; children: ComponentChildren }) => {
  useEffect(() => {
    document.title = `${title} · Grotti`
  }, [title])

  return (
    <>
      <h1>{title}</h1>
      {children}
    </>
  )
}
