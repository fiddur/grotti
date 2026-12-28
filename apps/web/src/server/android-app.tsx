import type { OutputOf } from '@grotti/shared'

import type { Setting } from './settings.tsx'

import { Problem, Switch } from '../form.tsx'
import { Card } from '../page.tsx'
import { useDoing } from '../use.ts'

export const AndroidApp = ({
  here: { say },
  settings: { phones, offers_android_app },
  update,
  version: { version, oldest_app },
}: Setting & { version: OutputOf<'get_version'> }) => {
  const doing = useDoing(say)
  const same = phones.filter(({ app_version }) => app_version === version).length

  return (
    <Card title={say('android_app')} text={say('android_text', { oldest: oldest_app })}>
      <Switch
        label={say('offers_app')}
        hint={say('offers_app_text')}
        on={offers_android_app}
        busy={doing.busy}
        onChange={(on) => void doing.run(() => update({ offers_android_app: on }))}
      />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {phones.length === 0 ? null : <p>{say('phones_same', { same, all: phones.length, version })}</p>}
      {phones
        .filter(({ can_sync }) => !can_sync)
        .map(({ name, app_version }) => (
          <p key={`${name} ${app_version}`} class="warn">
            {say('phone_too_old', { name, version: app_version ?? '?' })}
          </p>
        ))}
    </Card>
  )
}
