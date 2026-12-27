import type { ListSummary, Recipe } from '@grotti/shared'

import { useRef, useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Button, Choice, Problem, TextField } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { useDoing } from '../use.ts'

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

const useSameId = () => {
  const last = useRef<{ key: string; id: string }>()

  return {
    idFor: (key: string): string => {
      if (last.current?.key !== key) last.current = { key, id: crypto.randomUUID() }

      return last.current.id
    },
    forget: () => {
      last.current = undefined
    },
  }
}

export const AddTo = ({
  here: { say, household, households },
  found: { recipe },
  lists,
  list_id,
  onList,
  servings,
  rows,
  is_waiting,
  pickAll,
  pickShort,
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
}) => {
  const [new_name, setNewName] = useState(recipe.title)
  const [made, setMade] = useState<ListSummary>()
  const [added, setAdded] = useState<Added>()
  const { idFor, forget } = useSameId()
  const doing = useDoing(say)
  const picked = rows.filter(({ is_picked }) => is_picked)
  const is_every = picked.length === rows.length

  const labelOf = ({ name, household_id }: ListSummary): string => {
    const other =
      household_id === household?.id ? undefined : households.find(({ id }) => id === household_id)

    return other === undefined ? name : `${name}, ${other.name}`
  }

  const wantedList = async (): Promise<Added['list']> => {
    const known = lists.find(({ id }) => id === list_id)
    if (known !== undefined) return known
    if (made !== undefined) return made
    const { list } = await call('create_list', { name: new_name, household_id: household?.id ?? null })
    setMade(list)

    return list
  }

  const add = async () => {
    setAdded(undefined)
    const list = await wantedList()
    const { seen } = await call('get_list', { list_id: list.id })
    const input = {
      list_id: list.id,
      source_id: recipe.source_id,
      recipe_id: recipe.id,
      servings,
      ingredient_ids: picked.map(({ ingredient }) => ingredient.id),
    }
    const id = idFor(JSON.stringify(input))
    await call('add_recipe_to_list', { ...input, change: { id, made_at: new Date().toISOString(), seen } })
    forget()
    pickAll(false)
    setAdded({ list, count: picked.length })
  }

  return (
    <>
      <form
        class="add-to"
        onSubmit={(event) => {
          event.preventDefault()
          if (doing.busy || is_waiting || picked.length === 0) return
          void doing.run(add, {
            not_found: 'recipe_list_gone',
            deleted: 'recipe_list_gone',
            conflict: 'recipe_changed',
            other_server_failed: 'byggvir_unread',
          })
        }}
      >
        <Choice
          label={say('recipe_put_on')}
          value={list_id}
          options={[
            ...lists.map((list) => ({ value: list.id, label: labelOf(list) })),
            { value: NEW_LIST, label: made?.name ?? say('recipe_new_list') },
          ]}
          busy={doing.busy}
          onValue={(next) => {
            setAdded(undefined)
            onList(next)
          }}
        />
        {list_id === NEW_LIST && made === undefined ? (
          <TextField
            label={say('recipe_list_name')}
            value={new_name}
            onValue={setNewName}
            required
            autocomplete="off"
          />
        ) : null}
        <div class="buttons">
          {!is_every ? (
            <Button onClick={() => pickAll(true)}>{say('recipe_tick_all')}</Button>
          ) : rows.every(({ is_short }) => is_short) ? (
            <Button onClick={() => pickAll(false)}>{say('recipe_tick_none')}</Button>
          ) : (
            <Button onClick={pickShort}>{say('recipe_tick_short')}</Button>
          )}
          <Button look="main" type="submit" busy={doing.busy || is_waiting} off={picked.length === 0}>
            {picked.length === 0
              ? say('recipe_add_none')
              : say(picked.length === 1 ? 'recipe_add_one' : 'recipe_add_many', { count: picked.length })}
          </Button>
        </div>
        {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      </form>
      {added === undefined ? null : (
        <p class="told added" role="status">
          <span>
            <Icon name="tick" />{' '}
            {say(added.count === 1 ? 'recipe_added_one' : 'recipe_added_many', {
              count: added.count,
              list: added.list.name,
            })}
          </span>
          <a href={`/lists/${added.list.id}`}>{say('recipe_open_list')}</a>
        </p>
      )}
    </>
  )
}
