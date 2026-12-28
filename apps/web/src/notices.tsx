import type { Notice, Say } from '@grotti/shared'

import { useLocation } from 'preact-iso'

import type { Here } from './here.ts'
import type { IconName } from './icons.tsx'

import { call } from './api.ts'
import { dayOf } from './dates.ts'
import { Button, Problem } from './form.tsx'
import { Icon } from './icons.tsx'
import { isMe } from './lists/words.ts'
import { useDoing } from './use.ts'

interface Told {
  icon: IconName
  title: string
  text: string
  link?: { label: string; href: string }
}

const nameIn = ({ by }: Pick<Notice, 'by'>, say: Say): string => by?.name ?? say('someone')

const keptNotice = (here: Here, { name, list_id, item_id, kept }: Notice): Told | undefined => {
  const { say } = here
  if (kept === null || list_id === null || item_id === null) return undefined
  const other = kept.because.find(({ by }) => !isMe(here, by))?.by
  const title = isMe(here, kept.removal.by)
    ? say('notice_kept_theirs', { who: nameIn({ by: other ?? null }, say), name })
    : say('notice_kept_yours', { who: kept.removal.by.name, name })

  return {
    icon: 'lists',
    title,
    text: say('notice_kept_text'),
    link: { label: say('look_at_it'), href: `/lists/${list_id}/${item_id}` },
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
      return keptNotice(here, notice)
    case 'deleted_list_changed':
      return {
        icon: 'trash',
        title: say('notice_deleted_changed', { who, name: notice.name }),
        text: say('notice_deleted_changed_text'),
        link: { label: say('deleted_lists'), href: '/lists/deleted' },
      }
    default:
      return undefined
  }
}

const Shown = ({ here: { say, live, contact }, id, told }: { here: Here; id: string; told: Told }) => {
  const doing = useDoing(say)
  const { icon, title, text, link } = told

  return (
    <section class="notice for-later" role="status">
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

export const Notices = ({ here }: { here: Here }) => {
  const { path } = useLocation()
  const isOnItsList = ({ list_id }: Notice) => list_id !== null && `${path}/`.startsWith(`/lists/${list_id}/`)

  return (
    <>
      {here.copy.notices
        .filter((notice) => !isOnItsList(notice))
        .map((notice) => {
          const told = toldBy(here, notice)

          return told === undefined ? null : <Shown key={notice.id} here={here} id={notice.id} told={told} />
        })}
    </>
  )
}
