import type { Item, Label } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { labelsOn } from '@grotti/shared'
import { createPortal } from 'preact/compat'
import { useState } from 'preact/hooks'

import type { ShownList } from '../copy/shown.ts'
import type { Here } from '../here.ts'
import type { IconName } from '../icons.tsx'

import { isTicked } from '../copy/shown.ts'
import { Dialog, focusInPlace } from '../dialog.tsx'
import { Icon } from '../icons.tsx'
import { pantryOf } from '../pantry/words.ts'
import { isNeeded } from './figures.ts'
import { LabelName } from './label-name.tsx'
import { bringingBack, howManyHave, labelling, puttingBack, rememberSelected, removing } from './selecting.ts'
import { createTurns } from './turns.ts'

const mayChangeLabels = ({ households }: Here, { list }: ShownList): boolean =>
  households.some(({ id, role }) => id === list.household_id && role === 'runs')

export const ChangeLabels = ({ here, shown }: { here: Here; shown: ShownList }) =>
  mayChangeLabels(here, shown) ? <a href="/household">{here.say('change_labels')}</a> : null

const OneLabel = ({
  here: { say },
  selected,
  label,
  onChosen,
}: {
  here: Here
  selected: readonly Item[]
  label: Label
  onChosen: () => void
}) => {
  const [turns] = useState(() => createTurns(() => performance.now()))
  const count = howManyHave(selected, label)
  const isOnAll = count === selected.length
  turns.shows(isOnAll)
  const about = isOnAll
    ? say('label_comes_off')
    : count === 0
      ? undefined
      : say('label_on_some', { count, total: selected.length })

  return (
    <li data-still={`label ${label.id}`}>
      <button
        type="button"
        class="row has-box"
        role="checkbox"
        aria-checked={isOnAll ? true : count === 0 ? false : 'mixed'}
        onPointerDown={turns.press}
        onPointerUp={turns.release}
        onClick={() => {
          if (turns.mayTurn()) onChosen()
        }}
      >
        <span class="box">{count === 0 ? null : <Icon name={isOnAll ? 'tick' : 'minus'} />}</span>
        <span class="grow">
          <strong>
            <LabelName label={label} />
          </strong>
          {about === undefined ? null : <small>{about}</small>}
        </span>
      </button>
    </li>
  )
}

const LabelDialog = ({
  here,
  shown,
  selected,
  onLabelled,
  onClose,
}: {
  here: Here
  shown: ShownList
  selected: readonly Item[]
  onLabelled: () => void
  onClose: () => void
}) => {
  const { say, live, lang } = here
  const { list, labels } = shown

  return (
    <Dialog title={say('label_things', { count: selected.length })} say={say} onClose={onClose}>
      {labels.length === 0 ? (
        <p class="soft">{say('no_labels_yet')}</p>
      ) : (
        <ul class="rows">
          {labelsOn(list, labels, lang).map((label) => (
            <OneLabel
              key={label.id}
              here={here}
              selected={selected}
              label={label}
              onChosen={() => {
                void live.make(...labelling(selected, label))
                onLabelled()
              }}
            />
          ))}
        </ul>
      )}
      <ChangeLabels here={here} shown={shown} />
    </Dialog>
  )
}

const Act = ({
  icon,
  label,
  href,
  onClick,
  children,
}: {
  icon: IconName
  label?: string
  href?: string
  onClick?: () => void
  children: ComponentChildren
}) => {
  const inside = (
    <>
      <Icon name={icon} />
      <span>{children}</span>
    </>
  )

  return href === undefined ? (
    <button type="button" class="act" aria-label={label} onClick={onClick}>
      {inside}
    </button>
  ) : (
    <a class="act" href={href} aria-label={label} onClick={onClick}>
      {inside}
    </a>
  )
}

const onTopOfPage = (children: ComponentChildren) => {
  const room = document.querySelector('#on-top-of-page')

  return room === null ? null : createPortal(<>{children}</>, room)
}

