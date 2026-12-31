import type { Page } from 'playwright-core'

import { answerOf, textIn } from './asking.ts'
import { buy, comment, inGroup, makeList, openItem, openList, thing, TICKED, untilStill } from './shopping.ts'

type Ok = (held: boolean, what: string) => void

type Shoot = (page: Page, what: string) => Promise<void>

const BURN = 'Midsummer burn'

const APP = 'Sage Burner'

const kilos = (key: string, name: string, amount: number, label: string) => ({
  key,
  name,
  amount,
  unit: 'kg',
  label,
})

const others = [
  kilos('rice/friday', 'Rice', 3, 'Biryani on Friday'),
  kilos('chickpeas/thursday', 'Chickpeas', 6, 'Hummus on Thursday'),
  kilos('oats', 'Oats', 4, 'Breakfast every day'),
  { ...kilos('oil', 'Rapeseed oil', 3, 'All the cooking'), unit: 'l' },
  { key: 'coffee', name: 'Coffee', label: '14 want it' },
]

const rice = (amount: number) => kilos('rice/thursday', 'Rice', amount, 'Stew on Thursday')

export const asApp = async (page: Page, key: string, method: string, url: string, data: object) => {
  const answer = await fetch(new URL(url, page.url()), {
    method,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!answer.ok) throw new Error(`${method} ${url} answered ${answer.status}: ${await answer.text()}`)
}

export const listIdIn = (page: Page): string => new URL(page.url()).pathname.split('/').at(2) ?? ''

const amountOf = (page: Page, name: string) => thing(page, name).locator('.how-much')

export const connectApp = async (page: Page, list_id: string, household_id: string) => {
  const answer = await answerOf(page, 'POST', '/api/me/keys', {
    name: APP,
    rights: ['lists:write', 'pantry:write', 'people:act'],
    list_ids: [list_id],
    household_ids: [household_id],
  })

  return { key: textIn(answer, 'key'), app_id: textIn(answer, 'app', 'id') }
}

export const planMeals = async (ok: Ok, shoot: Shoot, owner: Page, shopper: Page) => {
  await owner.goto('/')
  await makeList(owner, BURN)
  const list_id = listIdIn(owner)
  const made = await answerOf(owner, 'GET', `/api/lists/${list_id}`)
  const household_id = textIn(made, 'list', 'household_id')
  const { key, app_id } = await connectApp(owner, list_id, household_id)
  const send = (needs: object[]) => asApp(owner, key, 'PUT', `/api/lists/${list_id}/needs`, { needs })
  await answerOf(owner, 'POST', `/api/households/${household_id}/things`, {
    things: [
      { name: 'Rice', stock: [{ amount: 2, unit: 'kg' }] },
      { name: 'Rapeseed oil', stock: [{ level: 'plenty' }] },
      { name: 'Chickpeas', stock: [{ level: 'out' }] },
      { name: 'Oats' },
    ],
  })

  await send([rice(5), ...others])
  await openList(shopper, BURN)
  await inGroup(owner, 'Enough at home', 'Rapeseed oil').getByText('3 l needed, plenty at home').waitFor()
  await owner.getByText(`${APP} keeps this list up to date.`).waitFor()
  await amountOf(owner, 'Rice').getByText('6 kg', { exact: true }).waitFor()
  await thing(owner, 'Oats').getByRole('link', { name: 'Count it first?' }).waitFor()
  await thing(shopper, 'Rice').getByText('8 kg needed, 2 kg at home').waitFor()
  await thing(shopper, 'Oats').getByText('4 kg needed, not counted at home yet').waitFor()
  ok(true, 'an app keeps what it needs on a list, beside what is at home and what is left to buy')
  await shoot(owner, 'needs')
  await shoot(shopper, 'needs')

  await buy(shopper, 'Rice')
  await inGroup(shopper, TICKED, 'Rice').waitFor()
  await untilStill(shopper)
  await shopper.getByRole('button', { name: 'Clear', exact: true }).click()
  await shopper.getByRole('dialog').getByRole('button', { name: 'Clear', exact: true }).click()
  await thing(owner, 'Rice').waitFor({ state: 'detached' })
  await send([rice(5), ...others])
  await send([rice(4), ...others, { key: 'candles', name: 'Candles' }])
  await thing(owner, 'Candles').waitFor()
  ok((await thing(owner, 'Rice').count()) === 0, 'what is bought and cleared stays away')
  await send([rice(9), ...others])
  await thing(shopper, 'Rice').getByText('12 kg needed, 2 kg at home, 6 kg bought').waitFor()
  await amountOf(owner, 'Rice').getByText('4 kg', { exact: true }).waitFor()
  await thing(owner, 'Rice')
    .getByText(/on (Thursday|Friday), 6 kg bought$/)
    .waitFor()
  await thing(owner, 'Candles').waitFor({ state: 'detached' })
  ok(true, 'when a meal grows only the rest is left to buy, and what nobody needs is gone')

  await comment(shopper, 'Coffee', 'The dark one')
  await send([rice(9), ...others.filter(({ name }) => name !== 'Coffee')])
  await shopper.getByText(`Removed by ${APP}, changed by you`).waitFor()
  await openItem(owner, 'Coffee')
  await owner.getByText(`${APP} does not need Coffee any more`).waitFor()
  await shoot(owner, 'needs-no-more')
  await openList(owner, BURN)
  await send([rice(9), ...others])
  await shopper.getByText(`Removed by ${APP}, changed by you`).waitFor({ state: 'detached' })
  ok(true, 'what someone has written on stays with a mark, until the app needs it again')

  const oats = await thing(owner, 'Oats').getByRole('link', { name: 'Count it first?' }).getAttribute('href')
  await asApp(owner, key, 'PUT', `/api/things/${oats?.split('/').at(-1)}/stock`, {
    place_id: null,
    level: 'some',
    amount: 5,
    unit: 'kg',
    acting_for: { id: 'kim', name: 'Kim' },
  })
  await inGroup(shopper, 'Enough at home', 'Oats').getByText('4 kg needed, 5 kg at home').waitFor()
  await owner.goto(oats ?? '')
  await owner.getByText(`Counted by Kim through ${APP}`).waitFor()
  ok(true, 'a count in the other app changes what is left to buy, and says who counted')

  await owner.goto('/')
  await answerOf(owner, 'DELETE', `/api/me/apps/${app_id}`)
  await openList(owner, BURN)
  await owner.locator('.fed-by').waitFor({ state: 'detached' })
  ok(true, 'nothing says that an app that is gone keeps the list')
  await answerOf(owner, 'DELETE', `/api/lists/${list_id}`)
}
