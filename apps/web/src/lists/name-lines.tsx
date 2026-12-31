import type { Label } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useLayoutEffect, useRef } from 'preact/hooks'

const SPACE = 5
const LINE = 19.6

const widthOf = ({ firstElementChild: first, lastElementChild: last }: Element): number =>
  (last?.getBoundingClientRect().right ?? 0) - (first?.getBoundingClientRect().left ?? 0)

const hasRoomBeside = (line: Element, name: Element, width: number): boolean => {
  const last = [...name.getClientRects()].at(-1)

  return last === undefined || last.right + SPACE + width <= line.getBoundingClientRect().right
}

const placeEmojis = (all: HTMLElement) => {
  const [line, below] = all.children
  const [name, emojis] = line?.children ?? []
  const width = emojis === undefined ? 0 : widthOf(emojis)
  all.classList.remove('emojis-below')
  if (line === undefined || name === undefined || width === 0 || hasRoomBeside(line, name, width)) return
  const lines = Math.round((below?.getBoundingClientRect().height ?? 0) / LINE)
  all.style.setProperty('--emojis', `${width}px`)
  all.style.setProperty('--lines', `${Math.max(1, lines)}`)
  all.classList.add('emojis-below')
}

export const NameLines = ({
  name,
  labels,
  children,
}: {
  name: string
  labels: readonly Label[]
  children?: ComponentChildren
}) => {
  const all = useRef<HTMLDivElement>(null)
  const withEmoji = labels.filter(({ emoji }) => emoji !== null)
  const hasEmoji = withEmoji.length > 0
  const place = () => {
    if (all.current !== null) placeEmojis(all.current)
  }
  useLayoutEffect(place)
  useLayoutEffect(() => {
    if (all.current === null || !hasEmoji) return undefined
    const watch = new ResizeObserver(place)
    watch.observe(all.current)
    void document.fonts.ready.then(place)

    return () => watch.disconnect()
  }, [hasEmoji])

  return (
    <div class="grow" ref={all}>
      <span class="name-line">
        <strong>{name}</strong>
        {hasEmoji ? (
          <span class="label-emojis">
            {withEmoji.map((label) => (
              <span key={label.id} role="img" aria-label={label.name}>
                {label.emoji}
              </span>
            ))}
          </span>
        ) : null}
      </span>
      {children === undefined ? null : (
        <div class="second-line">
          {labels.map(({ id, name: called, emoji }) =>
            emoji === null ? (
              <span key={id} class="label-tag">
                {called}
              </span>
            ) : null,
          )}
          {children}
        </div>
      )}
    </div>
  )
}
