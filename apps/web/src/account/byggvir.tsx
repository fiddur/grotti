import type { ByggvirAnswer, Lang, OutputOf, RecipeSource, Say, TextKey } from '@grotti/shared'

import { byggvirAnswers } from '@grotti/shared'
import { useLocation } from 'preact-iso'
import { useEffect, useState } from 'preact/hooks'

import { call } from '../api.ts'
import { dayOf } from '../dates.ts'
import { Confirm } from '../dialog.tsx'
import { Button, Choice, Form, Problem, TextField } from '../form.tsx'
import { Card } from '../page.tsx'
import { shortAddress } from '../recipes/address.ts'
import { useConnecting } from '../recipes/connect.ts'
import { useAnswer } from '../use.ts'

const answers: Record<ByggvirAnswer, TextKey> = {
  connected: 'byggvir_answer_connected',
  said_no: 'byggvir_answer_said_no',
  too_late: 'byggvir_answer_too_late',
  other_person: 'byggvir_answer_other_person',
  failed: 'byggvir_answer_failed',
}

const useAnswered = () => {
  const { path, query, route } = useLocation()
  const [answered, setAnswered] = useState(() => byggvirAnswers.find((one) => one === query['byggvir']))
  const is_asked = query['byggvir'] !== undefined

  useEffect(() => {
    if (is_asked) route(path, true)
  }, [is_asked])

  return { answered, forget: () => setAnswered(undefined) }
}

const Answered = ({ answer, say }: { answer: ByggvirAnswer; say: Say }) => {
  if (answer !== 'connected') return <Problem>{say(answers[answer])}</Problem>

  return (
    <p class="told" role="status">
      {say(answers[answer])} <a href="/recipes">{say('recipe_find')}</a>
    </p>
  )
}

const Source = ({
  source: { id, address, state, connected_at },
  can_connect,
  lang,
  say,
  onGone,
}: {
  source: RecipeSource
  can_connect: boolean
  lang: Lang
  say: Say
  onGone: () => Promise<void>
}) => {
  const [is_sure, setSure] = useState(false)
  const connecting = useConnecting(say)
  const is_connected = state === 'connected'

  return (
    <li class="source" data-still={`source ${id}`}>
      <div class="row">
        <strong class="grow">{shortAddress(address)}</strong>
        <span class={is_connected ? 'chip' : 'chip warning'}>
          {say(is_connected ? 'byggvir_connected' : 'byggvir_sign_in_again')}
        </span>
      </div>
      <p class="soft">
        {is_connected
          ? say('byggvir_approved', { date: dayOf(connected_at, lang) })
          : say('byggvir_sign_in_again_text')}
      </p>
      {connecting.problem === undefined ? null : <Problem>{connecting.problem}</Problem>}
      <div class="buttons">
        {is_connected || !can_connect ? null : (
          <Button look="main" busy={connecting.busy} onClick={() => connecting.connect(address)}>
            {say('byggvir_again')}
          </Button>
        )}
        <Button label={`${say('byggvir_disconnect')} ${shortAddress(address)}`} onClick={() => setSure(true)}>
          {say('byggvir_disconnect')}
        </Button>
      </div>
      {is_sure ? (
        <Confirm
          title={shortAddress(address)}
          text={say('byggvir_disconnect_text')}
          action={say('byggvir_disconnect')}
          say={say}
          onClose={() => setSure(false)}
          act={async () => {
            await call('disconnect_recipe_source', { source_id: id })
            await onGone()
          }}
        />
      ) : null}
    </li>
  )
}

const Connect = ({
  known: { sources, any_address, addresses },
  say,
}: {
  known: OutputOf<'list_recipe_sources'>
  say: Say
}) => {
  const left = addresses.filter((address) => !sources.some((source) => source.address === address))
  const [written, setWritten] = useState('')
  const [chosen, setChosen] = useState(left[0])
  const connecting = useConnecting(say)
  const label = say(sources.length === 0 ? 'byggvir_address' : 'byggvir_connect_another')
  if (!any_address && left.length === 0) {
    return addresses.length === 0 ? <p class="soft">{say('byggvir_none_listed')}</p> : null
  }

  return (
    <Form
      doing={connecting}
      onSubmit={() => connecting.connect(any_address ? written : (chosen ?? left[0] ?? ''))}
    >
      {any_address ? (
        <TextField
          label={label}
          hint={say('byggvir_address_text')}
          value={written}
          onValue={setWritten}
          required
          inputMode="url"
          placeholder="https://"
          autocomplete="off"
          maxLength={300}
          options={left}
        />
      ) : (
        <Choice
          label={say('byggvir_which')}
          hint={say('byggvir_address_text')}
          value={chosen ?? left[0] ?? ''}
          options={left.map((address) => ({ value: address, label: shortAddress(address) }))}
          onValue={setChosen}
        />
      )}
      <div class="buttons">
        <Button
          look={sources.length === 0 ? 'main' : 'plain'}
          icon="link"
          type="submit"
          busy={connecting.busy}
        >
          {say('byggvir_continue')}
        </Button>
      </div>
    </Form>
  )
}

export const ByggvirCard = ({ lang, say }: { lang: Lang; say: Say }) => {
  const { answer, load } = useAnswer(() => call('list_recipe_sources', {}))
  const { answered, forget } = useAnswered()
  if (answer.state === 'waiting') return null
  if (answer.state === 'failed') {
    return (
      <Card title="Byggvir" still="byggvir card">
        <Problem>{say('load_failed')}</Problem>
      </Card>
    )
  }
  const { sources, can_connect } = answer.value
  if (!can_connect && sources.length === 0) return null

  return (
    <Card still="byggvir card" title="Byggvir" text={say('byggvir_text')}>
      {answered === undefined ? null : <Answered answer={answered} say={say} />}
      {sources.length === 0 ? null : (
        <ul class="rows">
          {sources.map((source) => (
            <Source
              key={source.id}
              source={source}
              can_connect={can_connect}
              lang={lang}
              say={say}
              onGone={async () => {
                forget()
                await load()
              }}
            />
          ))}
        </ul>
      )}
      {can_connect ? <Connect known={answer.value} say={say} /> : <p class="warn">{say('byggvir_off')}</p>}
    </Card>
  )
}