const Selected = ({
  here,
  shown,
  selected,
  onRemoved,
  onDone,
}: {
  here: Here
  shown: ShownList
  selected: readonly Item[]
  onRemoved: (items: readonly Item[]) => void
  onDone: () => void
}) => {
  const { say, live } = here
  const { list, labels } = shown
  const [isLabelling, setLabelling] = useState(false)
  const count = selected.length
  const hasLabels = labels.length > 0 || mayChangeLabels(here, shown)
  const hasPantry = pantryOf(here, list.household_id) !== undefined
  const hasTicked = selected.some(isTicked)
  const leave = () => {
    const focusAfter = focusInPlace()
    onDone()
    focusAfter()
  }

  return onTopOfPage(
    <>
      <section
        class="selected-things"
        role="toolbar"
        aria-label={say('selected_actions')}
        data-still={`selected ${[hasLabels, hasPantry, hasTicked].join()}`}
      >
        <button type="button" class="round" aria-label={say('select_none')} onClick={leave}>
          <Icon name="cross" />
        </button>
        <p role="status">
          <strong aria-hidden="true">{count}</strong>
          <span>{say('selected_count', { count })}</span>
        </p>
        {hasLabels ? (
          <Act icon="label" onClick={() => setLabelling(true)}>
            {say('label_it')}
          </Act>
        ) : null}
        {hasPantry ? (
          <Act
            icon="pantry"
            label={say('put_away')}
            href={`/lists/${list.id}/put-away?items=${selected.map(({ id }) => id).join()}`}
            onClick={() => rememberSelected(selected)}
          >
            {say('pantry')}
          </Act>
        ) : null}
        {hasTicked ? (
          <Act
            icon="undo"
            onClick={() => {
              void live.make(...puttingBack(selected))
              leave()
            }}
          >
            {say('put_back')}
          </Act>
        ) : null}
        <Act
          icon="trash"
          onClick={() => {
            void live.make(...removing(selected))
            onRemoved(selected)
            leave()
          }}
        >
          {say('remove')}
        </Act>
      </section>
      {isLabelling ? (
        <LabelDialog
          here={here}
          shown={shown}
          selected={selected}
          onLabelled={onDone}
          onClose={() => setLabelling(false)}
        />
      ) : null}
    </>,
  )
}

const TellOfRemoved = ({
  here: { say, live },
  removed,
  onClose,
}: {
  here: Here
  removed: readonly Item[]
  onClose: () => void
}) => {
  const [one] = removed
  if (one === undefined) return null
  const can_come_back = removed.filter((item) => !isNeeded(item))

  return onTopOfPage(
    <section class="sent-now" role="status" data-still="removed now">
      <Icon name="trash" />
      <p class="grow">
        {removed.length === 1
          ? say('thing_removed', { name: one.name })
          : say('things_removed', { count: removed.length })}
        {can_come_back.length === removed.length ? null : <small>{say('removed_for_good')}</small>}
      </p>
      {can_come_back.length === 0 ? null : (
        <button
          type="button"
          class="as-link show-added"
          onClick={() => {
            void live.make(...bringingBack(can_come_back))
            onClose()
          }}
        >
          {say('undo_remove')}
        </button>
      )}
      <button type="button" class="round" aria-label={say('close')} onClick={onClose}>
        <Icon name="cross" />
      </button>
    </section>,
  )
}

export const WhatIsSelected = ({
  here,
  shown,
  selected,
  selectNone,
  removed,
  setRemoved,
  forgetRemoved,
}: {
  here: Here
  shown: ShownList
  selected: readonly Item[]
  selectNone: () => void
  removed: readonly Item[]
  setRemoved: (items: readonly Item[]) => void
  forgetRemoved: () => void
}) => (
  <>
    <TellOfRemoved here={here} removed={removed} onClose={forgetRemoved} />
    {selected.length === 0 ? null : (
      <Selected here={here} shown={shown} selected={selected} onRemoved={setRemoved} onDone={selectNone} />
    )}
  </>
)
