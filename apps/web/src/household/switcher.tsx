import { useLocation } from 'preact-iso'
import { useEffect, useRef, useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { Dialog } from '../dialog.tsx'
import { Icon } from '../icons.tsx'
import { householdOf, peopleAndLists } from './counts.ts'
import { StartHousehold, UseInvitation } from './start.tsx'

const useClosing = (isOpen: boolean, close: () => void) => {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return undefined
    const stop = new AbortController()
    const { signal } = stop
    document.addEventListener(
      'pointerdown',
      ({ target }) => {
        if (target instanceof Node && box.current?.contains(target) !== true) close()
      },
      { signal },
    )
    document.addEventListener(
      'keydown',
      ({ key }) => {
        if (key !== 'Escape') return
        close()
        box.current?.querySelector('button')?.focus()
      },
      { signal },
    )

    return () => stop.abort()
  }, [isOpen])

  return box
}

export type AskedFor = 'start' | 'invitation'

export const SwitcherDialog = ({
  here,
  asked_for,
  onClose,
}: {
  here: Here
  asked_for: AskedFor
  onClose: () => void
}) => (
  <Dialog
    title={here.say(asked_for === 'start' ? 'start_household' : 'use_invitation')}
    say={here.say}
    onClose={onClose}
  >
    {asked_for === 'start' ? <StartHousehold here={here} onDone={onClose} /> : <UseInvitation here={here} />}
  </Dialog>
)

export const HouseholdSwitcher = ({ here, onAsk }: { here: Here; onAsk: (what: AskedFor) => void }) => {
  const { say, household, households, choose } = here
  const { path, route } = useLocation()
  const [isOpen, setOpen] = useState(false)
  const box = useClosing(isOpen, () => setOpen(false))
  const focusChosen = () => box.current?.querySelector('button')?.focus()
  const askFor = (what: AskedFor) => {
    setOpen(false)
    focusChosen()
    onAsk(what)
  }

  return (
    <div class="switcher" ref={box}>
      <button
        type="button"
        class="chosen"
        aria-expanded={isOpen}
        aria-label={
          household === undefined
            ? undefined
            : `${household.name} ${householdOf(household, say)}. ${say('choose_household')}`
        }
        onClick={() => setOpen(!isOpen)}
      >
        <Icon name="home" />
        <span>
          <strong>{household?.name ?? say('no_household')}</strong>
          <small>{household === undefined ? say('choose_household') : householdOf(household, say)}</small>
        </span>
        <Icon name="down" />
      </button>
      {isOpen ? (
        <div class="choices">
          {households.map((one) => (
            <button
              key={one.id}
              type="button"
              aria-current={one.id === household?.id ? 'true' : undefined}
              onClick={() => {
                choose(one.id)
                if (path.startsWith('/lists/')) route('/')
                if (path.startsWith('/pantry/')) route('/pantry')
                setOpen(false)
                focusChosen()
              }}
            >
              <Icon name="home" />
              <span>
                <strong>{one.name}</strong>
                <small>{peopleAndLists(one, say)}</small>
              </span>
              {one.id === household?.id ? <Icon name="tick" /> : null}
            </button>
          ))}
          {households.length === 0 ? null : <hr />}
          <button type="button" onClick={() => askFor('start')}>
            <Icon name="plus" />
            {say('start_household')}
          </button>
          <button type="button" onClick={() => askFor('invitation')}>
            <Icon name="link" />
            {say('use_invitation')}
          </button>
          <p class="hint">{say('household_own')}</p>
        </div>
      ) : null}
    </div>
  )
}
