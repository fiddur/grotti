import type { AppOptions, ListChoice, Reach, Right, Say } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { everyRightIn, hasRight, usesHouseholds, usesLists, withoutRight, withRight } from '@grotti/shared'

import { Icon } from '../icons.tsx'

const rightTexts = {
  'lists:read': ['right_lists_read', 'right_lists_read_text'],
  'lists:add': ['right_lists_add', 'right_lists_add_text'],
  'lists:write': ['right_lists_write', 'right_lists_write_text'],
  'pantry:read': ['right_pantry_read', 'right_pantry_read_text'],
  'pantry:write': ['right_pantry_write', 'right_pantry_write_text'],
  'recipes:read': ['right_recipes_read', 'right_recipes_read_text'],
  'households:write': ['right_households_write', 'right_households_write_text'],
  'server:write': ['right_server_write', 'right_server_write_text'],
  'people:act': ['right_people_act', 'right_people_act_text'],
} as const

const isExplained = (right: Right): right is keyof typeof rightTexts => right in rightTexts

const Choice = ({
  look,
  on,
  flip,
  text,
  children,
}: {
  look: 'switch' | 'tick'
  on: boolean
  flip: (on: boolean) => void
  text?: string
  children: ComponentChildren
}) => (
  <label class={`choice ${look === 'switch' ? 'toggle' : 'tick'}`}>
    <span class="grow">
      <strong>{children}</strong>
      {text === undefined ? null : <small>{text}</small>}
    </span>
    <input
      type="checkbox"
      role={look === 'switch' ? 'switch' : undefined}
      checked={on}
      onChange={({ currentTarget }) => flip(currentTarget.checked)}
    />
  </label>
)

const withId = (ids: readonly string[], id: string, on: boolean) => [
  ...ids.filter((one) => one !== id),
  ...(on ? [id] : []),
]

const byHousehold = (lists: readonly ListChoice[]) => {
  const names = [...new Set(lists.map(({ household_name }) => household_name))].toSorted(
    (one, other) => Number(one === null) - Number(other === null),
  )

  return names.map((name) => ({ name, lists: lists.filter(({ household_name }) => household_name === name) }))
}

interface Given {
  say: Say
  options: AppOptions
  reach: Reach
  change: (changed: Partial<Reach>) => void
}

const Lists = ({ say, options, reach, change }: Given) => (
  <fieldset>
    <legend>{say('on_these_lists')}</legend>
    <Choice
      look="tick"
      on={reach.every_list}
      flip={(every_list) => change({ every_list })}
      text={say('every_list_text')}
    >
      {say('every_list')}
    </Choice>
    {reach.every_list
      ? null
      : byHousehold(options.lists).map(({ name, lists }) => (
          <div class="group" key={name}>
            <h3>
              <Icon name={name === null ? 'lock' : 'home'} />
              {name ?? say('only_mine')}
            </h3>
            {lists.map((list) => (
              <Choice
                key={list.id}
                look="tick"
                on={reach.list_ids.includes(list.id)}
                flip={(on) => change({ list_ids: withId(reach.list_ids, list.id, on) })}
              >
                {list.name}
              </Choice>
            ))}
          </div>
        ))}
    {reach.every_list || reach.list_ids.length > 0 ? null : (
      <p class="warn">{say(options.lists.length === 0 ? 'no_lists_yet' : 'pick_a_list')}</p>
    )}
  </fieldset>
)

const Households = ({ say, options, reach, change }: Given) => (
  <fieldset>
    <legend>{say('with_these_households')}</legend>
    <Choice
      look="tick"
      on={reach.every_household}
      flip={(every_household) => change({ every_household })}
      text={say('every_household_text')}
    >
      {say('every_household')}
    </Choice>
    {reach.every_household || options.households.length === 0 ? null : (
      <div class="group">
        {options.households.map(({ id, name }) => (
          <Choice
            key={id}
            look="tick"
            on={reach.household_ids.includes(id)}
            flip={(on) => change({ household_ids: withId(reach.household_ids, id, on) })}
          >
            {name}
          </Choice>
        ))}
      </div>
    )}
    {reach.every_household || reach.household_ids.length > 0 ? null : (
      <p class="warn">{say(options.households.length === 0 ? 'no_households_yet' : 'pick_a_household')}</p>
    )}
  </fieldset>
)

export const ReachForm = ({ asks, title, ...given }: Given & { asks: readonly Right[]; title: string }) => {
  const { say, reach, change } = given

  return (
    <>
      <fieldset>
        <legend>{title}</legend>
        {asks.filter(isExplained).map((right) => {
          const [name, text] = rightTexts[right]

          return (
            <Choice
              key={right}
              look="switch"
              on={hasRight(reach.rights, right)}
              flip={(on) =>
                change({ rights: on ? withRight(reach.rights, right) : withoutRight(reach.rights, right) })
              }
              text={say(text)}
            >
              {say(name)}
            </Choice>
          )
        })}
      </fieldset>
      {usesLists(reach.rights) ? <Lists {...given} /> : null}
      {usesHouseholds(reach.rights) ? <Households {...given} /> : null}
    </>
  )
}

export const cleanReach = (reach: Reach): Reach => {
  const { rights, list_ids, household_ids } = reach
  const every_list = usesLists(rights) && reach.every_list
  const every_household = usesHouseholds(rights) && reach.every_household

  return {
    rights: everyRightIn(rights),
    every_list,
    list_ids: every_list || !usesLists(rights) ? [] : list_ids,
    every_household,
    household_ids: every_household || !usesHouseholds(rights) ? [] : household_ids,
  }
}

const listsIn = ({ every_list, list_ids }: Reach) => (every_list ? { every_list } : { list_ids })

const householdsIn = ({ every_household, household_ids }: Reach) =>
  every_household ? { every_household } : { household_ids }

export const inputOf = (reach: Reach) => {
  const clean = cleanReach(reach)

  return { rights: clean.rights, ...listsIn(clean), ...householdsIn(clean) }
}

const isSame = (some: readonly string[], others: readonly string[]) =>
  some.toSorted().join(' ') === others.toSorted().join(' ')

export const changesIn = (before: Reach, reach: Reach) => {
  const after = cleanReach(reach)
  const is_same_lists = before.every_list === after.every_list && isSame(before.list_ids, after.list_ids)
  const is_same_households =
    before.every_household === after.every_household && isSame(before.household_ids, after.household_ids)

  return {
    rights: after.rights,
    ...(is_same_lists ? {} : listsIn(after)),
    ...(is_same_households ? {} : householdsIn(after)),
  }
}
