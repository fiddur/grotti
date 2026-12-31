import type { Household } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Button, Choice, Form, TextField } from '../form.tsx'
import { InviteDialog } from '../invite.tsx'
import { Card, Loaded, Page } from '../page.tsx'
import { AlwaysAtHome } from '../pantry/always.tsx'
import { pantryOf } from '../pantry/words.ts'
import { useAnswer, useDoing } from '../use.ts'
import { Labels } from './labels.tsx'
import { People } from './people.tsx'
import { Places } from './places.tsx'
import { StoreOrder } from './store-order.tsx'
import { WithoutHousehold } from './without.tsx'

export interface InHousehold {
  here: Here
  household: Household
  put: (household: Household) => void
}

const About = ({ here: { say, refresh }, household, put }: InHousehold) => {
  const { id: household_id, role } = household
  const [name, setName] = useState(household.name)
  const isSame = name.trim() === household.name
  const doing = useDoing(say)
  const update = (change: { name?: string; measures?: Household['measures'] }) =>
    void doing.run(async () => {
      put(await call('update_household', { household_id, ...change }))
      if (change.name !== undefined) await refresh()
    })
  const options = [
    { value: 'kitchen', label: say('kitchen') },
    { value: 'metric', label: say('metric') },
  ] as const
  if (role === 'member') {
    return (
      <Card title={say('measures')}>
        <p>{say(household.measures)}</p>
      </Card>
    )
  }

  return (
    <Card title={say('about_household')}>
      <Form doing={doing} onSubmit={() => isSame || update({ name })}>
        <TextField label={say('household_name')} value={name} onValue={setName} required autocomplete="off" />
        {isSame ? null : (
          <div class="buttons">
            <Button type="submit" busy={doing.busy}>
              {say('save')}
            </Button>
          </div>
        )}
      </Form>
      <Choice
        label={say('measures')}
        hint={say('measures_text')}
        value={household.measures}
        options={options}
        onValue={(measures) => update({ measures })}
      />
    </Card>
  )
}

const Shown = ({ here, household, put }: InHousehold) => {
  const { say } = here
  const [isInviting, setInviting] = useState(false)
  const all = { here, household, put }
  const pantry = pantryOf(here, household.id)

  return (
    <Page
      title={household.name}
      text={say('household_text')}
      actions={
        household.role === 'runs' ? (
          <Button look="main" icon="plus" onClick={() => setInviting(true)}>
            {say('invite_to_household')}
          </Button>
        ) : undefined
      }
    >
      <div class="columns">
        <div>
          <People {...all} />
          <About key={household.name} {...all} />
        </div>
        <div>
          <Places {...all} />
          <StoreOrder {...all} />
          <Labels {...all} />
          {pantry === undefined ? null : (
            <AlwaysAtHome here={here} pantry={pantry} canChange={household.role === 'runs'} />
          )}
        </div>
      </div>
      {isInviting ? (
        <InviteDialog
          here={here}
          target={{ to: 'household', household_id: household.id, name: household.name }}
          onClose={() => setInviting(false)}
        />
      ) : null}
    </Page>
  )
}

const HouseholdById = ({ here, household_id }: { here: Here; household_id: string }) => {
  const asked = useAnswer(() => call('get_household', { household_id }), [household_id])

  return (
    <Loaded asked={asked} say={here.say}>
      {(household) => <Shown here={here} household={household} put={asked.put} />}
    </Loaded>
  )
}

export const HouseholdPage = ({ here }: { here: Here }) =>
  here.household === undefined ? (
    <WithoutHousehold here={here} title={here.say('household')} />
  ) : (
    <HouseholdById key={here.household.id} here={here} household_id={here.household.id} />
  )
