import { describe, expect, it } from 'vitest'

import { buildApp } from '../app.ts'
import { picture } from '../db/schema.ts'
import { openBrowser } from '../testing/browser.ts'
import { openHouse } from '../testing/house.ts'
import { makeApp } from '../testing/people.ts'
import { jpegOf, pngOf } from '../testing/pictures.ts'
import { pictureKind } from './picture-kind.ts'
import { forgetGooglePicture, saveGooglePicture } from './pictures.ts'

const base64 = (content: Buffer) => content.toString('base64')

const opened = () => {
  const house = openHouse()
  const { ask, db, elin, maja, nils, household_id, list_id, deps } = house
  const doing = { by: null, at: deps.now().toISOString() }

  return {
    ...house,
    give: (content: Buffer, who = elin) => ask(who, 'set_picture', { image: base64(content) }),
    google: (content: Buffer) => saveGooglePicture(db, elin.id, { type: 'image/png', content }, doing),
    noGoogle: () => forgetGooglePicture(db, elin.id, doing),
    seenByAll: async () => {
      const { members } = await ask(maja, 'get_household', { household_id })
      const { list } = await ask(nils, 'get_list', { list_id })
      const { households } = await ask(maja, 'list_households', {})
      const elins = (people: { id: string; picture?: string | undefined }[]) =>
        people.find(({ id }) => id === elin.id)?.picture

      return [
        elins(members.map(({ person }) => person)),
        elins(list.people),
        elins(households[0]?.people ?? []),
        list.made_by?.picture,
      ]
    },
  }
}

describe('what kind of picture it is', () => {
  it('reads the size of a PNG and a JPEG', () => {
    expect(pictureKind(pngOf(256, 128))).toEqual({ type: 'image/png', width: 256, height: 128 })
    expect(pictureKind(jpegOf(300, 200))).toEqual({ type: 'image/jpeg', width: 300, height: 200 })
  })

  it('takes nothing else', () => {
    const others = [
      Buffer.alloc(0),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      Buffer.from('GIF89a'),
      pngOf(256).subarray(0, 20),
      jpegOf(256).subarray(0, 30),
      Buffer.from('ffd8ffda0000000000000000000000', 'hex'),
      Buffer.concat([Buffer.from('ffd8', 'hex'), Buffer.alloc(300_000, 0xff)]),
    ]

    expect(others.map(pictureKind)).toEqual(others.map(() => undefined))
  })
})

