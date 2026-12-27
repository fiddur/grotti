import type { Lang, Say } from '@grotti/shared'

export const dayOf = (time: string, lang: Lang): string => {
  const day = new Date(time)
  const year = day.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' as const }

  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', ...year }).format(day)
}

export const clockOf = (time: string, lang: Lang): string =>
  new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(new Date(time))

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
