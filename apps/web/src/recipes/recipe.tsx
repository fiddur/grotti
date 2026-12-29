import type { Compared, HouseholdSummary, ListSummary, OutputOf, Recipe, Say, Showing } from '@grotti/shared'

import {
  isShort,
  MOST_SERVINGS,
  neededFor,
  servingsIn,
  showNumber,
  showQuantity,
  statusOf,
} from '@grotti/shared'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call, problemIn } from '../api.ts'
import { focusNow } from '../focus-now.ts'
import { Button, Problem } from '../form.tsx'
import { Card, Loaded } from '../page.tsx'
import { useAnswer } from '../use.ts'
import { AddTo, NEW_LIST } from './add-to.tsx'
import { HaveIt } from './have-it.tsx'
import { comparing, reading, telling } from './problems.ts'
import { useSamePlace } from './same-place.ts'
import { useLatest } from './use-latest.ts'

type Ingredient = Recipe['ingredients'][number]

const Stepper = ({
  recipe,
  servings,
  onServings,
  here: { say, lang },
}: {
  recipe: Recipe
  servings: number
  onServings: (servings: number) => void
  here: Here
}) => {
  const least = recipe.servings === null ? 1 / 2 : 1
  const number = showNumber(servings, null, lang)
  const shown =
    recipe.servings === null
      ? say(servings === 1 ? 'recipe_once' : 'recipe_times', { count: servings, number })
      : recipe.servings_text === null
        ? say('recipe_servings', { count: servings, number })
        : `${number} ${recipe.servings_text}`

  return (
    <div class="stepper" role="group" aria-label={say('recipe_how_much')}>
      <button
        type="button"
        class="round"
        aria-label={say('recipe_fewer')}
        aria-disabled={servings <= least || undefined}
        onClick={() => {
          if (servings > least) onServings(Math.max(least, Math.ceil(servings) - 1))
        }}
      >
        −
      </button>
      <span aria-live="polite">{shown}</span>
      <button
        type="button"
        class="round"
        aria-label={say('recipe_more')}
        aria-disabled={servings >= MOST_SERVINGS || undefined}
        onClick={() => {
          if (servings < MOST_SERVINGS) onServings(Math.floor(servings) + 1)
        }}
      >
        +
      </button>
    </div>
  )
}

const Row = ({
  ingredient,
  times,
  compared,
  above,
  is_picked,
  onPick,
  onHaveIt,
  say,
  showing,
}: {
  ingredient: Ingredient
  times: number
  compared: Compared | undefined
  above: readonly Compared[]
  is_picked: boolean
  onPick: (is_picked: boolean) => void
  onHaveIt: () => void
  say: Say
  showing: Showing
}) => {
  const needed = neededFor(ingredient, times)

  return (
    <li data-still={`ingredient ${ingredient.id}`}>
      <label>
        <input
          type="checkbox"
          id={`pick-${ingredient.id}`}
          checked={is_picked}
          onChange={(event) => onPick(event.currentTarget.checked)}
        />
        <span class="amount">{needed === null ? '' : showQuantity(needed, showing)}</span>
        <span class="grow">
          <strong>{ingredient.name}</strong>
          {ingredient.note === null ? null : <small>{ingredient.note}</small>}
        </span>
        {compared === undefined ? null : (
          <span class={isShort(compared) ? 'status warn' : 'status'}>
            {statusOf(compared, above, say, showing)}
          </span>
        )}
      </label>
      {compared?.state === 'missing' && compared.thing_id === null ? (
        <Button label={say('recipe_have_it_label', { name: ingredient.name })} onClick={onHaveIt}>
          {say('recipe_have_it')}
        </Button>
      ) : null}
    </li>
  )
}

const householdOf = (
  list_id: string,
  lists: readonly ListSummary[],
  { households, household }: Here,
): HouseholdSummary | undefined => {
  if (list_id === NEW_LIST) return household
  const list = lists.find(({ id }) => id === list_id)

  return households.find(({ id }) => id === list?.household_id)
}

const firstList = (lists: readonly ListSummary[], { household }: Here, wanted: string | undefined): string =>
  (
    lists.find(({ id }) => id === wanted) ??
    lists.find(({ household_id }) => household_id !== null && household_id === household?.id) ??
    lists[0]
  )?.id ?? NEW_LIST

