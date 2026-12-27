import type { Lang, Say } from '@grotti/shared'

export const dayOf = (time: string, lang: Lang): string =>
  new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' }).format(new Date(time))

export const clockOf = (time: string, lang: Lang): string =>
  new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(new Date(time))

const A_WHILE = 10 * 60 * 1000

export const sinceOf = (time: string, { lang, say }: { lang: Lang; say: Say }): string => {
  const [then, now] = [new Date(time), new Date()]
  if (now.getTime() - then.getTime() < A_WHILE) return say('just_now')
  if (then.toDateString() === now.toDateString()) return say('today_at', { time: clockOf(time, lang) })

  return dayOf(time, lang)
}
