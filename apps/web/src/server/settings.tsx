import type { InputOf, ServerSettings, WhoCanJoin } from '@grotti/shared'

import type { Here } from '../here.ts'

import { ask, call } from '../api.ts'
import { Choice, Problem } from '../form.tsx'
import { Card, Loaded, Page } from '../page.tsx'
import { NotFound } from '../pages/not-found.tsx'
import { useAnswer, useDoing } from '../use.ts'
import { AndroidApp } from './android-app.tsx'
import { AssistantsAndApps } from './assistants-and-apps.tsx'
import { ByggvirServers } from './byggvir.tsx'
import { Email } from './email.tsx'
import { IcaOnServer } from './ica.tsx'
import { ServerTabs } from './tabs.tsx'
import { ThisServer } from './this-server.tsx'
import { WaysToSignIn } from './ways.tsx'

export type Secrets = Partial<
  Record<'google_client_secret' | 'oidc_client_secret' | 'email_password', string>
>

export interface Setting {
  here: Here
  settings: ServerSettings
  update: (change: InputOf<'update_server_settings'>, secrets?: Secrets) => Promise<ServerSettings>
  updateSeen: (
    seen: ServerSettings,
    change: InputOf<'update_server_settings'>,
    secrets: Secrets,
  ) => Promise<boolean>
}

const WhoJoins = ({ here: { say }, settings, update }: Setting) => {
  const doing = useDoing(say)
  const options: { value: WhoCanJoin; label: string }[] = [
    { value: 'invited', label: say('join_invited') },
    { value: 'anyone', label: say('join_anyone') },
    { value: 'nobody', label: say('join_nobody') },
  ]

  return (
    <Card title={say('who_can_join')}>
      <Choice
        label={say('new_accounts')}
        hint={say(settings.who_can_join === 'nobody' ? 'join_nobody_text' : 'who_can_join_text')}
        value={settings.who_can_join}
        options={options}
        busy={doing.busy}
        onValue={(who_can_join) => void doing.run(() => update({ who_can_join }))}
      />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </Card>
  )
}

const Settings = ({ here }: { here: Here }) => {
  const { say, state, refresh } = here
  const asked = useAnswer(() => call('get_server_settings', {}))
  const { answer: version } = useAnswer(() => call('get_version', {}))
  const update: Setting['update'] = async (settings, secrets = {}) => {
    const saved = await ask<ServerSettings>('PUT', '/api/server/settings-and-secrets', { settings, secrets })
    asked.put(saved)
    await refresh()

    return saved
  }
  const updateSeen: Setting['updateSeen'] = async (seen, change, secrets) => {
    const now = await call('get_server_settings', {})
    asked.put(now)
    const before = new Map<string, unknown>(Object.entries(seen))
    const isAsSeen = Object.entries(now).every(
      ([name, value]) => !Object.hasOwn(change, name) || value === before.get(name),
    )
    if (isAsSeen) await update(change, secrets)

    return isAsSeen
  }

  return (
    <Page title={say('settings')} text={state.name}>
      <ServerTabs here={here} on="settings" />
      <Loaded asked={asked} say={say}>
        {(settings) => {
          const all = { here, settings, update, updateSeen }

          return (
            <div class="columns">
              <div>
                <ThisServer {...all} />
                <WhoJoins {...all} />
                <WaysToSignIn {...all} />
                <ByggvirServers {...all} />
                <IcaOnServer {...all} />
              </div>
              <div>
                <Email {...all} />
                <AssistantsAndApps {...all} />
                {version.state === 'ready' && version.value.android_app !== null ? (
                  <AndroidApp {...all} version={version.value} />
                ) : null}
                {version.state === 'ready' ? (
                  <p class="soft">
                    {say('free_software')} <a href={version.value.source_url}>{say('get_source')}</a>
                  </p>
                ) : null}
              </div>
            </div>
          )
        }}
      </Loaded>
    </Page>
  )
}

export const SettingsPage = ({ here }: { here: Here }) =>
  here.me.role === 'superadmin' ? <Settings here={here} /> : <NotFound say={here.say} />
