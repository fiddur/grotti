import { useEffect } from 'preact/hooks'

import type { Here } from '../here.ts'

import { focusSomewhere } from '../dialog.tsx'
import { Card, Page } from '../page.tsx'
import { StartHousehold, UseInvitation } from './start.tsx'

export const WaysIn = ({ here }: { here: Here }) => (
  <div class="columns">
    <div>
      <Card title={here.say('start_household')}>
        <StartHousehold here={here} />
      </Card>
    </div>
    <div>
      <Card title={here.say('use_invitation')}>
        <UseInvitation here={here} />
      </Card>
    </div>
  </div>
)

export const WithoutHousehold = ({ here, title }: { here: Here; title: string }) => {
  useEffect(focusSomewhere, [])

  return (
    <Page title={title} text={here.say('without_household_text')}>
      <WaysIn here={here} />
    </Page>
  )
}
