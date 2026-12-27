import type { Lang, Say } from '@grotti/shared'

import { api } from '../api.ts'
import { Icon } from '../icons.tsx'
import { Page } from '../page.tsx'
import { useAnswer } from '../use-answer.ts'

export const ChangelogPage = ({ lang, say }: { lang: Lang; say: Say }) => {
  const answer = useAnswer(api.getChangelog)
  const longDate = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' })

  return (
    <Page title={say('whats_new')}>
      {answer.state === 'failed' ? <p role="alert">{say('changelog_failed')}</p> : null}
      {answer.state === 'ready'
        ? answer.value.releases.map((release) => (
            <section class="card" key={release.version}>
              <h2>
                {say('new_in')} {release.version}
              </h2>
              <time dateTime={release.date}>{longDate.format(new Date(release.date))}</time>
              <ul class="news">
                {release.notes.map((note) => (
                  <li key={note.en}>
                    <Icon name="tick" />
                    <span>{note[lang]}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        : null}
    </Page>
  )
}
