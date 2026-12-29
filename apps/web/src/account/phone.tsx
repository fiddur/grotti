import type { OutputOf } from '@grotti/shared'

import { useEffect, useState } from 'preact/hooks'

import type { Here } from '../here.ts'

import { call } from '../api.ts'
import { Button, Problem } from '../form.tsx'
import { Icon } from '../icons.tsx'
import { isAndroid, OpenApp } from '../open-app.tsx'
import { Qr } from '../qr.tsx'
import { useDoing } from '../use.ts'

export const PhoneCard = ({ here: { say, state } }: { here: Here }) => {
  const [link, setLink] = useState<OutputOf<'make_phone_link'>>()
  const [isOld, setOld] = useState(false)
  const doing = useDoing(say)
  const make = async () => {
    setLink(await call('make_phone_link', {}))
    setOld(false)
  }

  useEffect(() => {
    if (link === undefined) return undefined
    const timer = setTimeout(() => setOld(true), Date.parse(link.expires_at) - Date.now())

    return () => clearTimeout(timer)
  }, [link])

  const server = state.address ?? location.origin
  const isShown = link !== undefined && !isOld

  return (
    <section class="card" data-still="phone card">
      <div class="scan">
        {isShown ? <Qr text={link.url} label={say('phone')} /> : null}
        <div class="stack">
          <h2>{say('phone')}</h2>
          <p class="soft">{say(isAndroid ? 'phone_text_here' : 'phone_text')}</p>
          {link !== undefined && isOld ? <p role="status">{say('code_old')}</p> : null}
          {isShown ? null : (
            <div class="buttons">
              {isAndroid ? <OpenApp say={say} server={server} /> : null}
              <Button icon="phone" busy={doing.busy} onClick={() => void doing.run(make)}>
                {say(link === undefined ? 'show_code' : 'new_code')}
              </Button>
            </div>
          )}
          {doing.problem === undefined ? null : <Problem>{doing.problem}</Problem>}
        </div>
      </div>
      <div class="row apart">
        <Icon name="phone" />
        <span class="grow">
          <strong>{say('no_app_yet')}</strong>
          <small>{say('open_on_phone', { address: `${server}/app` })}</small>
        </span>
        <a class="button plain" href="/app">
          {say('get_app')}
        </a>
      </div>
    </section>
  )
}
