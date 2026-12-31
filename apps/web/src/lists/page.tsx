import type { ComponentChildren, RefObject } from 'preact'

import { hasId } from '@grotti/shared'
import { useLocation } from 'preact-iso'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { clearable, isTicked } from '../copy/shown.ts'
import { Button } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { Page, useTitle } from '../page.tsx'
import { pantryOf } from '../pantry/words.ts'
import { usePhone } from '../use-phone.ts'
import { Add } from './add.tsx'
import { TellOfAdded, useAddedMeanwhile } from './added-meanwhile.tsx'
import { CartCard, useCartCard, whatIsLeft } from './cart-card.tsx'
import { FedBy } from './fed.tsx'
import { Head, ShopButton } from './head.tsx'
import { IcaAgain } from './ica.tsx'
import { findItem, ItemPanel } from './item.tsx'
import { useLanding } from './landing.ts'
import { countedWhile, isPutOff, lastPutOff } from './later.ts'
import { type Asked, ListDialogs } from './menu.tsx'
import { hasAnyLeft, isBeside } from './places.ts'
import { type Opening, Rows } from './rows.tsx'
import { WhatIsSelected } from './selected.tsx'
import { useSelecting } from './selecting.ts'
import { isNarrow, isPhone, useNarrow } from './size.ts'
import { useStill } from './still.ts'
import { type Shopping, useShopping } from './use-shopping.ts'
import { isCutOff } from './words.ts'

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

const Notice = ({ title, text, children }: { title: string; text: string; children?: ComponentChildren }) => (
  <section class="all-done" data-still="all done">
    <h2>{title}</h2>
    <p>{text}</p>
    {children}
  </section>
)

const canPutAway = (here: Here, { items, list }: ShownList): boolean =>
  clearable(items).length > 0 && pantryOf(here, list.household_id) !== undefined

const Empty = ({ here, shown, began_at }: { here: Here; shown: ShownList; began_at: string | undefined }) => {
  const { say } = here
  const { items, list } = shown
  if (items.length === 0 && list.latest === null) {
    return <Notice title={say('list_empty')} text={say('list_empty_text')} />
  }
  const isGot = items.some((item) => isTicked(item) || lastPutOff(item) !== undefined)
  if (began_at !== undefined && isGot) {
    return (
      <Notice
        title={say('nothing_left')}
        text={whatIsLeft(here, shown, (item) => isPutOff(item, began_at))}
      />
    )
  }

  return (
    <Notice title={say('all_done')} text={say('all_done_text')}>
      {began_at === undefined && canPutAway(here, shown) ? (
        <div class="buttons">
          <a class="button main" href={`/lists/${list.id}/put-away`}>
            {say('put_away')}
          </a>
        </div>
      ) : null}
    </Notice>
  )
}

const Hint = ({ here: { say }, onClose }: { here: Here; onClose: () => void }) => (
  <section class="shopping-hint" data-still="shopping hint">
    <p class="grow">{say(usePhone() ? 'shopping_hint' : 'shopping_hint_wide')}</p>
    <button type="button" class="round" aria-label={say('close')} onClick={onClose}>
      <Icon name="cross" />
    </button>
  </section>
)

const Panel = ({
  here,
  shown,
  open,
  began_at,
  onLeave,
  panel,
}: {
  here: Here
  shown: ShownList
  open: string
  began_at: string | undefined
  onLeave: () => void
  panel: RefObject<HTMLElement>
}) => {
  const { say } = here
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
        <ItemPanel key={open} here={here} shown={shown} item={item} began_at={began_at} onLeave={onLeave} />
      )}
    </aside>
  )
}

const useMoment = ({ list }: ShownList, { live, household, households, choose }: Here) => {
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
}

const useTop = (began_at: string | undefined) => {
  const was = useRef(began_at)

  useLayoutEffect(() => {
    if (was.current !== began_at) scrollTo(0, 0)
    was.current = began_at
  }, [began_at])
}

const useCards = (
  here: Here,
  shown: ShownList,
  began_at: string | undefined,
  { hasCart, hasLeft }: { hasCart: boolean; hasLeft: boolean },
) => {
  const { told: carted, close: closeCard } = useCartCard(shown, began_at, hasCart)
  const isPuttingAwayMain = carted !== undefined || (!hasLeft && canPutAway(here, shown))

  return {
    carted,
    closeCard,
    isShopMain: began_at === undefined ? !isPuttingAwayMain : countedWhile(shown, began_at).left === 0,
  }
}

const LIT = 1600

const lightUp = (item_ids: readonly string[]) => {
  const rows = item_ids
    .flatMap((id) => document.getElementById(`thing-${id}`) ?? [])
    .toSorted((one, other) => one.getBoundingClientRect().top - other.getBoundingClientRect().top)
  const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches
  rows[0]?.querySelector<HTMLElement>('.tick-off')?.focus({ preventScroll: true })
  rows[0]?.scrollIntoView({ block: 'center', behavior: isCalm ? 'auto' : 'smooth' })
  for (const row of rows) {
    row.animate({ background: ['var(--highlight)', 'var(--highlight)', 'transparent'] }, LIT)
  }
}

const useLitUp = () => {
  const [wanted, setWanted] = useState<readonly string[]>([])

  useLayoutEffect(() => {
    if (wanted.length > 0) lightUp(wanted)
  }, [wanted])

  return setWanted
}

