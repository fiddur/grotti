import type { Here } from '../here.ts'

export const ServerTabs = ({ here: { say, me }, on }: { here: Here; on: 'users' | 'settings' }) =>
  me.role === 'superadmin' ? (
    <div class="tabs">
      <a href="/server" aria-current={on === 'users' ? 'page' : undefined}>
        {say('users')}
      </a>
      <a href="/server/settings" aria-current={on === 'settings' ? 'page' : undefined}>
        {say('settings')}
      </a>
    </div>
  ) : null
