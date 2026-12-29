import type { ComponentChildren } from 'preact'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { Asked } from './menu.tsx'
import type { Shopping } from './use-shopping.ts'

import { Avatar } from '../avatar.tsx'
import { Button } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { Dial } from './dial.tsx'
import { IcaMark } from './ica.tsx'
import { countedWhile } from './later.ts'
import { isCutOff, statusOf, whoShops } from './words.ts'

const People = ({ shown: { list } }: { shown: ShownList }) => (
  <span class="faces" aria-label={list.people.map(({ name }) => name).join(', ')} role="img">
    {list.people.slice(0, 6).map((person) => (
      <Avatar key={person.id} person={person} />
    ))}
  </span>
)

export const ShopButton = ({
  here: { say },
  shopping: { began_at, start, finish },
  isMain,
}: {
  here: Here
  shopping: Shopping
  isMain: boolean
}) => (
  <button
    type="button"
    class={`button ${isMain ? 'main' : 'plain'} shop-button`}
    onClick={began_at === undefined ? start : finish}
  >
    {began_at === undefined ? <Icon name="cart" /> : isMain ? <Icon name="tick" /> : null}
    {say(began_at === undefined ? 'shop' : 'done')}
  </button>
)

const Frame = ({
  here: { say },
  shown: { list },
  counted,
  look = '',
  about,
  children,
}: {
  here: Here
  shown: ShownList
  counted: Pick<ShownList['list'], 'left' | 'ticked'>
  look?: string
  about: ComponentChildren
  children: ComponentChildren
}) => (
  <header class={`list-head${look}`}>
    <a class="round to-lists" href="/" aria-label={say('back_to_lists')}>
      <Icon name="back" />
    </a>
    <Dial list={counted} />
    <div class="grow">
      <h1 tabIndex={-1}>{list.name}</h1>
      <div class="who">{about}</div>
      <span class="unseen">{say('left_of', { left: counted.left, ticked: counted.ticked })}</span>
    </div>
    <div class="buttons">{children}</div>
  </header>
)

export const Head = ({
  here,
  shown,
  shopping,
  isShopMain,
  onAsk,
}: {
  here: Here
  shown: ShownList
  shopping: Shopping
  isShopMain: boolean
  onAsk: (what: Asked) => void
}) => {
  const { say } = here
  const { list } = shown
  const { began_at } = shopping
  if (began_at !== undefined) {
    return (
      <Frame
        here={here}
        shown={shown}
        counted={countedWhile(shown, began_at)}
        look=" is-green"
        about={
          <>
            <Icon name="cart" />
            <span class="soft">{whoShops(here, shown)}</span>
          </>
        }
      >
        <ShopButton here={here} shopping={shopping} isMain={false} />
      </Frame>
    )
  }

  return (
    <Frame
      here={here}
      shown={shown}
      counted={list}
      about={
        <>
          {list.people.length > 1 && !isCutOff(here) ? <People shown={shown} /> : null}
          <span class="soft">{statusOf(here, shown, 'page')}</span>
          <IcaMark here={here} list={list} onAsk={() => onAsk('ica')} />
        </>
      }
    >
      <ShopButton here={here} shopping={shopping} isMain={isShopMain} />
      <span data-still="share and more">
        <Button icon="share" onClick={() => onAsk('share')}>
          <span class="wide-only">{say('share')}</span>
        </Button>
        <button type="button" class="round" aria-label={say('list_menu')} onClick={() => onAsk('menu')}>
          <Icon name="more" />
        </button>
      </span>
    </Frame>
  )
}
