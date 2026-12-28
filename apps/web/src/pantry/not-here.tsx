import type { Here } from '../here.ts'

import { Page } from '../page.tsx'

export const PantryNotHere = ({ here: { say, contact, copy }, title }: { here: Here; title: string }) => {
  const isComing = contact === 'asking' || (contact === 'good' && copy.read_by === null)

  return (
    <Page title={title}>
      <p class="soft">{say(isComing ? 'waiting' : 'load_failed')}</p>
    </Page>
  )
}
