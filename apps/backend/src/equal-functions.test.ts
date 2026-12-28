import { areas, isBuilt, type OperationName, operationNames } from '@grotti/shared/operations'
import { globSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

type Reasons = Partial<Record<OperationName, string>>

const pantry = 'The pantry comes to the Android app next.'
const recipes = 'Recipes come to the Android app together with the pantry.'

const onlyWeb: Reasons = {
  put_away: pantry,
  get_pantry: pantry,
  get_thing: pantry,
  update_thing: pantry,
  add_things: pantry,
  remove_thing: pantry,
  restore_thing: pantry,
  set_stock: pantry,
  move_stock: pantry,
  use_up: pantry,
  list_recipe_sources: recipes,
  connect_recipe_source: recipes,
  disconnect_recipe_source: recipes,
  search_recipes: recipes,
  get_recipe: recipes,
  compare_ingredients: recipes,
  add_recipe_to_list: recipes,
}

const onlyAndroid: Reasons = {
  update_server_settings: 'The web saves the same settings through settings-and-secrets.',
}

const neither: Reasons = {
  find_things: 'Both apps have the whole pantry, and look in it themselves. It is for other apps.',
}

const signedOut = 'Signing in happens in the browser, also for the app, which never sees a passkey.'
const newWay = 'A new way to sign in is added in the browser, which the app opens.'
const answer = 'Other apps open the browser to ask, never the Android app.'

const onlyBrowser: Record<string, string> = {
  '/api/auth/passkey/register': newWay,
  '/api/auth/passkey/register/options': newWay,
  '/api/auth/passkey/sign-in': signedOut,
  '/api/auth/passkey/sign-in/options': signedOut,
  '/api/auth/link/read': signedOut,
  '/api/auth/link/use': signedOut,
  '/api/auth/recover': 'The first start and a lost superadmin are taken care of in the browser.',
  '/api/auth/sign-out': 'The app takes back its own connection instead.',
  '/api/auth/{}/start': signedOut,
  '/api/server/settings-and-secrets': 'Secrets of other services are never given to an app.',
  '/oauth/decision': answer,
  '/oauth/request': answer,
}

const root = new URL('../../', import.meta.url).pathname

const read = (files: string): string =>
  globSync(files, { cwd: root })
    .filter((file) => !/\.test\.|\/testing\/|\/Sending\.kt$/.test(file))
    .map((file) => readFileSync(`${root}${file}`, 'utf8'))
    .join('\n')

const web = read('web/src/**/*.{ts,tsx}')
const screens = read('android/app/src/main/**/*.kt')
const android = read('android/{app,core}/src/main/**/*.kt')

const called = [...web.matchAll(/(?:\bcall\(|\boperation: )([^,{}]*)/g)].map(([, names]) => names).join()
const areaOf = (name: string) => Object.entries(areas).find(([, operations]) => name in operations)?.[0]
const camelCase = (name: string) => name.replaceAll(/_(\w)/g, (_, letter: string) => letter.toUpperCase())
const isOnWeb = (name: string) => called.includes(`'${name}'`)
const kept = new Map(
  [...android.matchAll(/fun (\w+)\([^\n]*make\("(\w+)"\)/g)].map(([, does = '', name = '']) => [name, does]),
)
const isOffered = (name: string) =>
  kept.has(name) && new RegExp(`(?<![.\\w]|fun )${kept.get(name)}\\(`).test(screens)
const isOnAndroid = (name: string) =>
  isOffered(name) || new RegExp(`\\b${areaOf(name)}\\s*\\.${camelCase(name)}\\(`).test(android)

it('finds what the apps use', () => {
  expect(isOnAndroid('tick_item')).toBe(true)
  expect(kept.size).toBeGreaterThan(9)
  expect(isOnWeb('create_list')).toBe(true)
  expect(isOnAndroid('create_household')).toBe(true)
  expect(isOnWeb('use_what_nobody_made')).toBe(false)
  expect(isOnAndroid('use_what_nobody_made')).toBe(false)
})

it('offers the same functions in both apps, except for a reason that is written here', () => {
  const given = (reasons: Reasons) => Object.keys(reasons).toSorted()

  expect(operationNames.filter((name) => isOnWeb(name) && !isOnAndroid(name)).toSorted()).toEqual(
    given(onlyWeb),
  )
  expect(operationNames.filter((name) => isOnAndroid(name) && !isOnWeb(name)).toSorted()).toEqual(
    given(onlyAndroid),
  )
})

it('has a reason for each built operation that neither app uses', () => {
  const isUnused = (name: OperationName) => isBuilt(name) && !isOnWeb(name) && !isOnAndroid(name)

  expect(operationNames.filter(isUnused).toSorted()).toEqual(Object.keys(neither).toSorted())
})

it('has a reason for each address that is not an operation and that only the web app asks', () => {
  const asked = [...web.matchAll(/['"`](\/(?:api|oauth)\/(?:[\w/-]|\$\{\w+\})*)/g)]
    .map(([, address = '']) => address.replaceAll(/\$\{\w+\}/g, '{}'))
    .filter((address) => !android.includes(address))

  expect([...new Set(asked)].toSorted()).toEqual(Object.keys(onlyBrowser).toSorted())
})
