import type { Lang, Say } from '@grotti/shared'

const places: Record<Lang, string> = { sv: 'sv-SE', en: 'en-GB' }

export const dayOf = (time: string, lang: Lang): string => {
  const day = new Date(time)
  const year = day.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' as const }

  return new Intl.DateTimeFormat(places[lang], { day: 'numeric', month: 'long', ...year }).format(day)
}

export const clockOf = (time: string, lang: Lang): string =>
  new Intl.DateTimeFormat(places[lang], { hour: '2-digit', minute: '2-digit' }).format(new Date(time))

const isYesterday = (then: Date, now: Date): boolean =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString() === then.toDateString()

export const momentOf = (time: string, { lang, say }: { lang: Lang; say: Say }): string => {
  const [then, now] = [new Date(time), new Date()]
  if (then.toDateString() === now.toDateString()) return clockOf(time, lang)

  return isYesterday(then, now) ? say('yesterday_at', { time: clockOf(time, lang) }) : dayOf(time, lang)
}

const A_WHILE = 10 * 60 * 1000

export const sinceOf = (
  time: string,
  { lang, say }: { lang: Lang; say: Say },
  where: 'alone' | 'inside' = 'alone',
): string => {
  const [then, now] = [new Date(time), new Date()]
  if (now.getTime() - then.getTime() < A_WHILE) {
    return say(where === 'inside' ? 'just_now_inside' : 'just_now')
  }
  if (then.toDateString() === now.toDateString()) {
    return say(where === 'inside' ? 'today_at_inside' : 'today_at', { time: clockOf(time, lang) })
  }

  return dayOf(time, lang)
}