const compareWith = async (
  household: HouseholdSummary | undefined,
  { recipe }: Recipe,
  servings: number,
): Promise<{ compared: OutputOf<'compare_ingredients'>; measures: Showing['measures'] } | undefined> => {
  if (household === undefined) return undefined
  const [compared, { measures }] = await Promise.all([
    call('compare_ingredients', {
      household_id: household.id,
      source_id: recipe.source_id,
      recipe_id: recipe.id,
      servings,
    }),
    call('get_household', { household_id: household.id }),
  ])

  return { compared, measures }
}

const useCompared = (
  household: HouseholdSummary | undefined,
  found: Recipe,
  servings: number,
  onRefused: () => void,
) => {
  const { answer, is_waiting, load } = useLatest(
    () => telling(() => compareWith(household, found, servings), onRefused),
    [household?.id, servings],
    250,
  )
  const value = answer.state === 'ready' ? answer.value : undefined
  const compared = value?.compared.household_id === household?.id ? value : undefined
  const failure = household !== undefined && answer.state === 'failed' ? answer : undefined

  return {
    compared,
    failure,
    is_unknown: household !== undefined && compared === undefined && failure === undefined,
    is_waiting,
    load,
  }
}

const NotCompared = ({
  failure,
  busy,
  onAgain,
  say,
}: {
  failure: unknown
  busy: boolean
  onAgain: () => void
  say: Say
}) => (
  <div class="stack">
    <Problem>
      {say('recipe_not_compared')} {problemIn(failure, say, comparing)}
    </Problem>
    <div class="buttons">
      <Button onClick={onAgain} busy={busy}>
        {say('try_again')}
      </Button>
    </div>
  </div>
)

const useSameFocus = (order: string): void => {
  const focused = document.activeElement?.id ?? ''

  useLayoutEffect(() => {
    if (!focused.startsWith('pick-') || document.activeElement?.id === focused) return
    document.querySelector<HTMLElement>(`#${CSS.escape(focused)}`)?.focus({ preventScroll: true })
  }, [order])
}

