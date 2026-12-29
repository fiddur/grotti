import type { RefObject } from 'preact'

import { useLayoutEffect } from 'preact/hooks'

const pageOf = () => document.querySelector<HTMLElement>('.content')

const topIn = (form: RefObject<HTMLFormElement>) =>
  form.current?.querySelector('[type=submit]')?.getBoundingClientRect().top

export const useSamePlace = (form: RefObject<HTMLFormElement>, isAdded: () => boolean): void => {
  const before = topIn(form)
  const movedBy = () => Math.round((topIn(form) ?? 0) - (before ?? 0))

  useLayoutEffect(() => {
    const page = pageOf()
    if (before === undefined || form.current === null || page === null) return
    form.current.style.marginTop = ''
    if (!isAdded() && !form.current.contains(document.activeElement)) return
    scrollBy(0, movedBy())
    const missing = movedBy()
    if (missing > 0) {
      page.style.minHeight = `${page.offsetHeight + missing}px`
      scrollBy(0, missing)
    } else if (missing < 0) {
      form.current.style.marginTop = `${-missing}px`
    }
  })

  useLayoutEffect(
    () => () => {
      const page = pageOf()
      if (page !== null) page.style.minHeight = ''
    },
    [],
  )
}
