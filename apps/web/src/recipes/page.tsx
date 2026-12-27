import type { OutputOf, RecipeSource, RecipeSummary, Say } from '@grotti/shared'

import { useLocation } from 'preact-iso'
import { useEffect, useRef } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { focusSomewhere } from '../dialog.tsx'
import { Button, Problem } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { Card, Loaded, Page } from '../page.tsx'
import { useAnswer } from '../use.ts'
import { shortAddress } from './address.ts'
import { useConnecting } from './connect.ts'
import { Finder } from './finder.tsx'
import { RecipeCard } from './recipe.tsx'

const ConnectAgain = ({ source: { address }, say }: { source: RecipeSource; say: Say }) => {
  const connecting = useConnecting(say)

  return (
    <section class="notice">
      <div class="grow">
        <strong>{shortAddress(address)}</strong>
        <span>{say('byggvir_sign_in_again_text')}</span>
        {connecting.problem === undefined ? null : <Problem>{connecting.problem}</Problem>}
      </div>
      <Button look="main" busy={connecting.busy} onClick={() => connecting.connect(address)}>
        {say('byggvir_again')}
      </Button>
    </section>
  )
}

interface Chosen {
  source_id?: string
  recipe_id?: string
}

const Browse = ({
  here,
  sources,
  chosen: { source_id, recipe_id },
  onRefused,
}: {
  here: Here
  sources: readonly RecipeSource[]
  chosen: Chosen
  onRefused: () => void
}) => {
  const { say } = here
  const { query } = useLocation()
  const wanted_list = query['list']
  const kept = wanted_list === undefined ? '' : `?list=${encodeURIComponent(wanted_list)}`
  const linkTo = (recipe: RecipeSummary) => `/recipes/${recipe.source_id}/${recipe.id}${kept}`
  const is_chosen = source_id !== undefined && recipe_id !== undefined
  const was_chosen = useRef(is_chosen)

  useEffect(() => {
    if (was_chosen.current && !is_chosen) focusSomewhere()
    was_chosen.current = is_chosen
  }, [is_chosen])

  return (
    <div class={is_chosen ? 'recipes chosen' : 'recipes'}>
      <Finder sources={sources} chosen_id={recipe_id} linkTo={linkTo} onRefused={onRefused} say={say} />
      {is_chosen ? (
        <div class="one">
          <a class="back" href={`/recipes${kept}`}>
            <Icon name="down" />
            {say('recipe_all')}
          </a>
          <RecipeCard
            key={`${source_id} ${recipe_id}`}
            here={here}
            source_id={source_id}
            recipe_id={recipe_id}
            wanted_list={wanted_list}
            onRefused={onRefused}
          />
        </div>
      ) : (
        <p class="one soft">{say('recipe_choose')}</p>
      )}
    </div>
  )
}

const Known = ({
  here,
  known: { sources, can_connect },
  chosen,
  load,
}: {
  here: Here
  known: OutputOf<'list_recipe_sources'>
  chosen: Chosen
  load: () => Promise<void>
}) => {
  const { say } = here
  if (!can_connect) return <Card title="Byggvir" text={say('byggvir_off')} />
  if (sources.length === 0) {
    return (
      <Card title="Byggvir" text={say('byggvir_nothing')}>
        <div class="buttons">
          <a class="button main" href="/account">
            <Icon name="link" />
            {say('byggvir_connect')}
          </a>
        </div>
      </Card>
    )
  }

  return (
    <>
      {sources
        .filter(({ state }) => state === 'sign_in_again')
        .map((source) => (
          <ConnectAgain key={source.id} source={source} say={say} />
        ))}
      {sources.every(({ state }) => state === 'sign_in_again') ? null : (
        <Browse here={here} sources={sources} chosen={chosen} onRefused={() => void load()} />
      )}
    </>
  )
}

export const RecipesPage = ({ here, params = {} }: { here: Here; params?: Chosen }) => {
  const { say } = here
  const asked = useAnswer(() => call('list_recipe_sources', {}))
  const connected =
    asked.answer.state === 'ready' && asked.answer.value.can_connect ? asked.answer.value.sources : []

  return (
    <Page
      title={say('recipes')}
      text={
        connected.length === 0
          ? undefined
          : say('recipes_from', {
              addresses: connected.map(({ address }) => shortAddress(address)).join(', '),
            })
      }
    >
      <Loaded asked={asked} say={say}>
        {(known) => <Known here={here} known={known} chosen={params} load={asked.load} />}
      </Loaded>
    </Page>
  )
}
