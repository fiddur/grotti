import { browser, failures, stopAll } from './tour-tools.ts'

const parts = (process.argv[3] ?? 'start,lists,shopping,pantry,rest,ica').split(',')
try {
  if (parts.includes('lists')) await (await import('./tour-lists.ts')).tourLists()
  if (parts.includes('shopping')) await (await import('./tour-lists.ts')).tourShopping()
  if (parts.includes('pantry')) await (await import('./tour-pantry.ts')).tourPantry()
  if (parts.includes('start')) await (await import('./tour-rest.ts')).tourStart()
  if (parts.includes('rest')) await (await import('./tour-rest.ts')).tourRest()
  if (parts.includes('ica')) await (await import('./tour-rest.ts')).tourIca()
} finally {
  await browser.close()
  stopAll()
}
console.info(`${failures.length} failed`)
for (const failure of failures) console.info(failure)
process.exit(0)
