import type { ListSummary } from '@grotti/shared'

import type { Here } from '../here.ts'

import { Icon } from '../icons.tsx'

export const FedBy = ({ here: { say }, list }: { here: Here; list: ListSummary }) =>
  list.fed_by.map(({ name, address }) => (
    <aside key={`${name} ${address ?? ''}`} class="fed-by">
      <Icon name="link" />
      <p>
        <strong>{say('fed_by', { app: name })}</strong> <span class="wide-only">{say('fed_by_text')}</span>
      </p>
      {address === null ? null : (
        <a href={address} target="_blank" rel="noreferrer">
          {say('open_app', { app: name })}
        </a>
      )}
    </aside>
  ))
