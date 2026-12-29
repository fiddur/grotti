import type { HouseholdSummary, Lang, Me } from '@grotti/shared'
import type { ComponentChildren, JSX } from 'preact'

import { localPath, sayIn } from '@grotti/shared'
import { Route, Router, useLocation } from 'preact-iso'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'

import type { Copy, Known } from './copy/copy.ts'
import type { Live, LiveNow } from './copy/live.ts'
import type { Here, Outer } from './here.ts'

import { AccountPage } from './account/page.tsx'
import { call } from './api.ts'
import { KnownFaces } from './avatar.tsx'
import { shownIn } from './copy/shown.ts'
import { facesIn } from './faces.ts'
import { Button, Problem } from './form.tsx'
import { keepHousehold, keptHousehold } from './here.ts'
import { HouseholdPage } from './household/page.tsx'
import { chosenHere, forgetChosen, keepChosen, langFor, langHere } from './language.ts'
import { Connection } from './lists/connection.tsx'
import { DeletedLists } from './lists/deleted.tsx'
import { ListPage } from './lists/page.tsx'
import { Navigation } from './navigation.tsx'
import { Notices, useNotices } from './notices.tsx'
import { Outside } from './outside.tsx'
import { AppByggvirPage, AppLinkPage, AppPage } from './pages/app.tsx'
import { ChangeAppPage } from './pages/change-app.tsx'
import { ChangelogPage } from './pages/changelog.tsx'
import { ConnectPage } from './pages/connect.tsx'
import { Home } from './pages/home.tsx'
import { LegalLinks, PrivacyPage, TermsPage } from './pages/legal.tsx'
import { NewKeyPage } from './pages/new-key.tsx'
import { NotFound } from './pages/not-found.tsx'
import { CountPage } from './pantry/count.tsx'
import { PantryPage } from './pantry/page.tsx'
import { PutAwayPage } from './pantry/put-away.tsx'
import { ThingPage } from './pantry/thing.tsx'
import { RecipesPage } from './recipes/page.tsx'
import { pageOf } from './same-page.ts'
import { SettingsPage } from './server/settings.tsx'
import { UsersPage } from './server/users.tsx'
import { Join } from './sign-in/join.tsx'
import { SignInLink } from './sign-in/link.tsx'
import { Setup } from './sign-in/setup.tsx'
import { SignIn } from './sign-in/sign-in.tsx'
import { useAnswer } from './use.ts'

const useLanguage = ({ known, read_at }: Copy, live: Live): Pick<Outer, 'lang' | 'chooseLang'> => {
  const me = known?.me ?? null
  const [chosen, setChosen] = useState(chosenHere)
  const lang = langFor({ me, chosen, server: known?.state.default_lang, device: langHere() })
  const lang_from = me?.lang_from

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  useEffect(() => {
    if (chosen === undefined || lang_from === undefined) return
    const forget = () => {
      forgetChosen()
      setChosen(undefined)
    }
    if (lang_from === 'person') forget()
    else {
      void call('update_me', { lang: chosen })
        .then(live.refresh)
        .catch(() => undefined)
    }
  }, [chosen, lang_from, read_at])

  const choose = (wanted: Lang) => {
    keepChosen(wanted)
    setChosen(wanted)
  }

  return { lang, chooseLang: me === null ? choose : undefined }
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
      <LegalLinks say={say} />
    </footer>
  )
}

const OnTop = ({ children }: { children: ComponentChildren }) => {
  const page = pageOf(useLocation().path)
  const room = useRef<HTMLDivElement>(null)
  const lying = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const most = { height: 0 }
    const watch = new ResizeObserver(() => {
      most.height = Math.max(most.height, lying.current?.offsetHeight ?? 0)
      if (room.current !== null) room.current.style.height = `${most.height}px`
    })
    if (lying.current !== null) watch.observe(lying.current)

    return () => watch.disconnect()
  }, [page])

  return (
    <div class="on-top" ref={room}>
      <div ref={lying}>
        {children}
        <div id="on-top-of-page" />
      </div>
    </div>
  )
}

