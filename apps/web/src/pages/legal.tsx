import type { SignInState, TextKey } from '@grotti/shared'
import type { ComponentChildren } from 'preact'

import { localeOf } from '@grotti/shared'
import { useEffect } from 'preact/hooks'

import type { Outer, Words } from '../here.ts'

import { signInState } from '../api.ts'
import logo from '../assets/logo-on-dark.svg'
import { LanguagePicker } from '../language-picker.tsx'
import { Loaded, useTitle } from '../page.tsx'
import { useAnswer } from '../use.ts'

const LAST_CHANGED = '2026-12-29'

interface Section {
  title: TextKey
  texts?: readonly TextKey[]
  points?: readonly TextKey[]
}

const privacy: readonly Section[] = [
  {
    title: 'privacy_saved',
    points: [
      'privacy_saved_account',
      'privacy_saved_ways',
      'privacy_saved_written',
      'privacy_saved_bought',
      'privacy_saved_invites',
      'privacy_saved_apps',
      'privacy_saved_byggvir',
      'privacy_saved_ica',
      'privacy_saved_log',
    ],
  },
  {
    title: 'privacy_google',
    texts: [
      'privacy_google_gets',
      'privacy_google_use',
      'privacy_google_not',
      'privacy_google_shared',
      'privacy_google_stop',
      'privacy_google_others',
    ],
  },
  {
    title: 'privacy_seen',
    points: [
      'privacy_seen_people',
      'privacy_seen_invites',
      'privacy_seen_admins',
      'privacy_seen_runner',
      'privacy_seen_apps',
      'privacy_seen_services',
      'privacy_seen_ica',
      'privacy_seen_sold',
    ],
  },
  {
    title: 'privacy_device',
    texts: ['privacy_device_cookies', 'privacy_device_copy', 'privacy_device_others'],
  },
  {
    title: 'privacy_kept',
    texts: [
      'privacy_kept_written',
      'privacy_kept_shopping',
      'privacy_kept_pantry',
      'privacy_kept_bought',
      'privacy_kept_invites',
      'privacy_kept_ica',
      'privacy_kept_pictures',
      'privacy_kept_account',
      'privacy_kept_log',
    ],
  },
  {
    title: 'privacy_safe',
    texts: ['privacy_safe_connection', 'privacy_safe_secrets', 'privacy_safe_asked'],
  },
  { title: 'privacy_rights', texts: ['privacy_rights_text'] },
  { title: 'legal_changes', texts: ['privacy_changes_text'] },
]

const terms: readonly Section[] = [
  { title: 'terms_account', texts: ['terms_account_text'] },
  {
    title: 'terms_use',
    texts: ['terms_use_text'],
    points: ['terms_use_law', 'terms_use_break', 'terms_use_others'],
  },
  { title: 'terms_written', texts: ['terms_written_text'] },
  { title: 'terms_promises', texts: ['terms_promises_text', 'terms_promises_law'] },
  { title: 'terms_others', texts: ['terms_others_text'] },
  { title: 'terms_end', texts: ['terms_end_text'] },
  { title: 'legal_changes', texts: ['terms_changes_text'] },
]

export const LegalLinks = ({ say }: Pick<Words, 'say'>) => (
  <>
    <a href="/privacy">{say('privacy')}</a>
    <a href="/terms">{say('terms')}</a>
  </>
)

const Sections = ({ sections, say }: { sections: readonly Section[] } & Pick<Words, 'say'>) => (
  <>
    {sections.map(({ title, texts = [], points = [] }) => (
      <section key={title}>
        <h2>{say(title)}</h2>
        {texts.map((text) => (
          <p key={text}>{say(text)}</p>
        ))}
        {points.length === 0 ? null : (
          <ul>
            {points.map((point) => (
              <li key={point}>{say(point)}</li>
            ))}
          </ul>
        )}
      </section>
    ))}
  </>
)

const Questions = ({ say, email }: { email: string } & Pick<Words, 'say'>) => {
  const [before, after] = say('legal_questions').split('{email}')

  return (
    <p>
      {before}
      <a href={`mailto:${email.split('@').map(encodeURIComponent).join('@')}`}>{email}</a>
      {after}
    </p>
  )
}

const WhoRunsIt = ({
  say,
  state: { name, run_by = '', contact_email = '' },
  children,
}: { state: SignInState; children: ComponentChildren } & Pick<Words, 'say'>) => (
  <section>
    <h2>{say('legal_who')}</h2>
    <p>{say('legal_who_text')}</p>
    <p>{run_by === '' ? say('legal_who_unnamed') : say('legal_who_named', { server: name, who: run_by })}</p>
    {contact_email === '' ? <p>{say('legal_no_email')}</p> : <Questions say={say} email={contact_email} />}
    {children}
  </section>
)

const Legal = ({
  outer,
  title,
  lead,
  who,
  sections,
  children,
}: {
  outer: Outer
  title: TextKey
  lead: TextKey
  who: TextKey
  sections: readonly Section[]
  children?: ComponentChildren
}) => {
  const { lang, say } = outer
  const asked = useAnswer(signInState)
  useTitle(say(title))
  useEffect(() => globalThis.scrollTo(0, 0), [])
  const date = new Intl.DateTimeFormat(localeOf(lang), { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(LAST_CHANGED),
  )

  return (
    <div class="alone legal">
      <header>
        <img src={logo} alt="Grotti" width="128" height="34" />
        <h1>{say(title)}</h1>
        {asked.answer.state === 'ready' ? (
          <p>
            {say(lead, {
              server: asked.answer.value.name,
              host: new URL(asked.answer.value.address ?? location.origin).host,
            })}
          </p>
        ) : null}
      </header>
      <main>
        <Loaded asked={asked} say={say}>
          {(state) => (
            <WhoRunsIt say={say} state={state}>
              <p>{say(who)}</p>
            </WhoRunsIt>
          )}
        </Loaded>
        <Sections sections={sections} say={say} />
        {children}
        <p class="soft">{say('legal_changed', { date })}</p>
        <div class="links">
          <a href="/">{say('to_start')}</a>
          <LegalLinks say={say} />
          <LanguagePicker outer={outer} />
        </div>
      </main>
    </div>
  )
}

export const PrivacyPage = ({ outer }: { outer: Outer }) => (
  <Legal outer={outer} title="privacy" lead="privacy_lead" who="legal_makers" sections={privacy} />
)

export const TermsPage = ({ outer }: { outer: Outer }) => (
  <Legal outer={outer} title="terms" lead="terms_lead" who="terms_who_text" sections={terms}>
    <p>
      {outer.say('terms_privacy')} <a href="/privacy">{outer.say('privacy')}</a>.
    </p>
  </Legal>
)
