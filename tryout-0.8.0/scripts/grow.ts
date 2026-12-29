import { answerOf } from './asking.ts'
import { untilStill } from './shopping.ts'
import { browser, go, lists, open, startServer, stopAll } from './tour-tools.ts'
const server = await startServer({ seeded: true, byggvir: false })
const { page } = await open(server, 'elin'); const olle = (await open(server, 'olle')).page
await page.goto('/'); await olle.goto('/')
const list = Object.values(await lists(page))[0]
const id = ((await answerOf(page, 'GET', '/api/households')) as any).households[0].id
const L = ((await answerOf(page, 'POST', '/api/lists', { name: 'x', household_id: id })) as any).list.id; void list
const secs = ((await answerOf(page, 'GET', `/api/households/${id}`)) as any).sections
await answerOf(page, 'POST', `/api/lists/${L}/items`, { items: Array.from({ length: 36 }, (_, i) => ({ name: `sak ${String(i).padStart(2, '0')}`, section_id: secs[Math.floor(i / 9)].id })) })
for (const shopping of [false, true]) {
  await go(page, `/lists/${L}`); await untilStill(page)
  if (shopping) { await page.getByRole('button', { name: 'Shop', exact: true }).filter({ visible: true }).first().click(); await page.waitForTimeout(1500) }
  const y = () => page.evaluate(() => { const e = [...document.querySelectorAll('.thing')].find((r) => r.querySelector('strong')?.textContent === 'sak 18'); return [Math.round(e!.getBoundingClientRect().top), Math.round(scrollY)] })
  await page.evaluate(() => [...document.querySelectorAll('.thing')].find((r) => r.querySelector('strong')?.textContent === 'sak 18')!.scrollIntoView({ block: 'center' })); await page.waitForTimeout(900)
  const items = ((await answerOf(page, 'GET', `/api/lists/${L}`)) as any).items
  const six = items.find((i: any) => i.name.startsWith(shopping ? 'sak 05' : 'sak 06')).id
  const a = await y()
  await answerOf(olle, 'PATCH', `/api/lists/${L}/items/${six}`, { name: `sak 0${shopping ? 5 : 6} med ett namn som blir så långt att det måste stå på flera rader i ett smalt fönster` }); await page.waitForTimeout(1500)
  console.info(shopping ? 'shopping' : 'home', 'before', a, 'after', await y())
}
await browser.close(); stopAll(); process.exit(0)
