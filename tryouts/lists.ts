import type { Page } from 'playwright-core'

import type { Shopper } from './shopping.ts'

import {
  add,
  chooseInMenu,
  comment,
  inGroup,
  makeList,
  openedList,
  openItem,
  openList,
  remove,
  setAmount,
  thing,
  tick,
} from './shopping.ts'

type Ok = (held: boolean, what: string) => void

type Shoot = (page: Page, what: string) => Promise<void>

const FOOD = 'Food for the week'
const HARDWARE = 'Hardware'

const cut = async ({ page }: Shopper) => {
  await page.context().setOffline(true)
  await page.getByText('No connection.').waitFor()
}

const connect = async ({ page }: Shopper) => {
  await page.context().setOffline(false)
  await page.getByText('You are back online.').waitFor()
}

const seesOnBoth = async (shoppers: readonly Shopper[], look: (page: Page) => Promise<unknown>) => {
  for (const { page } of shoppers) await look(page)
}

const tickedAtOnce = async (ok: Ok, elin: Shopper, olle: Shopper) => {
  await add(elin.page, '6 apples', '1 l milk', '2 packets coffee', 'dill', 'butter', '1 kg flour')
  await openList(olle.page, FOOD)
  await thing(olle.page, 'flour').getByText('1 kg').waitFor()
  await elin.page.getByText('Olle is here too').waitFor()
  ok(true, 'one sees that the other has the list open')

  const started = Date.now()
  await tick(olle.page, 'flour')
  await inGroup(elin.page, 'In the cart', 'flour').getByText('Ticked off by Olle').waitFor()
  const took = Date.now() - started
  ok(took < 2000, `a tick shows in the other browser at once, after ${took} ms`)
  await elin.page.getByText('Olle is ticking things off right now').waitFor()
  ok(true, 'one sees that the other is ticking things off')

  await tick(olle.page, 'flour')
  await inGroup(elin.page, 'In the cart', 'flour').waitFor({ state: 'detached' })
  ok(true, 'taking a tick back shows in the other browser')
}

const mergedLater = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  await cut(elin)
  await tick(elin.page, 'apples')
  await tick(elin.page, 'milk')
  await setAmount(elin.page, 'coffee', '1 packet')
  await add(elin.page, '1 packet rice')
  await remove(elin.page, 'dill')
  await remove(elin.page, 'butter')
  await elin.page.getByText('6 changes waiting').waitFor()
  await inGroup(elin.page, 'In the cart', 'milk').getByText('Waiting to be sent').waitFor()
  await shoot(elin.page, 'list-offline')

  await elin.page.reload()
  await openedList(elin.page, FOOD)
  await elin.page.getByText('6 changes waiting').waitFor()
  await thing(elin.page, 'rice').getByText('1 packet').waitFor()
  ok(true, 'Grotti opens without a connection, with every change still there')

  await tick(olle.page, 'apples')
  await setAmount(olle.page, 'milk', '2 l')
  await setAmount(olle.page, 'coffee', '3 packets')
  await add(olle.page, '2 packets rice')
  await comment(olle.page, 'dill', 'We need it for the salmon too.')
  await tick(olle.page, 'butter')
  ok((await thing(elin.page, 'dill').count()) === 0, 'without a connection, what was removed is gone')

  await connect(elin)
  const both = [elin, olle]
  await inGroup(olle.page, 'In the cart', 'apples').getByText('Ticked off by Elin').waitFor()
  await inGroup(elin.page, 'In the cart', 'apples').getByText('Ticked off by you').waitFor()
  ok(true, 'two who ticked the same: it is ticked, by the first of them')

  await seesOnBoth(both, (page) => inGroup(page, 'In the cart', 'milk').getByText('2 l').waitFor())
  ok(true, 'one ticked and one changed the amount: both count')

  await seesOnBoth(both, (page) => thing(page, 'coffee').getByText('3 packets').waitFor())
  ok(true, 'two changed the amount: the last one counts')

  await seesOnBoth(both, (page) => thing(page, 'rice').getByText('3 packets').waitFor())
  await openItem(elin.page, 'rice')
  const parts = await elin.page.locator('.panel .rows li').allInnerTexts()
  ok(
    parts.length === 2 && parts.join().includes('Olle') && parts.join().includes('You'),
    'two added the same: it is added up, and shows who added what',
  )

  await seesOnBoth(both, (page) => inGroup(page, 'Needs a look', 'dill').waitFor())
  await inGroup(elin.page, 'Needs a look', 'dill').getByText('Removed by you, changed by Olle').waitFor()
  await inGroup(olle.page, 'Needs a look', 'dill').getByText('Removed by Elin, changed by you').waitFor()
  ok(true, 'removed by one and commented on by another: it is kept and marked')

  await seesOnBoth(both, async (page) => {
    const butter = page.getByRole('checkbox', { name: 'Tick off butter' })
    await inGroup(page, 'Needs a look', 'butter').waitFor()
    ok(
      (await butter.getAttribute('aria-checked')) === 'true',
      'removed by one, ticked by another: it is back',
    )
  })
  await openItem(elin.page, 'dill')
  await shoot(elin.page, 'list-kept')

  await olle.page.goto('/')
  await olle.page.getByText('Elin removed dill, which you changed').waitFor()
  await shoot(olle.page, 'notice-kept')
  await elin.page.goto('/')
  await elin.page.getByText('Olle changed dill, which you removed').waitFor()
  ok(true, 'both are told about what was kept')

  await elin.page
    .locator('.notice')
    .filter({ hasText: 'dill' })
    .getByRole('link', { name: 'Take a look' })
    .click()
  await elin.page.getByRole('button', { name: 'Keep it' }).click()
  await inGroup(elin.page, 'Needs a look', 'dill').waitFor({ state: 'detached' })
  await openList(olle.page, FOOD)
  await openItem(olle.page, 'butter')
  await olle.page.getByRole('button', { name: 'Remove it' }).click()
  await seesOnBoth(both, (page) => thing(page, 'butter').waitFor({ state: 'detached' }))
  await seesOnBoth(both, (page) => page.locator('.kept').waitFor({ state: 'detached' }))
  await thing(olle.page, 'dill').waitFor()
  ok(true, 'anyone on the list chooses to keep or remove it')
}

