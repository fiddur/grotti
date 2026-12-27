export interface Typed {
  text: string
  before: string
  is_sent: boolean
}

export type Typing = Typed | undefined

export const typedInto = (typing: Typing, text: string, now: string): Typed => ({
  text,
  before: typing === undefined || typing.is_sent ? now : typing.before,
  is_sent: false,
})

export const textIn = (typing: Typing, now: string): string => typing?.text ?? now

export const afterChange = (typing: Typing, now: string): Typing =>
  typing !== undefined && typing.is_sent && typing.before !== now ? undefined : typing

export const toSend = (typing: Typing, now: string): string | undefined => {
  if (typing === undefined || typing.is_sent || typing.text === typing.before) return undefined

  return typing.text.trim() === now ? undefined : typing.text
}

export const asSent = (text: string, now: string): Typed => ({ text, before: now, is_sent: true })
