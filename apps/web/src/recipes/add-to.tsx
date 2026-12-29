import type { ListSummary, Recipe } from '@grotti/shared'
import type { RefObject } from 'preact'

import { useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call, codeOf } from '../api.ts'
import { newId } from '../copy/new-id.ts'
import { Button, Choice, Problem, TextField } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { useDoing } from '../use.ts'
import { adding, telling } from './problems.ts'

export const NEW_LIST = 'new'

interface Picked {
  ingredient: Recipe['ingredients'][number]
  is_short: boolean
  is_picked: boolean
}

interface Added {
  list: Pick<ListSummary, 'id' | 'name'>
  count: number
}

const listThere = async (list_id: string) => {
  try {
    return await call('get_list', { list_id })
  } catch (failure) {
    if (codeOf(failure) !== 'not_found') throw failure
    throw Object.assign(new Error('The list is gone'), { refusal: { error: 'deleted' as const } })
  }
}

const useSameId = () => {
  const last = useRef<{ key: string; id: string }>()

  return {
    idFor: (key: string): string => {
      if (last.current?.key !== key) last.current = { key, id: newId() }

      return last.current.id
    },
    forget: () => {
      last.current = undefined
    },
  }
}

const useSamePlace = (buttons: RefObject<HTMLElement>, when: unknown): void => {
  const topOf = () => buttons.current?.lastElementChild?.getBoundingClientRect().top
  const before = topOf()

  useLayoutEffect(() => {
    const now = topOf()
    if (before === undefined || now === undefined) return
    scrollBy(0, now - before)
    const missing = Math.round((topOf() ?? before) - before)
    const page = buttons.current?.closest<HTMLElement>('.content')
    if (missing <= 0 || !page) return
    page.style.minHeight = `${page.offsetHeight + missing}px`
    scrollBy(0, missing)

    return () => {
      page.style.minHeight = ''
    }
  }, [when])
}

export const AddTo = ({
  here: { say, household, households, live },
  found: { recipe },
  lists,
  list_id,
  onList,
  servings,
  rows,
  is_waiting,
  pickAll,
  pickShort,
  onMade,
  onRefused,
}: {
  here: Here
  found: Recipe
  lists: ListSummary[]
  list_id: string
  onList: (list_id: string) => void
  servings: number
  rows: readonly Picked[]
  is_waiting: boolean
  pickAll: (is_picked: boolean) => void
  pickShort: () => void
  onMade: (list: ListSummary) => void
  onRefused: () => void
}) => {
  const [new_name, setNewName] = useState(recipe.title)
  const tried_name = useRef<string>()
  const [added, setAdded] = useState<Added>()
  const { idFor, forget } = useSameId()
  const doing = useDoing(say)
  const picked = rows.filter(({ is_picked }) => is_picked)
  const buttons = useRef<HTMLDivElement>(null)
  useSamePlace(buttons, added)
  const is_every = picked.length === rows.length

  const labelOf = ({ name, household_id }: ListSummary): string => {
    const other =
      household_id === household?.id ? undefined : households.find(({ id }) => id === household_id)

    return other === undefined ? name : `${name}, ${other.name}`
  }

  const listMade = async (wanted: Pick<ListSummary, 'name' | 'household_id'>) =>
    (await call('list_lists', {})).lists.find(
      ({ id, name, household_id }) =>
        name === wanted.name &&
        household_id === wanted.household_id &&
        !lists.some((known) => known.id === id),
    )

  const wantedList = async (): Promise<Added['list']> => {
    const known = lists.find(({ id }) => id === list_id)
    if (known !== undefined) return known
    const wanted = { name: new_name.trim(), household_id: household?.id ?? null }
    const made = tried_name.current === wanted.name ? await listMade(wanted) : undefined
    tried_name.current = wanted.name
    const list = made ?? (await call('create_list', wanted)).list
    tried_name.current = undefined
    onMade(list)

    return list
  }

  const add = async () => {
    setAdded(undefined)
    const list = await wantedList()
    const { seen } = await listThere(list.id)
    const input = {
      list_id: list.id,
      source_id: recipe.source_id,
      recipe_id: recipe.id,
      servings,
      ingredient_ids: picked.map(({ ingredient }) => ingredient.id),
    }
    const id = idFor(JSON.stringify(input))
    const change = { id, made_at: new Date().toISOString(), seen }
    await telling(() => call('add_recipe_to_list', { ...input, change }), onRefused)
    await live.catchUp()
    forget()
    pickAll(false)
    setAdded({ list, count: picked.length })
  }

  return (
    <form
      class="add-to"
      onSubmit={(event) => {
        event.preventDefault()
        if (doing.busy || is_waiting || picked.length === 0) return
        void doing.run(add, adding)
      }}
    >
      {added === undefined ? null : (
        <p class="told added" role="status" data-still="added from the recipe">
          <span>
            <Icon name="tick" />{' '}
            {say('recipe_added', {
              count: added.count,
              list: added.list.name,
            })}
          </span>
          <a href={`/lists/${added.list.id}`}>{say('recipe_open_list')}</a>
        </p>
      )}
      <Choice
        label={say('recipe_put_on')}
        value={list_id}
        options={[
          ...lists.map((list) => ({ value: list.id, label: labelOf(list) })),
          { value: NEW_LIST, label: say('recipe_new_list') },
        ]}
        busy={doing.busy}
        onValue={(next) => {
          setAdded(undefined)
          onList(next)
        }}
      />
      {list_id === NEW_LIST ? (
        <TextField
          label={say('recipe_list_name')}
          value={new_name}
          onValue={setNewName}
          required
          autocomplete="off"
        />
      ) : null}
      <div class="buttons" ref={buttons} data-still="add from the recipe">
        {!is_every ? (
          <Button onClick={() => pickAll(true)}>{say('recipe_tick_all')}</Button>
        ) : rows.every(({ is_short }) => is_short) ? (
          <Button onClick={() => pickAll(false)}>{say('recipe_tick_none')}</Button>
        ) : (
          <Button onClick={pickShort}>{say('recipe_tick_short')}</Button>
        )}
        <Button look="main" type="submit" busy={doing.busy || is_waiting} off={picked.length === 0}>
          {picked.length === 0 ? say('recipe_add_none') : say('recipe_add', { count: picked.length })}
        </Button>
      </div>
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </form>
  )
}