const Cards = ({
  here,
  shown,
  shopping: { began_at, isHinting, closeHint },
  hasLeft,
  carted,
  closeCard,
  onAsk,
}: {
  here: Here
  shown: ShownList
  shopping: Shopping
  hasLeft: boolean
  carted: ShownList | undefined
  closeCard: () => void
  onAsk: (what: Asked) => void
}) => {
  const { list } = shown
  const [askedIca] = useState(list.ica_state === 'sign_in_again')

  return (
    <>
      {carted === undefined ? null : (
        <CartCard here={here} shown={carted} onClear={() => onAsk('clear')} onClose={closeCard} />
      )}
      {isHinting ? <Hint here={here} onClose={closeHint} /> : null}
      {askedIca ? <IcaAgain here={here} list={list} onAsk={() => onAsk('ica')} /> : null}
      <FedBy here={here} list={list} />
      {hasLeft || carted !== undefined ? null : <Empty here={here} shown={shown} began_at={began_at} />}
    </>
  )
}

const Side = ({
  here,
  panel,
  hasRoom,
  children,
}: {
  here: Here
  panel: ComponentChildren
  hasRoom: boolean
  children: ComponentChildren
}) => {
  if (panel === null && children === null) {
    if (isCutOff(here)) return <WithoutConnection here={here} />

    return hasRoom ? <div class="side" /> : null
  }

  return (
    <div class="side">
      {panel}
      {children}
    </div>
  )
}

const looksOf = (looks: Record<string, boolean>): string =>
  Object.entries(looks)
    .flatMap(([look, is]) => (is ? [` ${look}`] : []))
    .join('')

const OpenList = ({ here, shown, open }: { here: Here; shown: ShownList; open: string | undefined }) => {
  const { list } = shown
  const { route, goIn, goBack, at_list, isAdding, isAtList } = useMoving(list.id)
  const { landed, land, adding } = useLanding(isAdding, isAtList, isPhone)
  const shopping = useShopping(here, shown)
  const { began_at } = shopping
  const { groups, leaving, page, settle } = useStill(shown, here.lang, landed, began_at)
  const { added, forget } = useAddedMeanwhile(here, shown, began_at)
  const { selecting, ...choosing } = useSelecting(shown.items, began_at)
  const show = useLitUp()
  const narrow = useNarrow()
  const beside = began_at === undefined || narrow ? [] : groups.filter(isBeside)
  const hasCart = groups.some(({ kind }) => kind === 'cart')
  const hasLeft = hasAnyLeft(groups)
  const { carted, closeCard, isShopMain } = useCards(here, shown, began_at, { hasCart, hasLeft })
  const [asked, setAsked] = useState<Asked>()
  const field = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLElement>(null)
  const was_open = useRef<string>()
  const was_adding = useRef(isAdding)
  useMoment(shown, here)
  useTop(began_at)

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

  const openItem = (item_id: string) => {
    if (isNarrow()) goIn(`${at_list}/${item_id}`)
    else route(open === item_id ? at_list : `${at_list}/${item_id}`, true)
  }
  const opening: Opening = {
    isOpen: (item) => open !== undefined && hasId(item, open),
    onHold: openItem,
    onLink: (event, item_id) => {
      if (!isPlainClick(event)) return
      event.preventDefault()
      event.stopPropagation()
      openItem(item_id)
    },
  }
  const showAdded = () => {
    forget()
    settle()
    show(added.map(({ item }) => item.id))
  }
  const leave = () => (isNarrow() ? goBack() : route(at_list, true))
  const in_rows = {
    here,
    shown,
    leaving,
    began_at,
    opening,
    selecting,
    onClear: () => setAsked('clear'),
    hasLinks: began_at === undefined && carted === undefined,
  }
  const isCovered = open !== undefined && narrow
  const hasSelected = choosing.selected.length > 0 && !isCovered
  const looks = looksOf({
    'has-open': open !== undefined,
    'is-adding': isAdding,
    'is-selecting': hasSelected,
    'is-shopping': began_at !== undefined,
  })

  return (
    <div class={`list-page${looks}`} ref={page}>
      <Head here={here} shown={shown} shopping={shopping} isShopMain={isShopMain} onAsk={setAsked} />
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
            isEmpty={!hasLeft && began_at === undefined}
            onStart={() => {
              if (isPhone() && !isAdding) goIn(`${at_list}?add=1`)
            }}
            onAdded={land}
          >
            <ShopButton here={here} shopping={shopping} isMain={isShopMain} />
          </Add>
          <div class="all-things">
            <Cards
              here={here}
              shown={shown}
              shopping={shopping}
              hasLeft={hasLeft}
              carted={carted}
              closeCard={closeCard}
              onAsk={setAsked}
            />
            <div class="all-rows">
              <Rows {...in_rows} groups={groups.filter((group) => !beside.includes(group))} />
            </div>
          </div>
        </div>
        <Side
          here={here}
          panel={
            open === undefined ? null : (
              <Panel
                here={here}
                shown={shown}
                open={open}
                began_at={began_at}
                panel={panel}
                onLeave={leave}
              />
            )
          }
          hasRoom={began_at !== undefined && !narrow}
        >
          {beside.length === 0 ? null : (
            <div class="all-rows beside-rows">
              <Rows {...in_rows} groups={beside} />
            </div>
          )}
        </Side>
      </div>
      {isAdding || isCovered ? null : (
        <TellOfAdded here={here} added={added} onShow={showAdded} onClose={forget} />
      )}
      {isCovered ? null : <WhatIsSelected here={here} shown={shown} began_at={began_at} {...choosing} />}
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
