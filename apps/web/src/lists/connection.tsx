import { hasId } from '@grotti/shared'
import { useEffect, useState } from 'preact/hooks'

import type { LiveNow } from '../copy/live.ts'
import type { KeptAnyway } from '../copy/sync.ts'
import type { Waiting } from '../copy/waiting.ts'
import type { Here } from '../here.ts'

import { refusedIn, unsentChangesIn } from '../copy/copy.ts'
import { Button } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { isCutOff } from './words.ts'

const A_MOMENT = 10 * 1000

const CutOff = ({ here: { say, copy, contact, live } }: { here: Here }) => {
  const count = unsentChangesIn(copy).length
  const [isShort, setShort] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setShort(true), A_MOMENT)

    return () => clearTimeout(timer)
  }, [])

  return (
    <section class={`cut-off${isShort ? ' short' : ''}`} role="status" data-still="cut off">
      <Icon name="no_signal" />
      <p class="grow">
        <span>
          <strong>{say(contact === 'trouble' ? 'server_away' : 'no_connection')}</strong>{' '}
          <span class="why">{say(live.keeps() ? 'saved_here' : 'saved_page_only')}</span>
        </span>
      </p>
      {count === 0 ? null : <strong>{say('changes_waiting', { count })}</strong>}
    </section>
  )
}

const keptText = ({ say }: Here, kept: readonly KeptAnyway[]): string[] => {
  const [one] = kept
  if (one === undefined) return []

  return kept.length === 1
    ? [
        say(one.is_used_up ? 'kept_used_up_one' : 'kept_one', {
          name: one.name,
          who: one.who ?? say('someone'),
        }),
      ]
    : [say('kept_many', { count: kept.length })]
}

const goneText = ({ say }: Here, names: readonly string[]): string[] => {
  const all = [...new Set(names)]
  if (all.length === 0) return []

  return [say('lists_gone', { count: all.length, name: all.join(', ') })]
}

const SentNow = ({ here, sent }: { here: Here; sent: NonNullable<LiveNow['sent']> }) => {
  const { say, live } = here
  const { count, kept, lists_gone, was_away } = sent
  const [first] = kept
  const isCalm = kept.length === 0 && lists_gone.length === 0

  useEffect(() => {
    if (!isCalm) return undefined
    const timer = setTimeout(live.forgetSent, A_MOMENT)

    return () => clearTimeout(timer)
  }, [sent])

  return (
    <section class="sent-now" role="status" data-still="sent now">
      <Icon name="tick" />
      <p class="grow">
        <span>
          {was_away ? <strong>{say('back_online')} </strong> : null}
          {[
            ...(was_away ? [say('changes_sent', { count })] : []),
            ...keptText(here, kept),
            ...goneText(here, lists_gone),
          ].join(' ')}{' '}
          {first === undefined ? null : <a href={first.path}>{say('look_at_it')}</a>}
        </span>
      </p>
      <button type="button" class="round" aria-label={say('close')} onClick={live.forgetSent}>
        <Icon name="cross" />
      </button>
    </section>
  )
}

const idsIn = (waiting: Waiting): (string | undefined)[] => {
  if (waiting.operation === 'put_away') return waiting.input.items.map(({ item_id }) => item_id)
  const { input } = waiting

  return [...('item_id' in input ? [input.item_id] : []), ...('thing_id' in input ? [input.thing_id] : [])]
}

const namesIn = ({ lists, pantries }: Here, waiting: Waiting): string[] => {
  if (waiting.operation === 'add_items') return waiting.input.items.map(({ name }) => name)
  if (waiting.operation === 'add_things') return waiting.input.things.map(({ name }) => name)
  const ids = idsIn(waiting)
  const all = [...lists.flatMap(({ items }) => items), ...pantries.flatMap(({ things }) => things)]

  return all.filter((one) => ids.some((id) => id !== undefined && hasId(one, id))).map(({ name }) => name)
}

const Refused = ({ here, refused }: { here: Here; refused: Waiting[] }) => {
  const { say, live } = here
  const what = [...new Set(refused.flatMap((one) => namesIn(here, one)))].join(', ')

  return (
    <section class="notice" role="alert" data-still="refused">
      <Icon name="cross" />
      <div class="grow">
        <strong>{say('refused', { count: refused.length })}</strong>
        <p>{what === '' ? say('refused_text_plain') : say('refused_text', { what })}</p>
      </div>
      <Button onClick={() => void live.forgetRefused(refused.map(({ id }) => id))}>
        {say('understood')}
      </Button>
    </section>
  )
}

export const Connection = ({ here }: { here: Here }) => {
  const refused = refusedIn(here.copy)

  return (
    <>
      {isCutOff(here) ? <CutOff here={here} /> : null}
      {here.sent !== undefined && !isCutOff(here) ? <SentNow here={here} sent={here.sent} /> : null}
      {refused.length === 0 ? null : <Refused here={here} refused={refused} />}
    </>
  )
}
