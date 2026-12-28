import type { Item, Thing } from '@grotti/shared'

import { useId, useRef } from 'preact/hooks'

import type { ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { InPantry } from './by-place.tsx'
import type { Sorting } from './sorting.ts'
import type { ToList } from './to-list.ts'
import type { OnList } from './words.ts'

import { Icon } from '../icons.tsx'
import { useInOrder } from '../keys.ts'
import { amountIn } from '../lists/words.ts'
import { Amount } from './by-place.tsx'
import { Spot } from './spots.tsx'
import { inTotal, whereabouts } from './words.ts'

const Total = ({ here, pantry, thing }: Omit<InPantry, 'lists' | 'sorted_as'> & { thing: Thing }) => {
  const { say } = here
  const total = inTotal(thing)
  if (thing.always_at_home) return <span class="soft">{say('always_at_home')}</span>
  if (thing.stock.length === 0) return <span class="soft">{say('not_at_home_yet')}</span>

  return <Amount here={here} household_id={pantry.household_id} stock={total} />
}

const Where = ({ here, pantry, thing }: Omit<InPantry, 'lists' | 'sorted_as'> & { thing: Thing }) => (
  <>
    {whereabouts(here, pantry, thing).map(({ place_id, name, spot, how_much }) => (
      <span key={place_id ?? ''} class="at">
        {name}
        {spot === '' ? null : (
          <>
            {' '}
            <Spot>{spot}</Spot>
          </>
        )}
        {how_much === '' ? null : ` ${how_much}`}
      </span>
    ))}
  </>
)

const ChooseList = ({ here: { say }, to }: { here: Here; to: ToList }) => {
  const id = useId()
  const { lists, chosen, choose } = to
  if (chosen === undefined) return null

  return (
    <span class="choose-list">
      {lists.length === 1 ? (
        <>
          {say('add_to_which')} <strong>{chosen.name}</strong>
        </>
      ) : (
        <>
          <label for={id}>{say('add_to_which')}</label>
          <select id={id} value={chosen.id} onChange={({ currentTarget }) => choose(currentTarget.value)}>
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </select>
        </>
      )}
    </span>
  )
}

const onListText = (here: Here, { household_id }: ShownPantry, { list, item }: OnList): string =>
  [list.name, amountIn(here, household_id, item.total)].filter((one) => one !== '').join(', ')

const OnLists = ({ to, thing, ...all }: InPantry & { to: ToList; thing: Thing }) => {
  const { here, pantry, lists } = all
  const { say } = here
  const { chosen } = to
  const is_busy = useRef(false)
  const comes = useRef<'add' | 'undo'>()
  const on = lists.get(thing.id) ?? []
  const own = on.filter(({ list }) => list.id === chosen?.id)
  const others = on.filter(({ list }) => list.id !== chosen?.id)
  const added = own.map(({ item }) => item).find(to.isJustAdded)
  const focusWhenItComes = (which: 'add' | 'undo') => (button: HTMLButtonElement | null) => {
    if (button === null || comes.current !== which) return
    comes.current = undefined
    button.focus()
  }
  const press = async (then: 'add' | 'undo', work: () => Promise<unknown>) => {
    if (is_busy.current) return
    is_busy.current = true
    comes.current = then
    await work().finally(() => {
      is_busy.current = false
    })
  }
  const undo = (item: Item) => void press('add', async () => to.undo(item))
  if (chosen === undefined) return null

  return (
    <span class="on-lists">
      {own.length === 0 ? (
        <button
          key="add"
          ref={focusWhenItComes('add')}
          type="button"
          class="button plain add-one"
          data-still={`add ${thing.id}`}
          aria-label={say('add_thing_to', { name: thing.name, list: chosen.name })}
          onClick={() => void press('undo', async () => to.add(thing, chosen))}
        >
          <Icon name="plus" />
          <span>{say('add')}</span>
        </button>
      ) : null}
      {added === undefined ? null : (
        <button
          key="undo"
          ref={focusWhenItComes('undo')}
          type="button"
          class="button quiet undo"
          data-still={`add ${thing.id}`}
          aria-label={say('undo_adding', { name: thing.name, list: chosen.name })}
          onClick={() => undo(added)}
        >
          {say('undo_add')}
        </button>
      )}
      {on.length === 0 ? null : (
        <span class="which">
          {own.map(({ list, item }) => (
            <a
              key={item.id}
              class={item === added ? 'on-it just-added' : 'on-it'}
              data-still={`on ${item.id}`}
              href={`/lists/${list.id}/${item.id}`}
            >
              <Icon name="tick" />
              <span>{onListText(here, pantry, { list, item })}</span>
            </a>
          ))}
          {others.map((one) => (
            <span key={one.item.id}>{onListText(here, pantry, one)}</span>
          ))}
        </span>
      )}
    </span>
  )
}

interface Sorts {
  sorting: Sorting
  onSort: (sorting: Sorting) => void
}

const Tools = ({ here, to, sorts }: { here: Here; to: ToList; sorts: Sorts | undefined }) => {
  const { say } = here

  return (
    <div class="table-tools">
      {sorts === undefined ? null : (
        <select
          aria-label={say('sorting')}
          value={sorts.sorting}
          onChange={({ currentTarget }) => sorts.onSort(currentTarget.value === 'where' ? 'where' : 'name')}
        >
          <option value="name">{say('by_name')}</option>
          <option value="where">{say('by_place')}</option>
        </select>
      )}
      <ChooseList here={here} to={to} />
    </div>
  )
}

const Heading = ({ text, by, sorts }: { text: string; by: Sorting; sorts: Sorts | undefined }) => {
  if (sorts === undefined) return <th scope="col">{text}</th>
  const is_sorted = sorts.sorting === by

  return (
    <th scope="col" aria-sort={is_sorted ? 'ascending' : undefined}>
      <button type="button" class="sort" onClick={() => sorts.onSort(by)}>
        {text}
        {is_sorted ? <Icon name="down" /> : null}
      </button>
    </th>
  )
}

export const ThingTable = ({
  things,
  to,
  sorts,
  onOpen,
  ...all
}: InPantry & {
  things: readonly Thing[]
  to: ToList
  sorts?: Sorts
  onOpen?: () => void
}) => {
  const { here, pantry, sorted_as } = all
  const { say } = here
  const rows = useInOrder(things, sorted_as)

  return (
    <>
      <Tools here={here} to={to} sorts={sorts} />
      <div class="card">
        <table class="all-in-pantry">
          <thead>
            <tr>
              <Heading text={say('thing')} by="name" sorts={sorts} />
              <th scope="col">{say('in_total')}</th>
              <Heading text={say('where')} by="where" sorts={sorts} />
              {to.chosen === undefined ? null : (
                <th scope="col">
                  <ChooseList here={here} to={to} />
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((thing) => (
              <tr key={thing.id} data-still={`thing ${thing.id}`}>
                <th scope="row">
                  <a class="whole" href={`/pantry/things/${thing.id}`} onClick={onOpen}>
                    {thing.name}
                  </a>
                </th>
                <td>
                  <Total here={here} pantry={pantry} thing={thing} />
                </td>
                <td class="soft">
                  <Where here={here} pantry={pantry} thing={thing} />
                </td>
                {to.chosen === undefined ? null : (
                  <td>
                    <OnLists {...all} to={to} thing={thing} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
