import type { Item, ItemPart, Label } from '@grotti/shared'

import { adderOf, doerOf, hasId, labelsOn, sectionsOn } from '@grotti/shared'
import { useRef, useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'

import { AmountField } from '../amount-field.tsx'
import { call } from '../api.ts'
import { Avatar } from '../avatar.tsx'
import { Comments } from '../comments.tsx'
import { isTicked } from '../copy/shown.ts'
import { momentOf } from '../dates.ts'
import { Button } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { KeptChoice } from '../kept.tsx'
import { MergeDialog } from '../merge.tsx'
import { canRemember, leftOfBoth, mergeable } from '../merging.ts'
import { pantryOf } from '../pantry/words.ts'
import { figuresIn, figuresOf } from './figures.ts'
import { LabelName } from './label-name.tsx'
import { isPutOff, lastPutOff } from './later.ts'
import { NameField } from './name-field.tsx'
import { SectionField } from './section-field.tsx'
import { howManyHave, labelling } from './selecting.ts'
import { createTurns } from './turns.ts'
import { amountOf, deedOf, isMe, nameOf, whoIs } from './words.ts'

interface InItem {
  here: Here
  shown: ShownList
  item: Item
}

const Amount = ({ here, shown, item }: InItem) => (
  <AmountField
    here={here}
    label={here.say('amount')}
    now={amountOf(here, shown, item.total)}
    onAmount={(quantity) =>
      void here.live.make({
        operation: 'set_item_amount',
        input: {
          list_id: item.list_id,
          item_id: item.id,
          ...(quantity ?? { amount: null, unit: null }),
        },
      })
    }
  />
)

const Part = ({ here, shown, part }: { here: Here; shown: ShownList; part: ItemPart }) => {
  const { say } = here
  const { kind, label, url, amount, unit } = part
  const by = kind === 'need' ? doerOf({ by: part.by, did: 'needs' }) : part.by
  const by_hand = isMe(here, by) ? say('written_by_you') : say('written_by', { who: nameOf(here, by) })
  const name = label ?? (kind === 'total' ? by_hand : whoIs(here, by))

  return (
    <li>
      {label === null ? <Avatar person={by} /> : <Icon name={kind === 'need' ? 'link' : 'recipes'} />}
      <span class="grow">
        {url === null ? (
          name
        ) : (
          <a href={url} target="_blank" rel="noreferrer">
            {name}
          </a>
        )}
      </span>
      <strong>
        {amount === null ? (
          <span class="soft">{say('without_amount')}</span>
        ) : (
          amountOf(here, shown, [{ amount, unit }])
        )}
      </strong>
    </li>
  )
}

const Parts = ({ here, shown, item }: InItem) =>
  item.parts.length < 2 && item.parts.every(({ label }) => label === null) ? null : (
    <section>
      <h3>{here.say('added_from')}</h3>
      <ul class="rows small">
        {item.parts.map((part) => (
          <Part key={part.id} here={here} shown={shown} part={part} />
        ))}
      </ul>
    </section>
  )

const sectionOf = ({ lang }: Here, { list, sections }: ShownList, { section_id }: Item): string | undefined =>
  sectionsOn(list, sections, lang).find(({ id }) => id === section_id)?.name

const Merge = ({ here, shown, item, onClose }: InItem & { onClose: () => void }) => {
  const { list } = shown
  const pantry = pantryOf(here, list.household_id)

  return (
    <MergeDialog
      here={here}
      one={item}
      others={mergeable(shown, item)}
      textOf={(other) =>
        [amountOf(here, shown, other.to_buy), sectionOf(here, shown, other)].filter((text) => text).join(', ')
      }
      amountOfBoth={(both) => amountOf(here, shown, leftOfBoth(pantry, both))}
      canRemember={(other) => canRemember(pantry, item, other)}
      onMerge={({ id: item_id, other_id, remembers: in_pantry_too }) =>
        call('merge_items', { list_id: list.id, item_id, other_id, in_pantry_too })
      }
      onClose={onClose}
    />
  )
}

const LabelButton = ({ here: { live }, item, label }: Omit<InItem, 'shown'> & { label: Label }) => {
  const [turns] = useState(() => createTurns(() => performance.now()))
  const isOn = howManyHave([item], label) > 0
  turns.shows(isOn)

  return (
    <button
      type="button"
      aria-pressed={isOn}
      onPointerDown={turns.press}
      onPointerUp={turns.release}
      onClick={() => {
        if (turns.mayTurn()) void live.make(...labelling([item], label))
      }}
    >
      <LabelName label={label} />
    </button>
  )
}

const Labels = ({ here, shown: { list, labels }, item }: InItem) => {
  const title = here.say('labels')

  return labels.length === 0 ? null : (
    <section class="item-labels" data-still={`labels ${item.id}`}>
      <h3>{title}</h3>
      <div class="choose-chips" role="group" aria-label={title}>
        {labelsOn(list, labels, here.lang).map((label) => (
          <LabelButton key={label.id} here={here} item={item} label={label} />
        ))}
      </div>
    </section>
  )
}

export const findItem = ({ items }: ShownList, id: string): Item | undefined =>
  items.find((item) => hasId(item, id))

const whatWasDone = (here: Here, item: Item): string | null => {
  const [tick] = item.ticks
  const last = tick ?? lastPutOff(item)
  if (last === undefined) return null
  const { say } = here
  const when = momentOf(last.at, here)
  const who = nameOf(here, last.by)
  if (isMe(here, last.by)) return say(tick === undefined ? 'put_off_by_you' : 'ticked_by_you', { when })

  return say(tick === undefined ? 'put_off_by' : 'ticked_by', { who, when })
}

const Choosing = ({
  here,
  item,
  began_at,
  onLeave,
}: Omit<InItem, 'shown'> & { began_at: string; onLeave: () => void }) => {
  const { say, live } = here
  const input = { list_id: item.list_id, item_id: item.id }
  const [turns] = useState(() => createTurns(() => performance.now()))
  const hasBeen = useRef(false)
  const off = isTicked(item) || item.enough || item.kept !== null
  if (!off) hasBeen.current = true
  if (!hasBeen.current) return null
  const isAway = isPutOff(item, began_at)
  if (!off) turns.shows(isAway)

  return (
    <section class="choosing" data-still={`choosing ${item.id}`}>
      <div class="buttons" onPointerDown={turns.press} onPointerUp={turns.release}>
        <Button
          look="main"
          icon="tick"
          off={off}
          onClick={() => {
            void live.make({ operation: 'tick_item', input })
            onLeave()
          }}
        >
          {say('tick_it_off')}
        </Button>
        <Button
          icon={isAway ? 'cart' : 'later'}
          off={off}
          onClick={() => {
            if (!turns.mayTurn()) return
            void live.make({ operation: isAway ? 'bring_back_item' : 'put_off_item', input })
            onLeave()
          }}
        >
          {say(isAway ? 'get_now' : 'get_next_time')}
        </Button>
      </div>
      <p class="soft">{whatWasDone(here, item)}</p>
    </section>
  )
}

export const ItemPanel = ({
  here,
  shown,
  item,
  began_at,
  onLeave,
}: InItem & { began_at: string | undefined; onLeave: () => void }) => {
  const { say, live } = here
  const [isMerging, setMerging] = useState(false)
  const removed = useRef(false)
  const figures = figuresOf(here, shown, item)
  const adder = adderOf(item.added_by, shown.list.fed_by)
  const section = sectionOf(here, shown, item) ?? say('without_section')

  const leaveRemoved = () => {
    removed.current = true
    onLeave()
  }

  return (
    <>
      <header>
        <button type="button" class="round to-list" aria-label={say('back_to_list')} onClick={onLeave}>
          <Icon name="back" />
        </button>
        <div class="grow">
          <h2 tabIndex={-1}>{item.name}</h2>
          <p class="soft">
            {isMe(here, adder)
              ? say('item_where_you', { section })
              : say('item_where', { section, who: nameOf(here, adder) })}
          </p>
        </div>
        <button
          type="button"
          class="round"
          aria-label={say('remove_item', { name: item.name })}
          onClick={() => {
            void live.make({
              operation: 'remove_item',
              input: { list_id: item.list_id, item_id: item.id },
            })
            leaveRemoved()
          }}
        >
          <Icon name="trash" />
        </button>
      </header>
      {item.kept === null ? null : (
        <KeptChoice
          here={here}
          kept={item.kept}
          on={{ item_id: item.id }}
          tell={(deed) => deedOf(here, shown, deed, item.name)}
          who_sees={say('kept_everyone')}
          onRemoved={leaveRemoved}
        />
      )}
      {began_at === undefined ? null : (
        <Choosing here={here} item={item} began_at={began_at} onLeave={onLeave} />
      )}
      <NameField here={here} shown={shown} item={item} removed={removed} />
      <Amount here={here} shown={shown} item={item} />
      {figures === undefined ? null : (
        <p class="soft">
          {figuresIn(here, figures)}
          {figures.home?.is === 'not_counted' ? (
            <>
              {'. '}
              <a href={`/pantry/things/${figures.home.thing_id}`}>{say('count_first')}</a>
            </>
          ) : null}
        </p>
      )}
      <SectionField here={here} shown={shown} item={item} isShopping={began_at !== undefined} />
      <Labels here={here} shown={shown} item={item} />
      <div class="buttons" data-still="merge the item">
        <Button onClick={() => setMerging(true)}>{say('merge')}</Button>
      </div>
      <Parts here={here} shown={shown} item={item} />
      <section class="comments">
        <h3>{say('comments')}</h3>
        <Comments
          here={here}
          comments={item.comments}
          on={{ list_id: item.list_id, item_id: item.id }}
          none={say('no_comments')}
        />
      </section>
      {isMerging ? <Merge here={here} shown={shown} item={item} onClose={() => setMerging(false)} /> : null}
    </>
  )
}
