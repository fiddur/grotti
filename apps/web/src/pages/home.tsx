import type { Notice } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'
import type { IconName } from '../icons.tsx'

import { call } from '../api.ts'
import { dayOf } from '../dates.ts'
import { Button, Problem } from '../form.tsx'
import { StartHousehold, UseInvitation } from '../household/start.tsx'
import { Icon } from '../icons.tsx'
import { InviteDialog } from '../invite.tsx'
import { Card, Page } from '../page.tsx'
import { useAnswer, useDoing } from '../use.ts'

const FirstHousehold = ({ here }: { here: Here }) => (
  <Page title={here.say('who_do_you_shop_with')} text={here.say('first_household_text')}>
    <div class="columns">
      <div>
        <Card title={here.say('start_household')}>
          <StartHousehold here={here} />
        </Card>
      </div>
      <div>
        <Card title={here.say('use_invitation')}>
          <UseInvitation here={here} />
        </Card>
      </div>
    </div>
    <p class="soft">{here.say('lists_coming')}</p>
  </Page>
)

const Row = ({ icon, title, text }: { icon: IconName; title: string; text: string }) => (
  <>
    <Icon name={icon} />
    <span class="grow">
      <strong>{title}</strong>
      <small>{text}</small>
    </span>
  </>
)

const RowLink = ({ href, ...row }: Parameters<typeof Row>[0] & { href: string }) => (
  <li>
    <a class="row" href={href}>
      <Row {...row} />
    </a>
  </li>
)

const NextSteps = ({ here }: { here: Here }) => {
  const { say, household } = here
  const [isInviting, setInviting] = useState(false)
  const { answer } = useAnswer(() => call('list_sign_ins', {}))
  const runsIt = household?.role === 'runs'
  const hasOneWay = answer.state === 'ready' && answer.value.sign_ins.filter(({ works }) => works).length < 2
  if (!runsIt && !hasOneWay) return null

  return (
    <Card title={say('next_steps')}>
      <ul class="rows">
        {runsIt ? (
          <>
            <li>
              <button type="button" class="row" onClick={() => setInviting(true)}>
                <Row icon="household" title={say('invite_those')} text={say('invite_those_text')} />
              </button>
            </li>
            <RowLink
              href="/household"
              icon="pantry"
              title={say('set_up_places')}
              text={say('set_up_places_text')}
            />
          </>
        ) : null}
        {hasOneWay ? (
          <RowLink href="/account" icon="key" title={say('second_way')} text={say('second_way_text')} />
        ) : null}
      </ul>
      {isInviting && household !== undefined ? (
        <InviteDialog
          here={here}
          target={{ to: 'household', household_id: household.id, name: household.name }}
          onClose={() => setInviting(false)}
        />
      ) : null}
    </Card>
  )
}

export const Home = ({ here }: { here: Here }) => {
  const { say, household } = here
  if (household === undefined) return <FirstHousehold here={here} />

  return (
    <Page title={household.name} text={say('lists_coming')}>
      <NextSteps here={here} />
    </Page>
  )
}

const LinkNotice = ({
  here: { say, lang },
  notice: { id, by, at },
  onDone,
}: {
  here: Here
  notice: Notice
  onDone: () => Promise<void>
}) => {
  const doing = useDoing(say)
  const who = by?.name ?? say('someone')

  return (
    <section class="notice" role="status">
      <Icon name="key" />
      <div class="grow">
        <strong>{say('notice_link', { who })}</strong>
        <p>{say('notice_link_text', { who, date: dayOf(at, lang) })}</p>
        {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      </div>
      <Button
        busy={doing.busy}
        onClick={() =>
          void doing.run(async () => {
            await call('dismiss_notice', { notice_id: id })
            await onDone()
          })
        }
      >
        {say('understood')}
      </Button>
    </section>
  )
}

export const Notices = ({ here }: { here: Here }) => {
  const { answer, load } = useAnswer(() => call('list_notices', {}))
  if (answer.state !== 'ready') return null

  return (
    <>
      {answer.value.notices
        .filter(({ kind }) => kind === 'sign_in_link_made')
        .map((notice) => (
          <LinkNotice key={notice.id} here={here} notice={notice} onDone={load} />
        ))}
    </>
  )
}
