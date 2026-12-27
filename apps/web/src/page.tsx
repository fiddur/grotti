import type { ComponentChildren } from 'preact'

import { useEffect } from 'preact/hooks'

export const useTitle = (title: string): void => {
  useEffect(() => {
    document.title = `${title} · Grotti`
  }, [title])
}

export const Page = ({ title, children }: { title: string; children: ComponentChildren }) => {
  useTitle(title)

  return (
    <>
      <h1>{title}</h1>
      {children}
    </>
  )
}