const Inside = ({ here }: { here: Here }) => {
  const { first, later } = useNotices(here)

  return (
    <>
      <Navigation here={here} />
      <div class="content">
        <main>
          <Notices here={here} notices={first} />
          <Router>
            <Route path="/" component={Home} here={here} />
            <Route path="/lists/deleted" component={DeletedLists} here={here} />
            <Route path="/lists/:id/put-away" component={PutAwayPage} here={here} />
            <Route path="/lists/:id/:item?" component={ListPage} here={here} />
            <Route path="/pantry" component={PantryPage} here={here} />
            <Route path="/pantry/count/:place?" component={CountPage} here={here} />
            <Route path="/pantry/things/:id" component={ThingPage} here={here} />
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
        <OnTop>
          <Notices here={here} notices={later} />
          <Connection here={here} />
        </OnTop>
      </div>
    </>
  )
}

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

const SignedIn = ({ now, live, me, outer }: { now: LiveNow; live: Live; me: Me; outer: Outer }) => {
  const { copy, contact, here: present, sent } = now
  const { lists, pantries } = useMemo(() => shownIn(copy), [copy])
  const has_contact = contact === 'good'
  const faces = useMemo(() => ({ known: facesIn(copy), has_contact }), [copy, has_contact])
  const households = (copy.known?.households ?? []).map((one) => ({
    ...one,
    list_count: lists.filter(({ list }) => list.household_id === one.id).length,
  }))
  const chosen = useChosen(households)
  const { refresh } = live

  return (
    <KnownFaces.Provider value={faces}>
      <Inside
        here={{
          ...outer,
          ...chosen,
          me,
          households,
          refresh,
          live,
          copy,
          lists,
          pantries,
          contact,
          present,
          sent,
        }}
      />
    </KnownFaces.Provider>
  )
}

const forAnyone: Record<string, ((outer: Outer, server: string) => JSX.Element) | undefined> = {
  '/app': ({ say }, server) => <AppPage say={say} server={server} />,
  '/app/link': ({ say }, server) => <AppLinkPage say={say} server={server} />,
  '/app/byggvir': ({ say }, server) => <AppByggvirPage say={say} server={server} />,
  '/privacy': (outer) => <PrivacyPage outer={outer} />,
  '/terms': (outer) => <TermsPage outer={outer} />,
}

const Pages = ({ now, live, known, outer }: { now: LiveNow; live: Live; known: Known; outer: Outer }) => {
  const { url, path, query } = useLocation()
  const { state, me } = known

  const page = forAnyone[path]
  if (page !== undefined) return page(outer, state.address ?? location.origin)
  if (path === '/setup') return <Setup outer={outer} />
  if (state.needs_setup) return <GoTo path="/setup" />
  if (path === '/join') return <Join outer={outer} live={live} me={me ?? undefined} />
  if (path === '/sign-in/link') return <SignInLink outer={outer} />
  if (path === '/sign-in') {
    return me === null ? <SignIn outer={outer} /> : <GoTo path={localPath(query['next'])} />
  }
  if (me === null) {
    return <GoTo path={url === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(url)}`} />
  }

  if (path === '/connect') return <ConnectPage say={outer.say} me={me} />

  return <SignedIn now={now} live={live} me={me} outer={outer} />
}

const useLive = (live: Live): LiveNow => {
  const [now, setNow] = useState(live.now)

  useEffect(() => {
    const look = () => setNow(live.now())
    look()
    const stop = live.follow(look)

    return () => void stop()
  }, [live])

  return now
}

export const App = ({ live }: { live: Live }) => {
  const now = useLive(live)
  const { known } = now.copy
  const { lang, chooseLang } = useLanguage(now.copy, live)
  const say = sayIn(lang)
  const isAsking = now.contact === 'asking'
  if (known === null && !isAsking) {
    return (
      <Outside title="Grotti">
        <Problem>{say('load_failed')}</Problem>
        <Button onClick={() => void live.refresh()}>{say('try_again')}</Button>
      </Outside>
    )
  }
  if (known === null || (known.me === null && isAsking)) return null

  return <Pages now={now} live={live} known={known} outer={{ lang, say, state: known.state, chooseLang }} />
}
