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

export const afterSaid = (typing: Typing): Typing => (typing?.is_sent === true ? undefined : typing)

export const toSend = (typing: Typing, now: string): string | undefined => {
  if (typing === undefined || typing.is_sent) return undefined
  const text = typing.text.trim()

  return text === typing.before || text === now ? undefined : text
}

export const goingFrom = (typing: Typing, now: string): string | undefined =>
  typing?.is_sent === true ? typing.text : toSend(typing, now)

export const asSent = (text: string, now: string): Typed => ({ text, before: now, is_sent: true })
