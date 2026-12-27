import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/gabarito/wght.css'
import type { Lang, Say } from '@grotti/shared'

import { pickLang, sayIn } from '@grotti/shared'
import { render } from 'preact'
import { LocationProvider, Route, Router, useLocation } from 'preact-iso'

import { api } from './api.ts'
import './app.css'
import { Navigation } from './navigation.tsx'
import { AppLinkPage, AppPage } from './pages/app.tsx'
import { ChangelogPage } from './pages/changelog.tsx'
import { NotBuilt } from './pages/not-built.tsx'
import { NotFound } from './pages/not-found.tsx'
import { Start } from './pages/start.tsx'
import { home, own } from './places.ts'
import { useAnswer } from './use-answer.ts'

const About = ({ say }: { say: Say }) => {
  const answer = useAnswer(api.getVersion)
  if (answer.state !== 'ready') return null

  return (
    <footer>
      <span>Grotti {answer.value.version}</span>
      <a href="/changelog">{say('whats_new')}</a>
      {answer.value.android_app === null ? null : <a href="/app">{say('get_app')}</a>}
      <a href={answer.value.source_url}>{say('source')}</a>
    </footer>
  )
}

const Pages = ({ lang, say }: { lang: Lang; say: Say }) => {
  const { path } = useLocation()
  if (path === '/app') return <AppPage say={say} />
  if (path === '/app/link') return <AppLinkPage say={say} />

  return (
    <>
      <Navigation say={say} />
      <div class="content">
        <main>
          <Router>
            <Route path="/" component={() => <Start say={say} />} />
            {[...home, ...own]
              .filter((place) => place.path !== '/')
              .map((place) => (
                <Route
                  key={place.path}
                  path={place.path}
                  component={() => <NotBuilt name={place.name} say={say} />}
                />
              ))}
            <Route path="/changelog" component={() => <ChangelogPage lang={lang} say={say} />} />
            <Route default component={() => <NotFound say={say} />} />
          </Router>
        </main>
        <About say={say} />
      </div>
    </>
  )
}

const App = ({ lang, say }: { lang: Lang; say: Say }) => (
  <LocationProvider>
    <Pages lang={lang} say={say} />
  </LocationProvider>
)

const root = document.querySelector('#app')
const lang = pickLang(navigator.languages)
document.documentElement.lang = lang
if (root !== null) render(<App lang={lang} say={sayIn(lang)} />, root)
