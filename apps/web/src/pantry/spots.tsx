import { useId, useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { Dialog } from '../dialog.tsx'
import { Button, TextField } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { isSameSpot } from './spotted.ts'

const SHORT = 3

export const Spot = ({ children, big = false }: { children: string; big?: boolean }) => (
  <span class={big ? `spot big ${children.length > SHORT ? 'long' : ''}` : 'spot'}>{children}</span>
)

const LONGEST_SPOT = 100

interface InSpots {
  here: Here
  place: string
  spots: readonly string[]
  spot: string
  onChosen: (spot: string) => void
}

const SpotDialog = ({
  here: { say },
  place,
  spots,
  spot,
  text,
  onChosen,
  onClose,
}: InSpots & { text?: string; onClose: () => void }) => {
  const [other, setOther] = useState('')
  const choose = (wanted: string) => {
    if (wanted !== spot) onChosen(wanted)
    onClose()
  }
  const chooseOther = () => {
    const written = other.trim()
    if (written !== '') choose(spots.find((one) => isSameSpot(one, written)) ?? written)
  }

  return (
    <Dialog title={say('where_in', { place })} say={say} onClose={onClose}>
      {text === undefined ? null : <p class="soft">{text}</p>}
      {spots.length === 0 ? null : (
        <div class="spot-choices" role="group" aria-label={say('where_in', { place })}>
          {spots.map((one) => (
            <button
              key={one}
              type="button"
              class={one.length > SHORT ? 'spot-choice long' : 'spot-choice'}
              aria-pressed={isSameSpot(one, spot)}
              onClick={() => choose(one)}
            >
              {one}
            </button>
          ))}
        </div>
      )}
      <div
        class="beside other-spot"
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return
          event.preventDefault()
          chooseOther()
        }}
      >
        <TextField
          label={say('somewhere_else_in', { place })}
          value={other}
          onValue={setOther}
          placeholder={say('write_where')}
          autocomplete="off"
          maxLength={LONGEST_SPOT}
        />
        <Button onClick={chooseOther}>{say('put_there')}</Button>
      </div>
      {spot === '' ? null : (
        <div class="buttons">
          <Button look="quiet" onClick={() => choose('')}>
            {say('just_place', { place })}
          </Button>
        </div>
      )}
    </Dialog>
  )
}

export const SpotButton = ({
  name,
  text,
  look = 'select',
  ...all
}: InSpots & { name: string; text?: string; look?: 'select' | 'badge' }) => {
  const { here, place, spot } = all
  const { say } = here
  const [isChoosing, setChoosing] = useState(false)
  const label = [say('where_in_it_is', { place, name }), spot].filter((one) => one !== '').join(': ')

  return (
    <>
      <button
        type="button"
        class={`spot-button as-${look} ${spot === '' ? 'unknown' : 'known'}`}
        aria-haspopup="dialog"
        aria-label={label}
        onClick={() => setChoosing(true)}
      >
        {look === 'badge' && spot !== '' ? (
          <Spot big>{spot}</Spot>
        ) : (
          <span class="one-line">{spot === '' ? say('where_exactly') : spot}</span>
        )}
        <Icon name="down" />
      </button>
      {isChoosing ? (
        <SpotDialog {...all} {...(text === undefined ? {} : { text })} onClose={() => setChoosing(false)} />
      ) : null}
    </>
  )
}

export const SpotField = (all: InSpots & { name: string }) => {
  const id = useId()
  const { here, place } = all

  return (
    <div class="field" role="group" aria-labelledby={id}>
      <span class="as-label" id={id}>
        {here.say('where_in', { place })}
      </span>
      <SpotButton {...all} />
    </div>
  )
}
