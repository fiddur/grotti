const QUIET = 3000

const SCROLLED = 'grotti_scrolled'

const isCalm = (path: string): boolean =>
  /^\/(lists(\/.*)?|pantry(\/things\/.*)?|privacy|terms)?$/.test(path) && !path.endsWith('/put-away')

export const scrollBack = (): void => {
  const scrolled = Number(sessionStorage.getItem(SCROLLED))
  sessionStorage.removeItem(SCROLLED)
  if (scrolled > 0) requestAnimationFrame(() => scrollTo(0, scrolled))
}

const isField = (element: Element | null): boolean =>
  element instanceof HTMLInputElement
    ? !['checkbox', 'radio', 'button'].includes(element.type)
    : element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement

export const keepNew = (wouldLose: () => boolean): (() => void) => {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return () => {}
  const { serviceWorker } = navigator
  const written = new Set<HTMLInputElement>()
  const state = { touched_at: 0, is_new: false, has_one: serviceWorker.controller !== null }

  const isWriting = (): boolean =>
    document.querySelector('dialog[open], [aria-busy=true]') !== null ||
    (document.visibilityState === 'visible' && isField(document.activeElement)) ||
    [...written].some(({ isConnected, value }) => isConnected && value !== '')

  const isBusy = (): boolean =>
    document.visibilityState === 'visible' && Date.now() - state.touched_at < QUIET

  const loadWhenQuiet = () => {
    if (!state.is_new || !isCalm(location.pathname) || isWriting() || isBusy() || wouldLose()) return
    sessionStorage.setItem(SCROLLED, String(scrollY))
    location.reload()
  }

  document.addEventListener('input', ({ target }) => {
    if (target instanceof HTMLInputElement && isField(target) && target.closest('[data-saves]') === null) {
      written.add(target)
    }
  })
  for (const kind of ['pointerdown', 'keydown', 'scroll']) {
    document.addEventListener(kind, () => {
      state.touched_at = Date.now()
    })
  }

  serviceWorker.addEventListener('controllerchange', () => {
    if (state.has_one && !state.is_new) {
      state.is_new = true
      loadWhenQuiet()
      setInterval(loadWhenQuiet, QUIET)
    }
    state.has_one = true
  })
  const registered = serviceWorker.register('/sw.js').catch(() => undefined)

  return () => void registered.then((registration) => registration?.update()).catch(() => {})
}