describe('the picture of a person', () => {
  it('is none until there is one', async () => {
    const { ask, elin, seenByAll } = opened()

    expect(await seenByAll()).toStrictEqual([undefined, undefined, undefined, undefined])
    const me = await ask(elin, 'get_me', {})
    expect(me.picture_from).toBe('google')
    expect(me).not.toHaveProperty('picture')
    expect(me).not.toHaveProperty('google_picture')
  })

  it('is seen by everyone who sees the person', async () => {
    const { give, seenByAll } = opened()
    const { picture: id, picture_from } = await give(pngOf(256))

    expect(picture_from).toBe('own')
    expect(id).toEqual(expect.any(String))
    expect(await seenByAll()).toEqual([id, id, id, id])
  })

  it('is seen by who runs the server and by who is invited', async () => {
    const { ask, give, sten, elin, household_id } = opened()
    const { picture: id } = await give(pngOf(256))
    const { users } = await ask(sten, 'list_users', {})
    const { token } = await ask(elin, 'create_invite', { to: 'household', household_id })

    expect(users.find((one) => one.id === elin.id)?.picture).toBe(id)
    expect((await ask(sten, 'read_invite', { token })).made_by?.picture).toBe(id)
  })

  it('tells those who see the person when it changes, and only then', async () => {
    const { ask, elin, give, changesDuring, household_id, list_id } = opened()
    const told = [
      { kind: 'household', object_id: household_id, account_id: null },
      { kind: 'list', object_id: list_id, account_id: null },
    ]

    expect(await changesDuring(() => give(pngOf(256)))).toEqual(told)
    expect(await changesDuring(() => give(pngOf(256)))).toEqual([])
    expect(await changesDuring(() => give(pngOf(128)))).toEqual(told)
    expect(await changesDuring(() => ask(elin, 'choose_picture', { from: 'letter' }))).toEqual(told)
    expect(await changesDuring(() => ask(elin, 'choose_picture', { from: 'google' }))).toEqual([])
  })

  it('is the one from Google until the person has chosen something else', async () => {
    const { ask, elin, give, google, seenByAll } = opened()
    google(pngOf(96))
    const { picture: googles, google_picture } = await ask(elin, 'get_me', {})
    expect(googles).toEqual(expect.any(String))
    expect(google_picture).toBe(googles)

    const { picture: own } = await give(pngOf(256))
    google(pngOf(95))
    expect(await seenByAll()).toEqual([own, own, own, own])

    const back = await ask(elin, 'choose_picture', { from: 'google' })
    expect(back.picture).toBe(back.google_picture)
    expect(back.picture).not.toBe(googles)

    await ask(elin, 'choose_picture', { from: 'letter' })
    google(pngOf(94))
    expect(await seenByAll()).toStrictEqual([undefined, undefined, undefined, undefined])
  })

  it('goes away with the way to sign in that it came from', async () => {
    const { db, google, noGoogle, seenByAll } = opened()
    google(pngOf(96))
    noGoogle()

    expect(await seenByAll()).toStrictEqual([undefined, undefined, undefined, undefined])
    expect(db.select().from(picture).all()).toEqual([])
  })

  it('is deleted when it is replaced, and with the account', async () => {
    const { ask, db, elin, sten, give, google } = opened()
    await give(pngOf(256))
    await give(pngOf(255))
    expect(db.select().from(picture).all()).toHaveLength(1)
    await ask(elin, 'choose_picture', { from: 'letter' })
    expect(db.select().from(picture).all()).toEqual([])

    google(pngOf(96))
    await ask(sten, 'remove_user', { account_id: elin.id })
    expect(db.select().from(picture).all()).toEqual([])
  })

  it('has to be a picture, and not too big', async () => {
    const { answerTo, elin } = opened()
    const tries = [
      Buffer.from('<svg/>'),
      pngOf(1025, 10),
      pngOf(10, 1025),
      pngOf(0, 10),
      pngOf(256, 256, 'x'.repeat(300_000)),
    ]
    for (const content of tries) {
      expect(await answerTo(elin, 'set_picture', { image: base64(content) })).toBe('bad_request')
    }
  })

  it('is only changed by the person, never by another app', async () => {
    const { answerTo, ask, deps, elin } = opened()
    const app = makeApp(deps, elin, { rights: ['lists:write', 'server:write'], lists: 'every' })

    expect(await answerTo(app, 'set_picture', { image: base64(pngOf(256)) })).toBe('not_allowed')
    expect(await answerTo(app, 'choose_picture', { from: 'letter' })).toBe('not_allowed')
    expect(await ask(app, 'get_me', {})).not.toHaveProperty('google_picture')
  })
})

describe('the address of a picture', () => {
  it('answers with the picture, which never changes', async () => {
    const { deps, give } = opened()
    const app = buildApp(deps)
    const { picture: id } = await give(jpegOf(256))
    const answer = await app.inject(`/api/pictures/${id}`)

    expect(answer.statusCode).toBe(200)
    expect(answer.headers['content-type']).toBe('image/jpeg')
    expect(answer.headers['cache-control']).toBe('private, max-age=31536000, immutable')
    expect(answer.headers['x-content-type-options']).toBe('nosniff')
    expect(answer.rawPayload.equals(jpegOf(256))).toBe(true)
  })

  it('answers nothing once the picture is no longer shown', async () => {
    const { ask, deps, elin, give, google } = opened()
    const app = buildApp(deps)
    const answerAt = async (id = '') => {
      const { status, body } = await openBrowser(app).ask('GET', `/api/pictures/${id}`)

      return status === 200 ? 'a picture' : [status, body.error]
    }
    const gone = [404, 'not_found']

    const { picture: first } = await give(pngOf(256))
    await give(pngOf(255))
    expect(await answerAt(first)).toEqual(gone)

    google(pngOf(96))
    const { picture: googles } = await ask(elin, 'choose_picture', { from: 'google' })
    expect(await answerAt(googles)).toBe('a picture')
    const { google_picture } = await give(pngOf(254))
    expect(await answerAt(googles)).toEqual(gone)
    expect(await answerAt(google_picture)).toBe('a picture')

    const { picture: again } = await ask(elin, 'choose_picture', { from: 'google' })
    expect(again).toBe(google_picture)
    await ask(elin, 'choose_picture', { from: 'letter' })
    expect(await answerAt(again)).toEqual(gone)
  })
})
