import type { Notice, Say } from '@grotti/shared'

import { doerOf } from '@grotti/shared'
import { useLocation } from 'preact-iso'
import { useRef } from 'preact/hooks'

import type { Here } from './here.ts'
import type { IconName } from './icons.tsx'

import { call } from './api.ts'
import { dayOf } from './dates.ts'
import { Button, Problem } from './form.tsx'
import { Icon } from './icons.tsx'
import { isMe, nameOf } from './lists/words.ts'
import { useDoing } from './use.ts'

interface Told {
  icon: IconName
  title: string
  text: string
  link?: { label: string; href: string }
}

const nameIn = ({ by }: Pick<Notice, 'by'>, say: Say): string =>
  by === null ? say('someone') : nameOf({ say }, by)

const whereKept = ({ list_id, item_id, thing_id }: Notice): string | undefined => {
  if (thing_id !== null) return `/pantry/things/${thing_id}`

  return list_id === null || item_id === null ? undefined : `/lists/${list_id}/${item_id}`
}

const keptNotice = (here: Here, notice: Notice): Told | undefined => {
  const { say } = here
  const { name, thing_id, kept } = notice
  const href = whereKept(notice)
  if (kept === null || href === undefined) return undefined
  const { removal, because } = kept
  const isUsedUp = removal.did === 'used_up'
  const remover = doerOf(removal)
  const other = because.map(doerOf).find((by) => !isMe(here, by))
  const title = isMe(here, remover)
    ? say(isUsedUp ? 'notice_used_up_theirs' : 'notice_kept_theirs', {
        who: nameIn({ by: other ?? null }, say),
        name,
      })
    : say(isUsedUp ? 'notice_used_up_yours' : 'notice_kept_yours', { who: nameOf(here, remover), name })

  return {
    icon: thing_id === null ? 'lists' : 'pantry',
    title,
    text: say(thing_id === null ? 'notice_kept_text' : 'notice_kept_in_pantry'),
    link: { label: say('look_at_it'), href },
  }
}

const toldBy = (here: Here, notice: Notice): Told | undefined => {
  const { say, lang } = here
  const who = nameIn(notice, say)
  switch (notice.kind) {
    case 'sign_in_link_made':
      return {
        icon: 'key',
        title: say('notice_link', { who }),
        text: say('notice_link_text', { who, date: dayOf(notice.at, lang) }),
      }
    case 'item_kept':
    case 'thing_kept':
      return keptNotice(here, notice)
    case 'deleted_list_changed':
      return {
        icon: 'trash',
        title: say('notice_deleted_changed', { who, name: notice.name }),
        text: say('notice_deleted_changed_text'),
        link: { label: say('deleted_lists'), href: '/lists/deleted' },
      }
    case 'app_stopped':
      return notice.list_id === null
        ? {
            icon: 'sync',
            title: say('ica_again'),
            text: say('ica_notice_again_text'),
            link: { label: say('ica_sign_in'), href: '/account' },
          }
        : {
            icon: 'sync',
            title: say('ica_notice_gone', { name: notice.name }),
            text: say('ica_notice_gone_text'),
            link: { label: say('back_to_list'), href: `/lists/${notice.list_id}` },
          }
    default:
      return undefined
  }
}

const Shown = ({
  here: { say, live, contact },
  notice: { id, kind },
  told,
}: {
  here: Here
  notice: Notice
  told: Told
}) => {
  const doing = useDoing(say)
  const { icon, title, text, link } = told

  return (
    <section
      class={kind === 'app_stopped' ? 'notice' : 'notice for-later'}
      role="status"
      data-still={`notice ${id}`}
    >
      <Icon name={icon} />
      <div class="grow">
        <strong>{title}</strong>
        <p>{text}</p>
        {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      </div>
      <div class="buttons">
        {link === undefined ? null : (
          <a class="button plain" href={link.href}>
            {link.label}
          </a>
        )}
        <Button
          busy={doing.busy}
          off={contact !== 'good'}
          onClick={() =>
            void doing.run(async () => {
              await call('dismiss_notice', { notice_id: id })
              await live.catchUp()
            })
          }
        >
          {say('understood')}
        </Button>
      </div>
    </section>
  )
}

interface AtOpening {
  path: string
  ids: ReadonlySet<string>
}

export const useNotices = ({ copy, lists }: Here): { first: Notice[]; later: Notice[] } => {
  const { path } = useLocation()
  const at_opening = useRef<AtOpening>()
  if (at_opening.current?.path !== path || copy.read_by === null) {
    at_opening.current = { path, ids: new Set(copy.notices.map(({ id }) => id)) }
  }
  const { ids } = at_opening.current
  const isListOpen = (id: string) => `${path}/`.startsWith(`/lists/${id}/`)
  const saysSignInAgain = () =>
    path === '/account' || lists.some(({ list }) => list.ica_state === 'sign_in_again' && isListOpen(list.id))
  const isOnItsPage = ({ id, kind, list_id, thing_id }: Notice) => {
    if (kind === 'app_stopped') return list_id === null && ids.has(id) && saysSignInAgain()

    return (
      (list_id !== null && isListOpen(list_id)) ||
      (thing_id !== null && path === `/pantry/things/${thing_id}`)
    )
  }
  const shown = copy.notices.filter((notice) => !isOnItsPage(notice))

  return {
    first: shown.filter(({ id }) => ids.has(id)),
    later: shown.filter(({ id }) => !ids.has(id)),
  }
}

export const Notices = ({ here, notices }: { here: Here; notices: readonly Notice[] }) => (
  <>
    {notices.map((notice) => {
      const told = toldBy(here, notice)

      return told === undefined ? null : <Shown key={notice.id} here={here} notice={notice} told={told} />
    })}
  </>
)
