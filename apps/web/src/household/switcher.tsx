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

export const HouseholdSwitcher = ({ here }: { here: Here }) => {
  const { say, household, households, choose } = here
  const [isOpen, setOpen] = useState(false)
  const [asking, setAsking] = useState<'start' | 'invitation'>()
  const box = useClosing(isOpen, () => setOpen(false))
  const askFor = (what: 'start' | 'invitation') => {
    setOpen(false)
    setAsking(what)
  }

  return (
    <div class="switcher" ref={box}>
      <button
        type="button"
        class="chosen"
        aria-expanded={isOpen}
        aria-label={household === undefined ? undefined : `${household.name}. ${say('choose_household')}`}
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
                setOpen(false)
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
      {asking === undefined ? null : (
        <Dialog
          title={say(asking === 'start' ? 'start_household' : 'use_invitation')}
          say={say}
          onClose={() => setAsking(undefined)}
        >
          {asking === 'start' ? (
            <StartHousehold here={here} onDone={() => setAsking(undefined)} />
          ) : (
            <UseInvitation here={here} />
          )}
        </Dialog>
      )}
    </div>
  )
}
