import { answerOf } from './asking.ts'
import { untilStill } from './shopping.ts'
import { browser, go, lists, open, startServer, step, stopAll, failures, shot } from './tour-tools.ts'
import type { Page } from 'playwright-core'
const ok = (is: boolean, what: string, more: unknown = '') => console.info(is ? 'ok  ' : 'BAD ', what, typeof more === 'string' ? more : JSON.stringify(more))
const server = await startServer({ seeded: true, byggvir: false })
const { page } = await open(server, 'elin'); const olle = (await open(server, 'olle')).page
await page.goto('/'); await olle.goto('/')
const weekly = (await lists(page))['Weekly shop'] ?? ''
const at = `/lists/${weekly}`
const add = (names: string[]) => answerOf(olle, 'POST', `/api/lists/${weekly}/items`, { items: names.map((name) => ({ name })) })
const all = async () => ((await answerOf(page, 'GET', `/api/lists/${weekly}`)) as any).items
const id = async (name: string) => (await all()).find((i: any) => i.name === name)?.id
const row = (name: string) => page.locator('.thing').filter({ has: page.getByRole('link', { name, exact: true }) }).first()
const top = async (name: string) => Math.round((await row(name).boundingBox())?.y ?? -9999)
const watch = (p: Page, ms: number) => p.evaluate(async (ms) => {
  const out: Array<Record<string, any>> = []; const start = performance.now()
  while (performance.now() - start < ms) {
    out.push({ t: Math.round(performance.now() - start), rows: Object.fromEntries([...document.querySelectorAll('.thing')].map((r) => [(r.querySelector('strong') as HTMLElement).innerText, Math.round(r.getBoundingClientRect().top)])), lines: [...document.querySelectorAll('.thing.leaving')].map((r) => Number(new DOMMatrix(getComputedStyle(r, '::after').transform).a.toFixed(2))) })
    await new Promise((d) => setTimeout(d, 60))
  }
  return out
}, ms)
const tap = async (x: number, y: number) => page.touchscreen.tap(x, y)

