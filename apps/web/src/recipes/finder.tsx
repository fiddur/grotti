import type { RecipeSource, RecipeSummary, Say } from '@grotti/shared'

import { useState } from 'preact/hooks'

import { call, problemIn } from '../api.ts'
import { Button, Problem, TextField } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { shortAddress } from './address.ts'
import { useLatest } from './use-latest.ts'

const MOST = 100

const Found = ({
  recipes,
  chosen_id,
  linkTo,
  say,
}: {
  recipes: readonly RecipeSummary[]
  chosen_id: string | undefined
  linkTo: (recipe: RecipeSummary) => string
  say: Say
}) => (
  <ul class="found">
    {recipes.map((recipe) => (
      <li key={`${recipe.source_id} ${recipe.id}`}>
        <a href={linkTo(recipe)} aria-current={recipe.id === chosen_id ? 'true' : undefined}>
          <span class="grow">
            <strong>{recipe.title}</strong>
            {recipe.categories.length === 0 ? null : <small>{recipe.categories.join(', ')}</small>}
          </span>
          {recipe.is_private ? (
            <small class="private">
              <Icon name="lock" />
              {say('recipe_private')}
            </small>
          ) : null}
        </a>
      </li>
    ))}
  </ul>
)

export const Finder = ({
  sources,
  chosen_id,
  linkTo,
  onRefused,
  say,
}: {
  sources: readonly RecipeSource[]
  chosen_id: string | undefined
  linkTo: (recipe: RecipeSummary) => string
  onRefused: () => void
  say: Say
}) => {
  const [q, setQ] = useState('')
  const search = async () => {
    try {
      const found = await call('search_recipes', { q, limit: MOST })
      if (found.unanswered.length > 0) onRefused()

      return found
    } catch (failure) {
      onRefused()
      throw failure
    }
  }
  const { answer, is_waiting, load } = useLatest(search, [q], 300)
  const silent =
    answer.state === 'ready'
      ? sources.filter(({ id, state }) => state === 'connected' && answer.value.unanswered.includes(id))
      : []

  return (
    <search class="finder" aria-busy={is_waiting}>
      <TextField
        label={say('recipe_find')}
        type="search"
        value={q}
        onValue={setQ}
        placeholder={say('recipe_find_text')}
        autocomplete="off"
      />
      {silent.map(({ id, address }) => (
        <p key={id} class="warn">
          {say('byggvir_silent', { address: shortAddress(address) })}
        </p>
      ))}
      {answer.state === 'waiting' ? <p class="soft">{say('waiting')}</p> : null}
      {answer.state === 'failed' ? (
        <>
          <Problem>
            {problemIn(answer.failure, say, {
              other_server_failed: 'byggvir_unread',
              conflict: 'byggvir_sign_in_again_text',
            })}
          </Problem>
          <div class="buttons">
            <Button onClick={load} busy={is_waiting}>
              {say('try_again')}
            </Button>
          </div>
        </>
      ) : null}
      {answer.state === 'ready' && answer.value.recipes.length === 0 && silent.length === 0 ? (
        <p class="soft" role="status">
          {say(q.trim() === '' ? 'recipe_none' : 'recipe_none_found')}
        </p>
      ) : null}
      {answer.state === 'ready' && answer.value.recipes.length > 0 ? (
        <Found recipes={answer.value.recipes} chosen_id={chosen_id} linkTo={linkTo} say={say} />
      ) : null}
      {answer.state === 'ready' && answer.value.recipes.length >= MOST ? (
        <p class="hint">{say('recipe_first', { count: MOST })}</p>
      ) : null}
    </search>
  )
}
