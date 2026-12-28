import { useEffect, useState } from 'preact/hooks'

import type { Typing } from './typed.ts'

import { afterChange, asSent, textIn, toSend, typedInto } from './typed.ts'

export const useWritten = ({
  now,
  send,
  onSame,
}: {
  now: string
  send: (text: string) => boolean
  onSame?: () => void
}) => {
  const [typing, setTyping] = useState<Typing>()

  useEffect(() => setTyping((typed) => afterChange(typed, now)), [now])

  const save = () => {
    const text = toSend(typing, now)
    if (text === undefined) {
      onSame?.()
      if (typing?.is_sent !== true) setTyping(undefined)
    } else if (send(text)) {
      setTyping(asSent(text, now))
    }
  }

  useEffect(() => {
    const saveHidden = () => {
      if (document.visibilityState === 'hidden') save()
    }
    document.addEventListener('visibilitychange', saveHidden)

    return () => document.removeEventListener('visibilitychange', saveHidden)
  })

  return {
    value: textIn(typing, now),
    write: (text: string) => setTyping((typed) => typedInto(typed, text, now)),
    drop: () => setTyping(undefined),
    save,
  }
}