await step('at home', async () => {
  await go(page, at); await untilStill(page)
  const r = (await row('Apples').boundingBox())!
  const what = async (x: number) => page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('button,a,[role=checkbox]')?.getAttribute('class') ?? 'none', [r.x + x, r.y + r.height / 2])
  const zones = []; for (let x = 2; x < r.width; x += 4) zones.push(await what(x))
  const last_ring = zones.lastIndexOf(zones[4]!) * 4 + 2
  console.info('home zones', [...new Set(zones)], 'ring reaches', last_ring, 'of', r.width)
  await tap(r.x + 120, r.y + 20); await page.getByRole('heading', { level: 2, name: 'Apples', exact: true }).waitFor(); ok(true, 'a tap on the name opens it')
  await page.waitForTimeout(700); await page.goBack(); await untilStill(page)
  await tap(r.x + 30, r.y + 30); await page.waitForTimeout(300)
  ok(await row('Apples').evaluate((e) => e.classList.contains('ticked') || e.querySelector('[aria-checked=true]') !== null), 'a tap on the ring ticks it')
  const seen = await watch(page, 5200)
  const first = seen[0]!.rows; const moved = seen.find((s) => Object.keys(first).some((k) => s.rows[k] !== first[k]))
  console.info('rows moved after', moved?.t, 'ms; line at', seen.filter((_, i) => i % 12 === 0).map((s) => [s.t, ...s.lines]))
}, page)
await step('store', async () => {
  await untilStill(page); await page.getByRole('button', { name: 'Shop', exact: true }).filter({ visible: true }).first().click(); await page.locator('.list-head.is-green').waitFor(); await untilStill(page)
  await page.locator('.shopping-hint button').click(); await untilStill(page)
  const pill = row('Dill').locator('.next-time'); const before = await pill.boundingBox(); const rowBefore = await row('Dill').boundingBox()
  await pill.click(); await page.waitForTimeout(300)
  const after = await row('Dill').locator('.next-time').boundingBox()
  ok(JSON.stringify(before) === JSON.stringify(after), 'Undo stands where Next time stood', [before, after]); ok((before?.width ?? 0) >= 48 && (before?.height ?? 0) >= 48, 'at least 48 px')
  ok(rowBefore?.height === (await row('Dill').boundingBox())?.height, 'the row keeps its height')
  await page.waitForTimeout(2500)
  await tap(330, 700).catch(() => 0)
  const s = await watch(page, 300); console.info('line after a touch elsewhere', s.map((x) => x.lines))
  await page.waitForTimeout(6000); await untilStill(page)
}, page)
await step('others add', async () => {
  await page.evaluate(() => scrollTo(0, 260)); await page.waitForTimeout(700)
  const seen = watch(page, 4500); await page.waitForTimeout(300)
  await add(['Zucchini one', 'Zucchini two', 'Zucchini three'])
  const all_seen = await seen
  const inView = Object.entries(all_seen[0]!.rows).filter(([, y]) => (y as number) > 0 && (y as number) < 760).map(([k]) => k)
  const jumps = inView.filter((k) => all_seen.some((s) => s.rows[k] !== all_seen[0]!.rows[k]))
  ok(jumps.length === 0, 'rows in view stay when three things come above', { inView, jumps })
  const show = await page.locator('.show-added').boundingBox(); ok((show?.height ?? 0) >= 44 && (show?.width ?? 0) >= 44, 'Show is big enough', show)
  const sent = await page.locator('.sent-now').boundingBox(); const bar = await page.evaluate(() => [...document.querySelectorAll('.at-bottom, .list-bar, footer')].map((e) => e.className)); console.info(sent, bar)
  const sh = (await page.locator('.show-added').boundingBox())!; const ticked = async () => (await all()).filter((i: any) => i.ticked !== null && i.ticked !== undefined && i.ticked !== false).length; const n0 = JSON.stringify((await all()).map((i: any) => i.touches.length)); await tap(sh.x + 20, sh.y + 20); for (const gap of [120, 130, 150]) { await page.waitForTimeout(gap); await tap(sh.x + 20, sh.y + 20) }; await page.waitForTimeout(500); ok(JSON.stringify((await all()).map((i: any) => i.touches.length)) === n0, 'more taps where Show was do nothing for half a second'); void ticked
  const y0 = await top('Zucchini one'); console.info('Zucchini at', y0, 'scroll', await page.evaluate(() => scrollY))
    await page.waitForTimeout(900); await tap(100, (await top('Zucchini one')) + 30); await page.waitForTimeout(300); ok((await row('Zucchini one').locator('[aria-checked=true]').count()) === 1, 'a tap later ticks it')
  ok((await page.locator('.sent-now').count()) === 0, 'the message is gone')
}, page)
await step('a tap where the message comes', async () => {
  await untilStill(page); await page.waitForTimeout(4500)
  await add(['Later thing']); await page.locator('.sent-now').waitFor({ timeout: 10000 })
  const b = (await page.locator('.show-added').boundingBox())!; const y = await page.evaluate(() => scrollY)
  await tap(b.x + 20, b.y + 20); await page.waitForTimeout(250)
  ok((await page.locator('.sent-now').count()) === 1 && (await page.evaluate(() => scrollY)) === y, 'a tap just as the message comes does nothing')
  await answerOf(olle, 'POST', `/api/lists/${weekly}/items/${await id('Later thing')}/remove`, {}); await page.locator('.sent-now').waitFor({ state: 'detached', timeout: 8000 }); ok(true, 'the message goes when the thing is removed')
  await add(['Third thing', 'Fourth thing']); await page.locator('.sent-now').waitFor()
  await answerOf(olle, 'POST', `/api/lists/${weekly}/items/${await id('Third thing')}/tick`, {}); await page.waitForTimeout(1200)
  console.info('one of two ticked by Olle:', await page.locator('.sent-now').innerText())
  await page.locator('.sent-now .round').click({ delay: 20 }); await page.waitForTimeout(800); ok((await page.locator('.sent-now').count()) === 0, 'closing it works')
  await add(['Fourth thing']); await page.waitForTimeout(1500); console.info('the same thing added again:', await page.locator('.sent-now').count())
}, page)
await step('sticky', async () => {
  await untilStill(page)
  await page.evaluate(() => scrollTo(0, 500)); await page.waitForTimeout(700)
  const heads = await page.locator('.part-of-store').evaluateAll((a) => a.map((e) => [e.textContent, Math.round(e.getBoundingClientRect().top), Math.round(e.getBoundingClientRect().height)]))
  console.info(heads)
  const under = await page.evaluate(() => [4, 12, 20, 26].map((y) => [100, 340].map((x) => document.elementFromPoint(x, y)?.closest('button,a')?.className ?? document.elementFromPoint(x, y)?.tagName)))
  console.info('under the heading a tap meets', under)
  const more: string[] = []
  for (let i = 0; i < 25; i += 1) { await page.keyboard.press('Shift+Tab'); const box = await page.evaluate(() => { const e = document.activeElement!; const b = e.getBoundingClientRect(); const head = [...document.querySelectorAll('.part-of-store')].map((h) => h.getBoundingClientRect()).find((h) => h.top <= 1 && h.bottom > 0); return [e.className, Math.round(b.top), Math.round(head?.bottom ?? 0), b.top < (head?.bottom ?? 0) - 1 && b.top > -500 && e.closest('.thing') !== null] }); if (box[3] === true) more.push(JSON.stringify(box)) }
  ok(more.length === 0, 'focus is never hidden by a heading', more)
  await shot(page, 'focus-heading')
}, page)
await browser.close(); stopAll(); console.info(failures.length, 'failed'); process.exit(0)
