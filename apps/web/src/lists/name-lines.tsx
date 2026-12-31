import type { Label } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useLayoutEffect, useRef, useState } from 'preact/hooks'

const SPACE = 5

const Emojis = ({ labels }: { labels: readonly Label[] }) => (
  <span class="label-emojis">
    {labels.map(({ id, name, emoji }) => (
      <span key={id} role="img" aria-label={name}>
        {emoji}
      </span>
    ))}
  </span>
)

const widthOf = ({ firstElementChild: first, lastElementChild: last }: Element): number =>
  (last?.getBoundingClientRect().right ?? 0) - (first?.getBoundingClientRect().left ?? 0)

const hasRoomBeside = (line: HTMLElement, emojis: Element): boolean => {
  const last = [...(line.querySelector('strong')?.getClientRects() ?? [])].at(-1)

  return last === undefined || last.right + SPACE + widthOf(emojis) <= line.getBoundingClientRect().right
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
  const line = useRef<HTMLSpanElement>(null)
  const [isBeside, setBeside] = useState(true)
  const [withEmoji, tags] = [
    labels.filter(({ emoji }) => emoji !== null),
    labels.filter(({ emoji }) => emoji === null),
  ]
  const hasEmoji = withEmoji.length > 0
  const measure = () => {
    const emojis = line.current?.parentElement?.querySelector('.label-emojis')
    if (line.current !== null && emojis) setBeside(hasRoomBeside(line.current, emojis))
  }
  useLayoutEffect(measure)
  useLayoutEffect(() => {
    if (line.current === null || !hasEmoji) return undefined
    const watch = new ResizeObserver(measure)
    watch.observe(line.current)
    void document.fonts.ready.then(measure)

    return () => watch.disconnect()
  }, [hasEmoji])
  const emojis = hasEmoji ? <Emojis labels={withEmoji} /> : null

  return (
    <div class={`grow${isBeside || !hasEmoji ? '' : ' emojis-below'}`}>
      <span class="name-line" ref={line}>
        <strong>{name}</strong>
        {isBeside ? emojis : null}
      </span>
      <div class="second-line">
        {isBeside ? null : emojis}
        {children === undefined
          ? null
          : tags.map((label) => (
              <span key={label.id} class="label-tag">
                {label.name}
              </span>
            ))}
        {children}
      </div>
    </div>
  )
}
