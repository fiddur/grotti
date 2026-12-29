import type { Page } from 'playwright-core'

import path from 'node:path'

type Ok = (held: boolean, what: string) => void

const file = path.join(import.meta.dirname, '..', 'apps', 'web', 'public', 'icon-512.png')

const isDrawn = (page: Page, where: string) =>
  page.waitForFunction((wanted) => {
    const picture = document.querySelector(`${wanted} img`)

    return picture instanceof HTMLImageElement && picture.naturalWidth === 256
  }, where)

export const choosePicture = async (ok: Ok, page: Page) => {
  await page.goto('/account')
  const chosen = page.getByLabel('Choose a picture', { exact: true }).and(page.locator('input'))
  const remove = page.getByRole('button', { name: 'Remove the picture', exact: true })
  await chosen.setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nothing') })
  await page.getByText('That file can’t be used as a picture. Try another one.').waitFor()
  await chosen.setInputFiles(file)
  await isDrawn(page, '.own-picture')
  await remove.click()
  await page.locator('.own-picture img').waitFor({ state: 'detached' })
  ok(await remove.isDisabled(), 'a picture can be chosen and removed')

  await chosen.setInputFiles(file)
  await isDrawn(page, '.own-picture')
  await page.goto('/')
  await isDrawn(page, 'main .avatar')
  await page.context().setOffline(true)
  await page.goto('/')
  await isDrawn(page, 'main .avatar')
  ok(true, 'the picture is shown on the lists, also without a connection')

  const pictures = '**/api/pictures/*'
  await page.context().route(pictures, (route) => route.abort('internetdisconnected'))
  await page.goto('/')
  await page.locator('main .avatar').first().waitFor()
  await page.locator('main .avatar img').first().waitFor({ state: 'detached' })
  await page.context().unroute(pictures)
  await page.context().setOffline(false)
  await isDrawn(page, 'main .avatar')
  ok(true, 'a picture that could not be fetched comes when the connection is back')
}
