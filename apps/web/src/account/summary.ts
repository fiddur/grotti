import type { ConnectedApp, Lang, Right, Say, TextKey } from '@grotti/shared'

import { hasRight, localeOf } from '@grotti/shared'

const listTexts: [Right, TextKey][] = [
  ['lists:write', 'sum_lists_write'],
  ['lists:add', 'sum_lists_add'],
  ['lists:read', 'sum_lists_read'],
]

const pantryTexts: [Right, TextKey][] = [
  ['pantry:write', 'sum_pantry_write'],
  ['pantry:read', 'sum_pantry_read'],
]

const otherTexts: [Right, TextKey][] = [
  ['recipes:read', 'sum_recipes_read'],
  ['households:write', 'sum_households_write'],
  ['server:write', 'sum_server_write'],
  ['people:act', 'sum_people_act'],
]

const countedIn = (
  say: Say,
  texts: { all: TextKey; none: TextKey; some: TextKey },
  every: boolean,
  picked: readonly { name: string }[],
): string => {
  const [first] = picked
  if (every) return say(texts.all)
  if (first === undefined) return say(texts.none)

  return picked.length === 1 ? first.name : say(texts.some, { count: picked.length })
}

const mayDo = (app: ConnectedApp, say: Say): string[] => {
  const what_lists = countedIn(
    say,
    { all: 'all_lists', none: 'no_lists', some: 'some_lists' },
    app.every_list,
    app.lists,
  )
  const what_households = countedIn(
    say,
    { all: 'all_households', none: 'no_households', some: 'some_households' },
    app.every_household,
    app.households,
  )
  const held = ([right]: [Right, TextKey]) => hasRight(app.rights, right)
  const done = [
    ...listTexts
      .filter(held)
      .slice(0, 1)
      .map(([, text]) => say(text, { what: what_lists })),
    ...pantryTexts
      .filter(held)
      .slice(0, 1)
      .map(([, text]) => say(text, { what: what_households })),
    ...otherTexts.filter(held).map(([, text]) => say(text, { what: what_households })),
  ]

  return done.length === 0 ? [say('sum_nothing')] : done
}

const dayOf = (time: Date): number => new Date(time.getFullYear(), time.getMonth(), time.getDate()).getTime()

export const lastUsed = (used_at: string | null, lang: Lang, say: Say, now = new Date()): string => {
  if (used_at === null) return say('used_never')
  const used = new Date(used_at)
  const days = Math.round((dayOf(now) - dayOf(used)) / (24 * 60 * 60 * 1000))
  if (days <= 0) return say('used_today')
  if (days === 1) return say('used_yesterday')

  return say('used_on', { date: new Intl.DateTimeFormat(localeOf(lang), { dateStyle: 'long' }).format(used) })
}

const startCase = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`

export const summaryOf = (app: ConnectedApp, lang: Lang, say: Say): string => {
  const parts =
    app.kind === 'phone'
      ? [
          say('own_app'),
          ...(app.app_version === null ? [] : [say('version_of_app', { version: app.app_version })]),
        ]
      : [...(app.kind === 'key' ? [say('api_key')] : []), ...mayDo(app, say)]

  return `${startCase(parts.join(', '))}. ${lastUsed(app.last_used_at, lang, say)}`
}
