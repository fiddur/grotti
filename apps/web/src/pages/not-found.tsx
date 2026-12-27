import type { Say } from '@grotti/shared'

import { Page } from '../page.tsx'

export const NotFound = ({ say }: { say: Say }) => (
  <Page title={say('not_found')}>
    <p class="lead">{say('not_found_text')}</p>
    <p>
      <a href="/">{say('to_start')}</a>
    </p>
  </Page>
)
