import { nameKey } from '@grotti/shared'
import { useState } from 'preact/hooks'

import type { ShownPantry } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { IconName } from '../icons.tsx'

import { call } from '../api.ts'
import { isTicked } from '../copy/shown.ts'
import { Problem } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { useInOrder } from '../keys.ts'
import { Page } from '../page.tsx'
import { useDoing } from '../use.ts'
import { AddDialog } from './add.tsx'

const starters = ['place_fridge', 'place_larder', 'place_freezer', 'place_spices', 'place_cellar'] as const

const WhereYouKeepFood = ({ here, pantry }: { here: Here; pantry: ShownPantry }) => {
  const { say, live, contact } = here
  const { household_id, places } = pantry
  const doing = useDoing(say)
  const isOff = contact !== 'good'
  const names = new Set(places.map(({ name }) => nameKey(name)))
  const offers = starters.map((key) => say(key)).filter((name) => !names.has(nameKey(name)))
  const all = useInOrder([
    ...places.map(({ id, name }) => ({ id, also_ids: [nameKey(name)], name, is_there: true })),
    ...offers.map((name) => ({ id: nameKey(name), also_ids: [], name, is_there: false })),
  ])
  const add = (name: string) =>
    void doing.run(async () => {
      await call('add_place', { household_id, name })
      await live.catchUp()
    })

  return (
    <section class="room">
      <h2>{say('where_keep_food')}</h2>
      <ul class="starters">
        {all.map(({ id, name, is_there }) =>
          is_there ? (
            <li key={id} class="starter there" data-still={`starter ${id}`}>
              <Icon name="tick" />
              {name}
            </li>
          ) : (
            <li key={id} data-still={`starter ${id}`}>
              <button
                type="button"
                class="starter"
                aria-label={say('add_named', { name })}
                aria-busy={doing.busy || undefined}
                aria-disabled={isOff || doing.busy || undefined}
                onClick={() => {
                  if (!isOff && !doing.busy) add(name)
                }}
              >
                <Icon name="plus" />
                {name}
              </button>
            </li>
          ),
        )}
        <li data-still="another place">
          <a class="starter" href="/household">
            <Icon name="plus" />
            {say('another_place')}
          </a>
        </li>
      </ul>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </section>
  )
}

const Way = ({ icon, title, text }: { icon: IconName; title: string; text: string }) => (
  <>
    <Icon name={icon} />
    <span class="grow">
      <strong>{title}</strong>
      <small>{text}</small>
    </span>
    <Icon name="next" />
  </>
)

export const EmptyPantry = ({ here, pantry }: { here: Here; pantry: ShownPantry }) => {
  const { say, household, lists } = here
  const [isAdding, setAdding] = useState(false)
  const ticked = lists.find(
    ({ list, items }) => list.household_id === pantry.household_id && items.some(isTicked),
  )

  return (
    <Page title={say('pantry')} text={say('pantry_empty_text')}>
      {household?.role === 'runs' ? <WhereYouKeepFood here={here} pantry={pantry} /> : null}
      <section class="room">
        <h2>{say('fill_it')}</h2>
        <div class="card ways">
          <ul class="rows">
            <li data-still="fill from shopping">
              <a class="row" href={ticked === undefined ? '/' : `/lists/${ticked.list.id}/put-away`}>
                <Way icon="lists" title={say('fill_shopping')} text={say('fill_shopping_text')} />
              </a>
            </li>
            <li data-still="fill by counting">
              <a class="row" href="/pantry/count">
                <Way icon="tick" title={say('fill_shelf')} text={say('fill_shelf_text')} />
              </a>
            </li>
            <li data-still="fill one">
              <button type="button" class="row" onClick={() => setAdding(true)}>
                <Way icon="plus" title={say('fill_one')} text={say('fill_one_text')} />
              </button>
            </li>
          </ul>
        </div>
      </section>
      {isAdding ? <AddDialog here={here} pantry={pantry} name="" onClose={() => setAdding(false)} /> : null}
    </Page>
  )
}
