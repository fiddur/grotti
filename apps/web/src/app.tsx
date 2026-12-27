import type { HouseholdSummary, Lang, Me, SignInState } from '@grotti/shared'

import { localPath, pickLang, sayIn } from '@grotti/shared'
import { Route, Router, useLocation } from 'preact-iso'
import { useEffect, useState } from 'preact/hooks'

import type { Here, Outer } from './here.ts'

import { AccountPage } from './account/page.tsx'
import { ask, call, SIGNED_OUT } from './api.ts'
import { Button, Problem } from './form.tsx'
import { keepHousehold, keptHousehold } from './here.ts'
import { HouseholdPage } from './household/page.tsx'
import { Navigation } from './navigation.tsx'
import { Outside } from './outside.tsx'
import { AppLinkPage, AppPage } from './pages/app.tsx'
import { ChangeAppPage } from './pages/change-app.tsx'
import { ChangelogPage } from './pages/changelog.tsx'
import { ConnectPage } from './pages/connect.tsx'
import { Home, Notices } from './pages/home.tsx'
import { NewKeyPage } from './pages/new-key.tsx'
import { NotFound } from './pages/not-found.tsx'
import { RecipesPage } from './recipes/page.tsx'
import { SettingsPage } from './server/settings.tsx'
import { UsersPage } from './server/users.tsx'
import { Join } from './sign-in/join.tsx'
import { SignInLink } from './sign-in/link.tsx'
import { Setup } from './sign-in/setup.tsx'
import { SignIn } from './sign-in/sign-in.tsx'
import { useAnswer } from './use.ts'

interface Known {
  state: SignInState
  mine: { me: Me; households: HouseholdSummary[] } | undefined
}

const load = async (): Promise<Known> => {
  const state = await ask<SignInState>('GET', '/api/auth/state')
  if (!state.signed_in) return { state, mine: undefined }
  const [me, { households }] = await Promise.all([call('get_me', {}), call('list_households', {})])

  return { state, mine: { me, households } }
}

const useLanguage = (known: Known | undefined): Lang => {
  const lang = known?.mine?.me.lang ?? pickLang(navigator.languages)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  return lang
}

const About = ({ here: { say } }: { here: Here }) => {
  const { answer } = useAnswer(() => call('get_version', {}))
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

const Inside = ({ here }: { here: Here }) => (
  <>
    <Navigation here={here} />
    <div class="content">
      <main>
        <Notices here={here} />
        <Router>
          <Route path="/" component={Home} here={here} />
          <Route path="/household" component={HouseholdPage} here={here} />
          <Route path="/recipes/:source_id?/:recipe_id?" component={RecipesPage} here={here} />
          <Route path="/account" component={AccountPage} here={here} />
          <Route path="/account/apps/new" component={NewKeyPage} say={here.say} />
          <Route path="/account/apps/:id" component={ChangeAppPage} say={here.say} />
          <Route path="/server" component={UsersPage} here={here} />
          <Route path="/server/settings" component={SettingsPage} here={here} />
          <Route path="/changelog" component={ChangelogPage} lang={here.lang} say={here.say} />
          <Route default component={NotFound} say={here.say} />
        </Router>
      </main>
      <About here={here} />
    </div>
  </>
)

const GoTo = ({ path }: { path: string }) => {
  const { route } = useLocation()

  useEffect(() => route(path, true), [path])

  return null
}

const useChosen = (households: readonly HouseholdSummary[]) => {
  const { path, query, route } = useLocation()
  const [chosen, setChosen] = useState(keptHousehold)
  const choose = (household_id: string) => {
    keepHousehold(household_id)
    setChosen(household_id)
  }
  const wanted = query['household']

  useEffect(() => {
    if (wanted === undefined) return
    choose(wanted)
    route(path, true)
  }, [wanted])

  return { household: households.find(({ id }) => id === chosen) ?? households[0], choose }
}

const SignedIn = ({
  outer,
  mine: { me, households },
  refresh,
}: {
  outer: Outer
  mine: NonNullable<Known['mine']>
  refresh: () => Promise<void>
}) => <Inside here={{ ...outer, me, households, refresh, ...useChosen(households) }} />

const Pages = ({ known, outer, refresh }: { known: Known; outer: Outer; refresh: () => Promise<void> }) => {
  const { url, path, query } = useLocation()
  const { state, mine } = known

  const server = state.address ?? location.origin

  if (path === '/app') return <AppPage say={outer.say} server={server} />
  if (path === '/app/link') return <AppLinkPage say={outer.say} server={server} />
  if (path === '/setup') return <Setup outer={outer} />
  if (state.needs_setup) return <GoTo path="/setup" />
  if (path === '/join') return <Join outer={outer} me={mine?.me} />
  if (path === '/sign-in/link') return <SignInLink outer={outer} />
  if (path === '/sign-in') {
    return mine === undefined ? <SignIn outer={outer} /> : <GoTo path={localPath(query['next'])} />
  }
  if (mine === undefined) {
    return <GoTo path={url === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(url)}`} />
  }

  if (path === '/connect') return <ConnectPage say={outer.say} me={mine.me} />

  return <SignedIn outer={outer} mine={mine} refresh={refresh} />
}

export const App = () => {
  const { answer, load: refresh } = useAnswer(load)
  const isInside = answer.state === 'ready' && answer.value.mine !== undefined

  useEffect(() => {
    if (!isInside) return undefined
    const stop = new AbortController()
    globalThis.addEventListener(SIGNED_OUT, () => void refresh(), { signal: stop.signal })

    return () => stop.abort()
  }, [isInside])
  const lang = useLanguage(answer.state === 'ready' ? answer.value : undefined)
  const say = sayIn(lang)
  if (answer.state === 'waiting') return null
  if (answer.state === 'failed') {
    return (
      <Outside title="Grotti">
        <Problem>{say('load_failed')}</Problem>
        <Button onClick={() => void refresh()}>{say('try_again')}</Button>
      </Outside>
    )
  }

  return <Pages known={answer.value} outer={{ lang, say, state: answer.value.state }} refresh={refresh} />
}
