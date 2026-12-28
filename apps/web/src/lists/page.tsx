import type { RefObject } from 'preact'

import { useLocation } from 'preact-iso'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { Avatar } from '../avatar.tsx'
import { clearable } from '../copy/shown.ts'
import { Button } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { Page, useTitle } from '../page.tsx'
import { pantryOf } from '../pantry/words.ts'
import { Add } from './add.tsx'
import { Dial } from './dial.tsx'
import { FedBy } from './fed.tsx'
import { IcaAgain, IcaMark } from './ica.tsx'
import { findItem, ItemPanel } from './item.tsx'
import { useLanding } from './landing.ts'
import { type Asked, ListDialogs } from './menu.tsx'
import { hasAnyLeft } from './places.ts'
import { type OpenItem, Rows } from './rows.tsx'
import { isNarrow, isPhone } from './size.ts'
import { useStill } from './still.ts'
import { isCutOff, statusOf } from './words.ts'

const isPlainClick = ({ button, ctrlKey, metaKey, shiftKey, altKey }: MouseEvent): boolean =>
  button === 0 && !ctrlKey && !metaKey && !shiftKey && !altKey

const useMoving = (list_id: string) => {
  const { path, query, route } = useLocation()
  const at_list = `/lists/${list_id}`
  const isAdding = path === at_list && query['add'] !== undefined
  const isAtList = path === at_list && !isAdding
  const scrolled = useRef(0)
  const came_from_list = useRef(false)

  const goIn = (href: string) => {
    scrolled.current = scrollY
    came_from_list.current = true
    route(href)
  }

  const goBack = () => {
    if (isAtList) return
    if (came_from_list.current) history.back()
    else route(at_list, true)
    came_from_list.current = false
  }

  useLayoutEffect(() => {
    if (isAtList && scrolled.current > 0) scrollTo(0, scrolled.current)
    if (isAdding) scrollTo(0, 0)
  }, [isAtList, isAdding])

  return { route, goIn, goBack, at_list, isAdding, isAtList }
}

const People = ({ shown: { list } }: { shown: ShownList }) => (
  <span class="faces" aria-label={list.people.map(({ name }) => name).join(', ')} role="img">
    {list.people.slice(0, 6).map((person) => (
      <Avatar key={person.id} person={person} />
    ))}
  </span>
)

const Head = ({ here, shown, onAsk }: { here: Here; shown: ShownList; onAsk: (what: Asked) => void }) => {
  const { say } = here
  const { list } = shown

  return (
    <header class="list-head">
      <a class="round to-lists" href="/" aria-label={say('back_to_lists')}>
        <Icon name="back" />
      </a>
      <Dial list={list} />
      <div class="grow">
        <h1 tabIndex={-1}>{list.name}</h1>
        <div class="who">
          {list.people.length > 1 && !isCutOff(here) ? <People shown={shown} /> : null}
          <span class="soft">{statusOf(here, shown, 'page')}</span>
          <IcaMark here={here} list={list} onAsk={() => onAsk('ica')} />
        </div>
        <span class="unseen">{say('left_of', { left: list.left, ticked: list.ticked })}</span>
      </div>
      <div class="buttons">
        <Button icon="share" onClick={() => onAsk('share')}>
          <span class="wide-only">{say('share')}</span>
        </Button>
        <button type="button" class="round" aria-label={say('list_menu')} onClick={() => onAsk('menu')}>
          <Icon name="more" />
        </button>
      </div>
    </header>
  )
}

const WithoutConnection = ({ here: { say } }: { here: Here }) => (
  <section class="card without">
    <h2>{say('without_connection')}</h2>
    <div>
      <Icon name="tick" />
      <p>
        <strong>{say('works_as_usual')}</strong>
        {say('works_as_usual_text')}
      </p>
    </div>
    <div>
      <Icon name="clock" />
      <p>
        <strong>{say('has_to_wait')}</strong>
        {say('has_to_wait_text')}
      </p>
    </div>
  </section>
)

const Empty = ({
  here,
  shown: { items, list },
  hasLeft,
}: {
  here: Here
  shown: ShownList
  hasLeft: boolean
}) => {
  const { say } = here
  const isNew = items.length === 0 && list.latest === null
  const canPutAway = clearable(items).length > 0 && pantryOf(here, list.household_id) !== undefined

  return hasLeft ? null : (
    <section class="all-done">
      <h2>{say(isNew ? 'list_empty' : 'all_done')}</h2>
      <p>{say(isNew ? 'list_empty_text' : 'all_done_text')}</p>
      {canPutAway ? (
        <div class="buttons">
          <a class="button main" href={`/lists/${list.id}/put-away`}>
            {say('put_away')}
          </a>
        </div>
      ) : null}
    </section>
  )
}

