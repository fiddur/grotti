import type { Page } from 'playwright-core'

import type { Shopper } from './shopping.ts'

import { seesItLand } from './landing.ts'
import { selectsAtHome } from './selecting.ts'
import {
  add,
  backToList,
  buy,
  chooseInMenu,
  chooseToMerge,
  comment,
  connect,
  cut,
  done,
  group,
  inGroup,
  inSection,
  makeList,
  merge,
  nameField,
  openedList,
  openItem,
  openList,
  remove,
  rename,
  setAmount,
  shop,
  thing,
  tick,
  TICKED,
  tickedBy,
  untilStill,
} from './shopping.ts'
import { rowsStay } from './still.ts'
import { shopsTogether } from './trip.ts'

type Ok = (held: boolean, what: string) => void

type Shoot = (page: Page, what: string) => Promise<void>

const FOOD = 'Food for the week'
const HARDWARE = 'Hardware'

const seesOnBoth = async (shoppers: readonly Shopper[], look: (page: Page) => Promise<unknown>) => {
  for (const { page } of shoppers) await look(page)
}

const tickedAtOnce = async (ok: Ok, elin: Shopper, olle: Shopper) => {
  await add(elin.page, '6 apples', '1 l milk', '2 packets coffee', 'dill', 'butter', '1 kg flour')
  await openList(olle.page, FOOD)
  await thing(olle.page, 'flour').getByText('1 kg').waitFor()
  await elin.page.getByText('Olle is here too').waitFor()
  ok(true, 'one sees that the other has the list open')

  await shop(olle.page)
  await elin.page.getByText('Olle is shopping now').waitFor()
  ok(true, 'one sees that the other shops')
  const started = Date.now()
  await tick(olle.page, 'flour')
  await tickedBy(thing(elin.page, 'flour'), 'Olle').waitFor()
  const took = Date.now() - started
  ok(took < 2000, `a tick shows in the other browser at once, after ${took} ms`)
  await inGroup(elin.page, TICKED, 'flour').waitFor()
  ok(true, 'what is ticked goes to the end when nobody has touched the list for a while')

  await tick(olle.page, 'flour')
  await inGroup(elin.page, TICKED, 'flour').waitFor({ state: 'detached' })
  ok(true, 'taking a tick back shows in the other browser')
  await done(olle.page)
}