const deletedMeanwhile = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  await elin.page.goto('/')
  await makeList(elin.page, HARDWARE)
  await add(elin.page, '1 packet screws')
  await openList(olle.page, HARDWARE)
  await thing(olle.page, 'screws').waitFor()
  await cut(olle)
  await tick(olle.page, 'screws')
  await chooseInMenu(elin.page, 'Delete the list')
  await elin.page.getByRole('dialog').getByRole('button', { name: 'Delete the list' }).click()
  await elin.page.getByRole('heading', { level: 1, name: 'Ekbacken' }).waitFor()
  await elin.page.locator('.list-card').filter({ hasText: HARDWARE }).waitFor({ state: 'detached' })
  ok(true, 'a list is deleted')
  await connect(olle)
  await olle.page.getByText(`The list ${HARDWARE} has been deleted.`).waitFor()
  await elin.page.getByText(`Olle changed something on ${HARDWARE}, which you deleted`).waitFor()
  ok(true, 'a change to a deleted list: both are told')

  await elin.page.locator('.notice').getByRole('link', { name: 'Deleted lists' }).click()
  await elin.page.getByRole('button', { name: 'Bring it back' }).waitFor()
  await shoot(elin.page, 'deleted-lists')
  await elin.page.getByRole('button', { name: 'Bring it back' }).click()
  await openedList(elin.page, HARDWARE)
  await thing(elin.page, 'screws').waitFor()
  await openList(olle.page, HARDWARE)
  ok(true, 'whoever made the list brings it back, with what was on it')
}

const changed = async (ok: Ok, { page }: Shopper) => {
  await openList(page, FOOD)
  await openItem(page, 'coffee')
  await page.getByRole('button', { name: 'Name and section' }).click()
  await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('dark coffee')
  await page.getByRole('dialog').getByLabel('Section').selectOption({ label: 'Drinks' })
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await inGroup(page, 'Drinks', 'dark coffee').waitFor()
  ok(true, 'a thing gets another name and section')

  await chooseInMenu(page, 'Name and sorting')
  await page.getByRole('dialog').getByLabel('Sort by').selectOption({ label: 'Name' })
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await page.getByRole('region', { name: 'Left to buy' }).waitFor()
  const names = await page.getByRole('region', { name: 'Left to buy' }).locator('strong').allTextContents()
  ok(names.join() === names.toSorted((one, other) => one.localeCompare(other)).join(), 'a list sorts by name')

  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear', exact: true }).click()
  await page.getByRole('region', { name: 'In the cart' }).waitFor({ state: 'detached' })
  ok(true, 'what is ticked is cleared')
  await add(page, '2 l milk')
  await page.getByLabel('Add to the list', { exact: true }).fill('3 packets ri')
  await page.getByText('On the list with 3 packets. Becomes 6 packets.').waitFor()
  await page.getByLabel('Add to the list', { exact: true }).fill('')
}

export const goShopping = async (ok: Ok, shoot: Shoot, elin: Page, olle: Page) => {
  const people = [
    { page: elin, name: 'Elin' },
    { page: olle, name: 'Olle' },
  ] as const
  await elin.goto('/')
  await elin.getByRole('heading', { level: 1, name: 'What do you need to buy?' }).waitFor()
  await elin.getByLabel('Name of the list').fill(FOOD)
  await elin.getByRole('button', { name: 'Make the list' }).click()
  await openedList(elin, FOOD)
  ok(true, 'the first list is made')

  await tickedAtOnce(ok, ...people)
  await mergedLater(ok, shoot, ...people)
  await deletedMeanwhile(ok, shoot, ...people)
  await changed(ok, people[0])
}
