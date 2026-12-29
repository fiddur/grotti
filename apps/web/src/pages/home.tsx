import type { Say } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { useLocation } from 'preact-iso'
import { useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { IconName } from '../icons.tsx'

import { call } from '../api.ts'
import { Avatar } from '../avatar.tsx'
import { Button } from '../form.tsx'
import { hasHiddenAppOffer, hideAppOffer } from '../here.ts'
import { WaysIn } from '../household/without.tsx'
import { Icon } from '../icons.tsx'
import { InviteDialog } from '../invite.tsx'
import { Dial } from '../lists/dial.tsx'
import { listGroups } from '../lists/mine.ts'
import { NewList, NewListDialog } from '../lists/new-list.tsx'
import { statusOf } from '../lists/words.ts'
import { isIos } from '../open-app.tsx'
import { Card, Page } from '../page.tsx'
import { useAnswer } from '../use.ts'

const Row = ({ icon, title, text }: { icon: IconName; title: string; text: string }) => (
  <>
    <Icon name={icon} />
    <span class="grow">
      <strong>{title}</strong>
      <small>{text}</small>
    </span>
  </>
)

const RowLink = ({
  href,
  still,
  children,
  ...row
}: Parameters<typeof Row>[0] & { href: string; still: string; children?: ComponentChildren }) => (
  <li data-still={`next ${still}`}>
    <a class="row" href={href}>
      <Row {...row} />
    </a>
    {children}
  </li>
)

const useAppOffer = (is_on_server: boolean) => {
  const [isHidden, setHidden] = useState(hasHiddenAppOffer)

  return {
    is_offered: is_on_server && !isIos && !isHidden,
    hide: () => {
      hideAppOffer()
      setHidden(true)
    },
  }
}

const AppOffer = ({ say, onHide }: { say: Say; onHide: () => void }) => (
  <RowLink
    still="app"
    href="/app"
    icon="phone"
    title={say('get_android_app')}
    text={say('get_android_app_text')}
  >
    <button type="button" class="round" aria-label={say('hide_app_offer')} onClick={onHide}>
      <Icon name="cross" />
    </button>
  </RowLink>
)

const NextSteps = ({ here }: { here: Here }) => {
  const { say, household, state, copy } = here
  const [isInviting, setInviting] = useState(false)
  const { answer } = useAnswer(() => call('list_sign_ins', {}))
  const runsIt = household?.role === 'runs'
  const isAlone = runsIt && household.people.length < 2
  const hasNoPlaces =
    runsIt && copy.households.some(({ id, places }) => id === household.id && places.length === 0)
  const hasOneWay = answer.state === 'ready' && answer.value.sign_ins.filter(({ works }) => works).length < 2
  const app = useAppOffer(state.offers_android_app)
  if (!isAlone && !hasNoPlaces && !hasOneWay && !app.is_offered) return null

  return (
    <Card title={say('next_steps')}>
      <ul class="rows">
        {isAlone ? (
          <li data-still="next invite">
            <button type="button" class="row" onClick={() => setInviting(true)}>
              <Row icon="household" title={say('invite_those')} text={say('invite_those_text')} />
            </button>
          </li>
        ) : null}
        {hasNoPlaces ? (
          <RowLink
            still="places"
            href="/pantry"
            icon="pantry"
            title={say('set_up_places')}
            text={say('set_up_places_text')}
          />
        ) : null}
        {app.is_offered ? <AppOffer say={say} onHide={app.hide} /> : null}
        {hasOneWay ? (
          <RowLink
            still="second way"
            href="/account"
            icon="key"
            title={say('second_way')}
            text={say('second_way_text')}
          />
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

const useMade = () => {
  const { route } = useLocation()

  return (list_id: string) => route(`/lists/${list_id}`)
}

const FirstHousehold = ({ here }: { here: Here }) => {
  const { say } = here
  const [isMaking, setMaking] = useState(false)
  const openMade = useMade()

  return (
    <Page title={say('who_do_you_shop_with')} text={say('first_household_text')}>
      <WaysIn here={here} />
      <div class="buttons">
        <Button icon="plus" onClick={() => setMaking(true)}>
          {say('list_without_household')}
        </Button>
      </div>
      {isMaking ? <NewListDialog here={here} onClose={() => setMaking(false)} onMade={openMade} /> : null}
    </Page>
  )
}

const FirstList = ({ here, name }: { here: Here; name: string }) => (
  <Page title={here.say('what_to_buy')} text={here.say('first_list_text', { name })}>
    <Card>
      <NewList here={here} hasStarters onMade={useMade()} />
    </Card>
    <NextSteps here={here} />
    <DeletedLink here={here} />
  </Page>
)

const DeletedLink = ({ here: { say } }: { here: Here }) => (
  <p>
    <a href="/lists/deleted">{say('deleted_lists')}</a>
  </p>
)

const ListCard = ({ here, shown }: { here: Here; shown: ShownList }) => {
  const { list } = shown

  return (
    <li data-still={`list ${list.id}`}>
      <a class="list-card" href={`/lists/${list.id}`}>
        <Dial list={list} />
        <span class="grow">
          <strong>{list.name}</strong>
          <small>{statusOf(here, shown, 'card')}</small>
          <span class="unseen">{here.say('left_of', { left: list.left, ticked: list.ticked })}</span>
        </span>
        <span class="faces" aria-hidden="true">
          {list.people.slice(0, 5).map((person) => (
            <Avatar key={person.id} person={person} />
          ))}
        </span>
      </a>
    </li>
  )
}

const ListCards = ({ here, title, lists }: { here: Here; title: string | undefined; lists: ShownList[] }) =>
  lists.length === 0 ? null : (
    <section class="list-cards">
      {title === undefined ? null : <h2>{title}</h2>}
      <ul>
        {lists.map((shown) => (
          <ListCard key={shown.list.id} here={here} shown={shown} />
        ))}
      </ul>
    </section>
  )

export const Home = ({ here }: { here: Here }) => {
  const { say, household, lists, copy, contact } = here
  const [isMaking, setMaking] = useState(false)
  const openMade = useMade()
  const { of_household, only_mine, shared } = listGroups(lists, household?.id)
  if (lists.length === 0 && copy.read_by === null) {
    return (
      <Page title={household?.name ?? say('lists')}>
        <p class="soft">{say(contact === 'asking' || contact === 'good' ? 'waiting' : 'load_failed')}</p>
      </Page>
    )
  }
  if (household === undefined && lists.length === 0) return <FirstHousehold here={here} />
  if (household !== undefined && of_household.length + only_mine.length + shared.length === 0) {
    return <FirstList here={here} name={household.name} />
  }

  return (
    <Page
      title={household?.name ?? say('lists')}
      actions={
        <Button look="main" icon="plus" onClick={() => setMaking(true)}>
          {say('new_list')}
        </Button>
      }
    >
      <ListCards here={here} title={undefined} lists={of_household} />
      <ListCards here={here} title={say('only_me')} lists={only_mine} />
      <ListCards here={here} title={say('shared_with_you')} lists={shared} />
      <NextSteps here={here} />
      <DeletedLink here={here} />
      {isMaking ? (
        <NewListDialog
          here={here}
          onClose={() => setMaking(false)}
          onMade={(list_id) => {
            setMaking(false)
            openMade(list_id)
          }}
        />
      ) : null}
    </Page>
  )
}
