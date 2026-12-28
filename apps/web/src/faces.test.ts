import type { Author } from '@grotti/shared'

import { expect, it } from 'vitest'

import { pngOf } from '../../backend/src/testing/pictures.ts'
import { squareIn } from './account/picture-file.ts'
import { emptyCopy } from './copy/copy.ts'
import { facesIn, pictureOf } from './faces.ts'
import { openBrowser, openTimedHouse } from './testing/browsers.ts'

const by = (account_id: string | null): Author => ({
  id: 'author',
  name: 'Elin Ek',
  kind: account_id === null ? 'app' : 'person',
  account_id,
  through: null,
})

const png = (width: number) => pngOf(width).toString('base64')

it('knows what everyone who does something looks like, also after they change it', async () => {
  const house = openTimedHouse()
  const { ask, elin, maja } = house
  const majas = openBrowser(house, maja)
  await majas.catchUp()
  const seen = () => pictureOf(facesIn(majas.store.now()), by(elin.id))
  expect(seen()).toBeUndefined()

  const { picture } = await ask(elin, 'set_picture', { image: png(256) })
  await majas.catchUp()
  expect(seen()).toBe(picture)
  expect(pictureOf(facesIn(majas.store.now()), by(null))).toBeUndefined()
  expect(pictureOf(facesIn(majas.store.now()), by(maja.id))).toBeUndefined()

  await ask(elin, 'choose_picture', { from: 'letter' })
  await majas.catchUp()
  expect(seen()).toBeUndefined()
})

it('nobody has a picture in an empty copy', () => {
  expect(pictureOf(facesIn(emptyCopy), by('elin'))).toBeUndefined()
})

it('takes the middle of a picture', () => {
  expect(squareIn({ width: 400, height: 300 })).toEqual({ x: 50, y: 0, side: 300 })
  expect(squareIn({ width: 300, height: 500 })).toEqual({ x: 0, y: 100, side: 300 })
})
