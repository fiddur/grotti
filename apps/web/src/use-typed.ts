import { useEffect, useRef, useState } from 'preact/hooks'

import type { Typing } from './typed.ts'

import { afterChange, afterSaid, asSent, goingFrom, textIn, toSend, typedInto } from './typed.ts'

export const useTyped = ({
  now,
  said,
  send,
  onSame,
}: {
  now: string
  said?: string
  send: (text: string) => boolean
  onSame?: () => void
}) => {
  const [typing, show] = useState<Typing>()
  const latest = useRef<Typing>(typing)
  const put = (typed: Typing) => {
    latest.current = typed
    show(typed)
  }

  useEffect(() => put(afterChange(latest.current, now)), [now])
  useEffect(() => put(afterSaid(latest.current)), [said])

  const save = () => {
    const text = toSend(latest.current, now)
    if (text === undefined) {
      onSame?.()
      if (latest.current?.is_sent !== true) put(undefined)
    } else if (send(text)) {
      put(asSent(text, now))
    }
  }

  const saving = useRef(save)
  saving.current = save

  useEffect(() => {
    const saveHidden = () => {
      if (document.visibilityState === 'hidden') saving.current()
    }
    document.addEventListener('visibilitychange', saveHidden)

    return () => document.removeEventListener('visibilitychange', saveHidden)
  }, [])

  return {
    value: textIn(typing, now),
    going: goingFrom(typing, now),
    write: (text: string) => put(typedInto(latest.current, text, now)),
    drop: () => put(undefined),
    save,
  }
}
