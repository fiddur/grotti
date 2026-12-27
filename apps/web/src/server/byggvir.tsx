import { useState } from 'preact/hooks'

import type { Setting } from './settings.tsx'

import { call } from '../api.ts'
import { Button, Choice, Form, Problem, Switch, TextField } from '../form.tsx'
import { Card } from '../page.tsx'
import { shortAddress, webAddress } from '../recipes/address.ts'
import { useDoing } from '../use.ts'

const listedNow = async () => (await call('get_server_settings', {})).byggvir_addresses

const AddServer = ({ here: { say }, update }: Setting) => {
  const [address, setAddress] = useState('')
  const doing = useDoing(say)
  const add = async () => {
    await update({ byggvir_addresses: [...(await listedNow()), webAddress(address)] })
    setAddress('')
  }

  return (
    <Form doing={doing} onSubmit={() => void doing.run(add)}>
      <TextField
        label={say('byggvir_add_server')}
        value={address}
        onValue={setAddress}
        required
        inputMode="url"
        placeholder="https://"
        autocomplete="off"
        maxLength={300}
      />
      <div class="buttons">
        <Button type="submit" busy={doing.busy}>
          {say('add')}
        </Button>
      </div>
    </Form>
  )
}

export const ByggvirServers = (all: Setting) => {
  const {
    here: { say },
    settings: { byggvir_on, byggvir_any_address, byggvir_addresses },
    update,
  } = all
  const doing = useDoing(say)
  const save = (change: Parameters<typeof update>[0]) => void doing.run(() => update(change))
  const remove = (address: string) =>
    void doing.run(async () =>
      update({ byggvir_addresses: (await listedNow()).filter((one) => one !== address) }),
    )

  return (
    <Card title="Byggvir">
      <Switch
        label={say('byggvir_on')}
        hint={say('byggvir_on_text')}
        on={byggvir_on}
        busy={doing.busy}
        onChange={(on) => save({ byggvir_on: on })}
      />
      {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
      {byggvir_on ? (
        <>
          <Choice
            label={say('byggvir_servers')}
            hint={say('byggvir_servers_text')}
            value={byggvir_any_address ? 'any' : 'listed'}
            options={[
              { value: 'any', label: say('byggvir_any') },
              { value: 'listed', label: say('byggvir_listed') },
            ]}
            busy={doing.busy}
            onValue={(which) => save({ byggvir_any_address: which === 'any' })}
          />
          {byggvir_addresses.length === 0 ? null : (
            <ul class="rows">
              {byggvir_addresses.map((address) => (
                <li key={address}>
                  <span class="grow">{shortAddress(address)}</span>
                  <Button
                    label={say('byggvir_remove_server', { address: shortAddress(address) })}
                    busy={doing.busy}
                    onClick={() => remove(address)}
                  >
                    {say('remove')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <AddServer {...all} />
        </>
      ) : null}
    </Card>
  )
}