const Side = ({
  here,
  shown,
  open,
  onLeave,
  panel,
}: {
  here: Here
  shown: ShownList
  open: string | undefined
  onLeave: () => void
  panel: RefObject<HTMLElement>
}) => {
  const { say } = here
  if (open === undefined) return isCutOff(here) ? <WithoutConnection here={here} /> : null
  const item = findItem(shown, open)

  return (
    <aside class="card panel" ref={panel}>
      {item === undefined ? (
        <>
          <p>{say('item_gone')}</p>
          <div class="buttons">
            <Button onClick={onLeave}>{say('back_to_list')}</Button>
          </div>
        </>
      ) : (
        <ItemPanel key={open} here={here} shown={shown} item={item} onLeave={onLeave} />
      )}
    </aside>
  )
}

const OpenList = ({ here, shown, open }: { here: Here; shown: ShownList; open: string | undefined }) => {
  const { list } = shown
  const { live, household, households, choose } = here
  const { route, goIn, goBack, at_list, isAdding, isAtList } = useMoving(list.id)
  const { landed, land, adding } = useLanding(isAdding, isAtList, isPhone)
  const { groups, rows } = useStill(shown, here.lang, landed)
  const hasLeft = hasAnyLeft(groups)
  const [asked, setAsked] = useState<Asked>()
  const [askedIca] = useState(list.ica_state === 'sign_in_again')
  const field = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLElement>(null)
  const was_open = useRef<string>()
  const was_adding = useRef(isAdding)
  useTitle(list.name)

  useEffect(() => {
    live.watch(list.id)

    return () => live.watch(null)
  }, [list.id])

  useEffect(() => {
    const { household_id } = list
    if (
      household_id !== null &&
      household_id !== household?.id &&
      households.some(({ id }) => id === household_id)
    ) {
      choose(household_id)
    }
  }, [list.id, list.household_id])

  useEffect(() => {
    if (was_adding.current && !isAdding) field.current?.blur()
    was_adding.current = isAdding
  }, [isAdding])

  useLayoutEffect(() => {
    if (open !== undefined) {
      panel.current?.querySelector('h2')?.focus({ preventScroll: !isNarrow() })
      was_open.current = open
    } else if (document.activeElement === document.body) {
      const link = document.querySelector<HTMLElement>(`#thing-${was_open.current ?? 'none'} .open-it`)
      const place = link ?? document.querySelector<HTMLElement>('main h1')
      place?.focus({ preventScroll: true })
    }
  }, [open])

  const openItem: OpenItem = (event, item_id) => {
    if (!isPlainClick(event)) return
    event.preventDefault()
    event.stopPropagation()
    if (isNarrow()) goIn(`${at_list}/${item_id}`)
    else route(open === item_id ? at_list : `${at_list}/${item_id}`, true)
  }

  return (
    <div class={`list-page${open === undefined ? '' : ' has-open'}${isAdding ? ' is-adding' : ''}`}>
      <Head here={here} shown={shown} onAsk={setAsked} />
      <div class="list-body">
        <div class="list-main">
          <div class="adding-head">
            <button type="button" class="round" aria-label={here.say('back_to_list')} onClick={goBack}>
              <Icon name="back" />
            </button>
            <h2>{here.say('add_to_list')}</h2>
          </div>
          <Add
            here={here}
            shown={shown}
            field={field}
            section={adding}
            isAdding={isAdding}
            isEmpty={!hasLeft}
            onStart={() => {
              if (isPhone() && !isAdding) goIn(`${at_list}?add=1`)
            }}
            onAdded={land}
          />
          <div class="all-things">
            {askedIca ? <IcaAgain here={here} list={list} onAsk={() => setAsked('ica')} /> : null}
            <FedBy here={here} list={list} />
            <Empty here={here} shown={shown} hasLeft={hasLeft} />
            <div class="all-rows" ref={rows}>
              <Rows
                here={here}
                shown={shown}
                groups={groups}
                open={open}
                onOpen={openItem}
                onClear={() => setAsked('clear')}
              />
            </div>
          </div>
        </div>
        <Side
          here={here}
          shown={shown}
          open={open}
          panel={panel}
          onLeave={() => (isNarrow() ? goBack() : route(at_list, true))}
        />
      </div>
      {asked === undefined ? null : <ListDialogs here={here} shown={shown} asked={asked} onAsk={setAsked} />}
    </div>
  )
}

export const ListPage = ({ here, params }: { here: Here; params: { id?: string; item?: string } }) => {
  const { say, lists, copy, contact } = here
  const shown = lists.find(({ list }) => list.id === params.id)
  if (shown !== undefined) {
    return <OpenList key={shown.list.id} here={here} shown={shown} open={params.item} />
  }
  if (contact === 'asking' || (copy.read_by === null && contact === 'good')) {
    return <p class="soft">{say('waiting')}</p>
  }

  return (
    <Page title={say('list_gone')} text={say('list_gone_text')}>
      <p>
        <a href="/">{say('back_to_lists')}</a>
      </p>
    </Page>
  )
}