const Ingredients = ({
  here,
  found,
  lists,
  wanted_list,
  onLists,
  onRefused,
}: {
  here: Here
  found: Recipe
  lists: ListSummary[]
  wanted_list: string | undefined
  onLists: (lists: ListSummary[]) => void
  onRefused: () => void
}) => {
  const { say, lang } = here
  const { recipe, ingredients } = found
  const [servings, setServings] = useState(servingsIn(found))
  const [list_id, setListId] = useState(() => firstList(lists, here, wanted_list))
  const [picks, setPicks] = useState<Record<string, boolean>>({})
  const [asked_for, setAskedFor] = useState<Ingredient>()
  const household = householdOf(list_id, lists, here)
  const { compared, failure, is_unknown, is_waiting, load } = useCompared(
    household,
    found,
    servings,
    onRefused,
  )
  const showing: Showing = { lang, measures: compared?.measures ?? 'kitchen' }

  const rows = ingredients.map((ingredient) => {
    const own = compared?.compared.ingredients.find(({ id }) => id === ingredient.id)
    const is_short = own === undefined ? !is_unknown : isShort(own)

    return { ingredient, compared: own, is_short, is_picked: picks[ingredient.id] ?? is_short }
  })
  const pickAll = (is_picked: boolean) =>
    setPicks(Object.fromEntries(ingredients.map(({ id }) => [id, is_picked])))
  const change = (next: { servings?: number; list_id?: string }) => {
    if (next.servings !== undefined) setServings(next.servings)
    if (next.list_id !== undefined) setListId(next.list_id)
    if (next.list_id === undefined || householdOf(next.list_id, lists, here)?.id !== household?.id) {
      setPicks({})
    }
  }

  const with_above = rows.map((row, at) => ({
    ...row,
    above: rows.slice(0, at).flatMap((one) => one.compared ?? []),
  }))
  const last = useRef(compared)
  if (!is_unknown) last.current = compared
  const short_ids = last.current?.compared.ingredients.filter(isShort).map(({ id }) => id)
  const inGroup = (is_short: boolean) =>
    with_above.filter(({ ingredient: { id } }) => short_ids?.includes(id) === is_short)
  const groups =
    short_ids === undefined
      ? [{ title: undefined, inside: with_above }]
      : [
          { title: say('recipe_short_ones'), inside: inGroup(true) },
          { title: say('recipe_there_ones'), inside: inGroup(false) },
        ].filter(({ inside }) => inside.length > 0)
  const order = groups
    .map(({ title = '', inside }) => [title, ...inside.map(({ ingredient }) => ingredient.id)].join(' '))
    .join(' ')
  useSameFocus(order)
  const form = useRef<HTMLFormElement>(null)
  useSamePlace(form, () => false)

  return (
    <section class="card recipe">
      <header>
        <div>
          <h2 tabIndex={-1} ref={focusNow}>
            {recipe.title}
          </h2>
          <a href={recipe.url} target="_blank" rel="noreferrer">
            {say('recipe_open')}
          </a>
        </div>
        <Stepper
          recipe={found}
          servings={servings}
          onServings={(next) => change({ servings: next })}
          here={here}
        />
      </header>
      {failure === undefined ? null : (
        <NotCompared failure={failure.failure} busy={is_waiting} onAgain={load} say={say} />
      )}
      {ingredients.length === 0 ? (
        <p class="soft">{say('recipe_empty')}</p>
      ) : (
        <>
          {groups.map(({ title, inside }) => (
            <section key={title ?? 'all'} class="ingredients" aria-busy={is_waiting}>
              {title === undefined ? null : <h3>{title}</h3>}
              <ul>
                {inside.map(({ ingredient, compared: own, above, is_picked }) => (
                  <Row
                    key={ingredient.id}
                    ingredient={ingredient}
                    times={servings / servingsIn(found)}
                    compared={own}
                    above={above}
                    is_picked={is_picked}
                    onPick={(is_on) => setPicks((before) => ({ ...before, [ingredient.id]: is_on }))}
                    onHaveIt={() => setAskedFor(ingredient)}
                    say={say}
                    showing={showing}
                  />
                ))}
              </ul>
            </section>
          ))}
          <AddTo
            here={here}
            found={found}
            lists={lists}
            list_id={list_id}
            onList={(next) => change({ list_id: next })}
            servings={servings}
            rows={rows}
            form={form}
            is_waiting={is_waiting || is_unknown}
            pickAll={pickAll}
            pickShort={() => setPicks({})}
            onMade={(list) => {
              onLists([...lists, list])
              setListId(list.id)
            }}
            onRefused={onRefused}
          />
          <p class="hint">{say(household === undefined ? 'recipe_text_all' : 'recipe_text')}</p>
        </>
      )}
      {asked_for === undefined || household === undefined ? null : (
        <HaveIt
          household_id={household.id}
          name={asked_for.name}
          say={say}
          onClose={() => setAskedFor(undefined)}
          onMade={() => {
            setAskedFor(undefined)
            load()
            setTimeout(() => document.querySelector<HTMLElement>(`#pick-${asked_for.id}`)?.focus())
          }}
        />
      )}
    </section>
  )
}

export const RecipeCard = ({
  here,
  source_id,
  recipe_id,
  wanted_list,
  onRefused,
}: {
  here: Here
  source_id: string
  recipe_id: string
  wanted_list: string | undefined
  onRefused: () => void
}) => {
  const { say } = here
  const read = () => Promise.all([call('get_recipe', { source_id, recipe_id }), call('list_lists', {})])
  const asked = useAnswer(() => telling(read, onRefused), [source_id, recipe_id])
  if (asked.answer.state === 'failed') {
    return (
      <Card>
        <Problem>{problemIn(asked.answer.failure, say, reading)}</Problem>
        <div class="buttons">
          <Button onClick={() => void asked.load()}>{say('try_again')}</Button>
        </div>
      </Card>
    )
  }

  return (
    <Loaded asked={asked} say={say}>
      {([found, { lists }]) => (
        <Ingredients
          here={here}
          found={found}
          lists={lists}
          wanted_list={wanted_list}
          onLists={(next) => asked.put([found, { lists: next }])}
          onRefused={onRefused}
        />
      )}
    </Loaded>
  )
}
