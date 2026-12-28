import type { Setting } from './settings.tsx'

import { Problem, Switch } from '../form.tsx'
import { Card } from '../page.tsx'
import { useDoing } from '../use.ts'

export const IcaOnServer = ({ here: { say }, settings: { ica_on }, update }: Setting) => {
  const doing = useDoing(say)

  return (
    <Card title="ICA">
      <Switch
        label={say('ica_on')}
        hint={say('ica_on_text')}
        on={ica_on}
        busy={doing.busy}
        onChange={(on) => void doing.run(() => update({ ica_on: on }))}
      />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
    </Card>
  )
}
