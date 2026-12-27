import type { Say } from '@grotti/shared'

import { Page } from '../page.tsx'

export const Start = ({ say }: { say: Say }) => (
  <Page title={say('mill_running')}>
    <p class="lead">{say('mill_running_text')}</p>
    <section class="card">
      <h2>{say('setup_code')}</h2>
      <p>{say('setup_code_text')}</p>
      <code class="command">docker logs grotti</code>
    </section>
  </Page>
)
