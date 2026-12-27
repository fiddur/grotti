import type { Say } from '@grotti/shared'

import type { Place } from '../places.ts'

import { Page } from '../page.tsx'

export const NotBuilt = ({ name, say }: { name: Place['name']; say: Say }) => (
  <Page title={say(name)}>
    <p class="lead">{say('not_built')}</p>
  </Page>
)