const mergedLater = async (ok: Ok, shoot: Shoot, elin: Shopper, olle: Shopper) => {
  await cut(elin)
  await buy(elin.page, 'apples', 'milk')
  await setAmount(elin.page, 'coffee', '1 packet')
  await add(elin.page, '1 packet rice')
  await remove(elin.page, 'dill')
  await remove(elin.page, 'butter')
  await elin.page.getByText('6 changes waiting').waitFor()
  await inGroup(elin.page, TICKED, 'milk').getByText('Waiting to be sent').waitFor()
  await shoot(elin.page, 'list-offline')

  await elin.page.reload()
  await openedList(elin.page, FOOD)
  await elin.page.getByText('6 changes waiting').waitFor()
  await thing(elin.page, 'rice').getByText('1 packet').waitFor()
  ok(true, 'Grotti opens without a connection, with every change still there')

  await buy(olle.page, 'apples')
  await setAmount(olle.page, 'milk', '2 l')
  await setAmount(olle.page, 'coffee', '3 packets')
  await add(olle.page, '2 packets rice')
  await comment(olle.page, 'dill', 'We need it for the salmon too.')
  await buy(olle.page, 'butter')
  ok((await thing(elin.page, 'dill').count()) === 0, 'without a connection, what was removed is gone')

  await connect(elin)
  const both = [elin, olle]
  await tickedBy(inGroup(olle.page, TICKED, 'apples'), 'Elin').waitFor()
  await tickedBy(inGroup(elin.page, TICKED, 'apples'), 'you').waitFor()
  ok(true, 'two who ticked the same: it is ticked, by the first of them')

  await seesOnBoth(both, (page) => inGroup(page, TICKED, 'milk').getByText('2 l').waitFor())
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
    const butter = inGroup(page, 'Needs a look', 'butter')
    await butter.waitFor()
    ok(
      await butter.evaluate(({ classList }) => classList.contains('ticked')),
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

  await untilStill(elin.page)
  await elin.page
    .locator('.notice')
    .filter({ hasText: 'dill' })
    .getByRole('link', { name: 'Take a look' })
    .click()
  await untilStill(elin.page)
  await elin.page.getByRole('button', { name: 'Keep it' }).click()
  await inGroup(elin.page, 'Needs a look', 'dill').waitFor({ state: 'detached' })
  await openList(olle.page, FOOD)
  await openItem(olle.page, 'butter')
  await untilStill(olle.page)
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
  await buy(olle.page, 'screws')
  await chooseInMenu(elin.page, 'Delete the list')
  await elin.page.getByRole('dialog').getByRole('button', { name: 'Delete the list' }).click()
  await elin.page.getByRole('heading', { level: 1, name: 'Ekbacken' }).waitFor()
  await elin.page.locator('.list-card').filter({ hasText: HARDWARE }).waitFor({ state: 'detached' })
  ok(true, 'a list is deleted')
  await connect(olle)
  await olle.page.getByText(`The list ${HARDWARE} has been deleted.`).waitFor()
  await elin.page.getByText(`Olle changed something on ${HARDWARE}, which you deleted`).waitFor()
  ok(true, 'a change to a deleted list: both are told')

  await untilStill(elin.page)
  await elin.page.locator('.notice').getByRole('link', { name: 'Deleted lists' }).click()
  await elin.page.getByRole('button', { name: 'Bring it back' }).waitFor()
  await shoot(elin.page, 'deleted-lists')
  await elin.page.getByRole('button', { name: 'Bring it back' }).click()
  await openedList(elin.page, HARDWARE)
  await thing(elin.page, 'screws').waitFor()
  await openList(olle.page, HARDWARE)
  ok(true, 'whoever made the list brings it back, with what was on it')
}

const answeringLate = async (page: Page, slow: string): Promise<string[]> => {
  const asked: string[] = []
  await page.route('**/api/lists/*/items/**', async (route) => {
    const what = new URL(route.request().url()).pathname.split('/').at(-1) ?? ''
    asked.push(what)
    const response = await route.fetch()
    if (what === slow) await new Promise((resolve) => setTimeout(resolve, 5000))
    asked.push(`${what} answered`)
    await route.fulfill({ response })
  })

  return asked
}

const changed = async (ok: Ok, shoot: Shoot, { page }: Shopper) => {
  await openList(page, FOOD)
  await openItem(page, 'coffee')
  await rename(page, 'dark coffee')
  await page.getByLabel('Section', { exact: true }).selectOption({ label: 'Drinks' })
  await inSection(page, 'Drinks', 'dark coffee').waitFor({ state: 'attached' })
  ok(true, 'a thing gets another name and section')

  await openItem(page, 'rice')
  await page.getByLabel('Section', { exact: true }).selectOption({ label: 'New section…' })
  await page.keyboard.type('Local farm')
  await shoot(page, 'new-section')
  await page.keyboard.press('Enter')
  await inSection(page, 'Local farm', 'rice').waitFor({ state: 'attached' })
  const chosen = page.getByLabel('Section', { exact: true }).locator('option:checked')
  ok((await chosen.textContent()) === 'Local farm', 'a new section is made and chosen in one go')
  await backToList(page)
  await add(page, '3 packets coffee')
  await openItem(page, 'coffee')
  const asked = await answeringLate(page, 'amount')
  await page.getByLabel('Amount', { exact: true }).fill('1 packet')
  await page.getByLabel('Amount', { exact: true }).press('Enter')
  await chooseToMerge(page, 'dark coffee')
  await page.getByRole('dialog').getByRole('radio', { name: 'dark coffee' }).check()
  await page.getByText('It becomes dark coffee, 4 packets.').waitFor()
  await shoot(page, 'merge')
  await merge(page)
  await backToList(page)
  await thing(page, 'dark coffee').getByText('4 packets').waitFor()
  await inSection(page, 'Drinks', 'dark coffee').waitFor({ state: 'attached' })
  await thing(page, 'coffee').waitFor({ state: 'detached' })
  ok(true, 'two rows that are the same thing are made one, with the amounts added up')
  ok(
    asked.join() === 'amount,amount answered,merge,merge answered',
    'what was just changed about one of them is sent before they are made one',
  )
  await page.unrouteAll({ behavior: 'wait' })

  await chooseInMenu(page, 'Add from a recipe')
  await page.getByRole('heading', { level: 1, name: 'Recipes' }).waitFor()
  ok(new URL(page.url()).searchParams.has('list'), 'the menu of a list leads to the recipes, with the list')
  await openList(page, FOOD)

  const names = () => group(page, 'Left to buy').locator('strong').allTextContents()
  const sortBy = async (label: string) => {
    await chooseInMenu(page, 'Name, sorting and language')
    await page.getByRole('dialog').getByLabel('Sort by').selectOption({ label })
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  }
  const by_name = (await names()).toSorted((one, other) => one.localeCompare(other)).join()
  ok((await names()).join() === by_name, 'a list is in the order of the alphabet')
  await sortBy('The order things were added')
  await openList(page, FOOD)
  ok((await names()).join() !== by_name, 'or in the order that things were added')
  await sortBy('A to Z')
  await openList(page, FOOD)
  ok((await names()).join() === by_name, 'and back')

  await untilStill(page)
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear', exact: true }).click()
  await group(page, TICKED).waitFor({ state: 'detached' })
  ok(true, 'what is ticked is cleared')
  await add(page, '2 l milk')
  await page.getByLabel('Add to the list', { exact: true }).fill('3 packets ri')
  await page.getByText('On the list with 3 packets. Becomes 6 packets.').waitFor()
  await page.getByLabel('Add to the list', { exact: true }).fill('')
}

const leftWhileWriting = async (ok: Ok, { page }: Shopper) => {
  await openList(page, FOOD)
  await openItem(page, 'milk')
  const amount = page.getByLabel('Amount', { exact: true })
  await amount.fill('5 l')
  await page.waitForTimeout(200)
  await page.reload()
  await thing(page, 'milk').getByText('5 l').waitFor()
  await amount.fill('6 l')
  await page.waitForTimeout(200)
  await page.goto('/changelog')
  await openList(page, FOOD)
  await thing(page, 'milk').getByText('6 l').waitFor()
  const closed = await page.context().newPage()
  await openList(closed, FOOD)
  await openItem(closed, 'milk')
  await closed.getByLabel('Amount', { exact: true }).fill('7 l')
  await closed.waitForTimeout(200)
  await closed.close()
  await thing(page, 'milk').getByText('7 l').waitFor()
  ok(true, 'an amount is saved when the page is loaded again, left or closed while it is written')
}

const inTwoTabs = async (ok: Ok, { page }: Shopper) => {
  await openList(page, FOOD)
  const other = await page.context().newPage()
  await openList(other, FOOD)
  await cut({ page, name: 'Elin' })
  await add(page, '1 packet tea', '2 lemons')
  await add(other, '3 pears')
  await add(page, '4 plums')
  for (const tab of [page, other]) {
    await tab.getByText('4 changes waiting').waitFor()
    for (const name of ['tea', 'lemons', 'pears', 'plums']) await thing(tab, name).waitFor()
  }
  ok(true, 'two tabs share what waits to be sent')

  await page.context().setOffline(false)
  for (const tab of [page, other]) await tab.getByText('4 changes waiting').waitFor({ state: 'detached' })
  await other.close()
  await openList(page, FOOD)
  await thing(page, 'pears').getByText('3', { exact: true }).waitFor()
  await thing(page, 'plums').getByText('4', { exact: true }).waitFor()
  ok((await page.locator('.cut-off').count()) === 0, 'what two tabs sent is on the list once')
}

const withoutAPlaceToKeep = async (ok: Ok, { page }: Shopper) => {
  const tab = await page.context().newPage()
  await tab.addInitScript(() => {
    indexedDB.open = () => {
      throw new Error('Not allowed')
    }
  })
  await openList(tab, FOOD)
  await shop(tab)
  await tick(tab, 'tea')
  await inGroup(page, TICKED, 'tea').waitFor()
  await tick(tab, 'tea')
  await inGroup(page, TICKED, 'tea').waitFor({ state: 'detached' })
  await done(tab)
  await tab.close()
  ok(true, 'the lists work in a browser that keeps nothing')
}

const renamedMeanwhile = async (ok: Ok, elin: Shopper, olle: Shopper) => {
  await openList(elin.page, FOOD)
  await openItem(elin.page, 'tea')
  await nameField(elin.page).fill('black tea')
  await openList(olle.page, FOOD)
  await openItem(olle.page, 'tea')
  await rename(olle.page, 'green tea')
  await thing(elin.page, 'green tea').waitFor({ state: 'attached' })
  ok((await nameField(elin.page).inputValue()) === 'black tea', 'a name that is being written stays')
  await nameField(elin.page).fill('tea')
  await elin.page.getByLabel('Section', { exact: true }).selectOption({ label: 'Drinks' })
  await backToList(olle.page)
  await inSection(olle.page, 'Drinks', 'green tea').waitFor({ state: 'attached' })
  ok(true, 'one renames while another picks a section: both count')
}

const clickWithoutFocus = (element: HTMLElement | SVGElement) => {
  if (element instanceof HTMLElement) element.click()
}

const renamedAndLeft = async (ok: Ok, { page }: Shopper) => {
  await openList(page, FOOD)
  await add(page, 'vingar')
  await openItem(page, 'vingar')
  await nameField(page).fill(' ')
  await nameField(page).press('Enter')
  ok((await nameField(page).inputValue()) === 'vingar', 'without a name, a thing keeps the one it had')

  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'PATCH') sent.push(request.url())
  })
  await nameField(page).fill('vinegar')
  await thing(page, 'milk').locator('.open-it').evaluate(clickWithoutFocus)
  await page.getByRole('heading', { level: 2, name: 'milk', exact: true }).waitFor()
  await thing(page, 'vinegar').waitFor()
  await page.waitForTimeout(500)
  ok(sent.length === 1, 'a new name is saved once when another thing is opened while it is written')

  await openItem(page, 'vinegar')
  await nameField(page).fill('white vinegar')
  await page.getByRole('button', { name: 'Remove vinegar from the list' }).evaluate(clickWithoutFocus)
  await page.getByRole('heading', { level: 2 }).filter({ hasText: 'vinegar' }).waitFor({ state: 'detached' })
  await page.waitForTimeout(500)
  await openList(page, FOOD)
  ok(
    (await page.locator('.thing').filter({ hasText: 'vinegar' }).count()) === 0,
    'what is removed while its name is written stays removed',
  )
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
  await inTwoTabs(ok, people[0])
  await withoutAPlaceToKeep(ok, people[0])
  await renamedMeanwhile(ok, ...people)
  await renamedAndLeft(ok, people[0])
  await changed(ok, shoot, people[0])
  await leftWhileWriting(ok, people[0])
  await selectsAtHome(ok, shoot, ...people)
  await shopsTogether(ok, shoot, ...people)
  await rowsStay(ok, ...people)
  await seesItLand(ok, shoot, people[0])
}
