import { localeOf } from '@grotti/shared'

import type { Words } from '../here.ts'

import { call } from '../api.ts'
import { Icon } from '../icons.tsx'
import { Loaded, Page } from '../page.tsx'
import { useAnswer } from '../use.ts'

export const ChangelogPage = ({ lang, say }: Words) => {
  const asked = useAnswer(() => call('get_changelog', {}))
  const longDate = new Intl.DateTimeFormat(localeOf(lang), { dateStyle: 'long', timeZone: 'UTC' })

  return (
    <Page title={say('whats_new')}>
      <Loaded asked={asked} say={say}>
        {({ releases }) =>
          releases.map((release) => (
            <section class="card" key={release.version}>
              <h2>
                {say('new_in')} {release.version}
              </h2>
              <time dateTime={release.date}>{longDate.format(new Date(release.date))}</time>
              <ul class="news">
                {release.notes.map((note) => (
                  <li key={note.en}>
                    <Icon name="tick" />
                    <span>{lang === 'sv' ? note.sv : note.en}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        }
      </Loaded>
    </Page>
  )
}
