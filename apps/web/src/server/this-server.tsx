import type { OutputOf } from '@grotti/shared'

import { useState } from 'preact/hooks'

import type { Setting } from './settings.tsx'

import { call } from '../api.ts'
import { Copy } from '../copy.tsx'
import { clockOf } from '../dates.ts'
import { Confirm } from '../dialog.tsx'
import { Button, Form, TextField } from '../form.tsx'
import { Card } from '../page.tsx'
import { useDoing } from '../use.ts'

const hostIn = (address: string | null): string | undefined =>
  address !== null && URL.canParse(address) ? new URL(address).hostname : undefined

export const ThisServer = ({ here: { say, lang, me }, settings, update }: Setting) => {
  const [name, setName] = useState(settings.name)
  const [address, setAddress] = useState(settings.address ?? '')
  const [isAsking, setAsking] = useState(false)
  const [link, setLink] = useState<OutputOf<'make_sign_in_link'>>()
  const doing = useDoing(say)
  const isChanged = name.trim() !== settings.name || address.trim() !== (settings.address ?? '')
  const movesPasskeys = hostIn(address.trim()) !== hostIn(settings.address)
  const save = async () => {
    const saved = await update({ name, address: address.trim() })
    setName(saved.name)
    setAddress(saved.address ?? '')
  }
  const move = async () => {
    await save()
    setLink(await call('make_sign_in_link', { account_id: me.id }))
  }

  return (
    <Card title={say('this_server')}>
      <Form
        doing={doing}
        onSubmit={() => {
          if (movesPasskeys) setAsking(true)
          else void doing.run(save, { bad_request: 'address_wrong' })
        }}
      >
        <TextField label={say('name')} value={name} onValue={setName} required autocomplete="off" />
        <TextField
          label={say('address')}
          hint={say('address_text')}
          type="url"
          value={address}
          onValue={setAddress}
          required
          autocomplete="off"
        />
        {isChanged ? (
          <div class="buttons">
            <Button type="submit" busy={doing.busy}>
              {say('save')}
            </Button>
          </div>
        ) : null}
      </Form>
      {link === undefined ? null : (
        <div class="told" role="status">
          <strong>{say('address_changed')}</strong>
          <p>{say('address_changed_text', { time: clockOf(link.expires_at, lang) })}</p>
          <Copy label={say('address_changed')} text={link.url} say={say} />
        </div>
      )}
      {isAsking ? (
        <Confirm
          title={say('change_address')}
          text={say('change_address_text', { address: address.trim() })}
          action={say('change')}
          say={say}
          problems={{ bad_request: 'address_wrong' }}
          onClose={() => setAsking(false)}
          act={move}
        />
      ) : null}
    </Card>
  )
}
