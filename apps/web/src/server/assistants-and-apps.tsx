import type { Setting } from './settings.tsx'

import { Problem, Switch } from '../form.tsx'
import { Card } from '../page.tsx'
import { useDoing } from '../use.ts'

export const AssistantsAndApps = ({
  here: { say },
  settings: { mcp_on, apps_on, keys_on },
  update,
}: Setting) => {
  const doing = useDoing(say)
  const save = (change: Parameters<typeof update>[0]) => void doing.run(() => update(change))

  return (
    <Card title={say('assistants_and_apps')}>
      <Switch
        label={say('mcp_on')}
        hint={say('mcp_on_text')}
        on={mcp_on}
        busy={doing.busy}
        onChange={(on) => save({ mcp_on: on })}
      />
      <Switch
        label={say('apps_on')}
        hint={say('apps_on_text')}
        on={apps_on}
        busy={doing.busy}
        onChange={(on) => save({ apps_on: on })}
      />
      <Switch
        label={say('keys_on')}
        hint={say('keys_on_text')}
        on={keys_on}
        busy={doing.busy}
        onChange={(on) => save({ keys_on: on })}
      />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </Card>
  )
}
