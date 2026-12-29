import { expect, it } from 'vitest'

import { afterChange, afterSaid, asSent, goingFrom, textIn, toSend, typedInto } from './typed.ts'

it('shows what others write until something is typed', () => {
  expect(textIn(undefined, '2 packets')).toBe('2 packets')
  expect(toSend(undefined, '2 packets')).toBeUndefined()
})

it('keeps what is typed when the field has just been opened, and when someone else changes the amount', () => {
  const typing = typedInto(undefined, '1 packet', '2 packets')

  expect(textIn(afterChange(typing, '2 packets'), '2 packets')).toBe('1 packet')
  expect(textIn(afterChange(typing, '3 packets'), '3 packets')).toBe('1 packet')
  expect(toSend(afterChange(typing, '3 packets'), '3 packets')).toBe('1 packet')
})

it('sends what was typed once, and then follows others again', () => {
  const sent = asSent('1 packet', '2 packets')

  expect(toSend(sent, '2 packets')).toBeUndefined()
  expect(textIn(sent, '2 packets')).toBe('1 packet')
  expect(afterChange(sent, '2 packets')).toBe(sent)
  expect(afterChange(sent, '1 packet')).toBeUndefined()
})

it('sends nothing when the text is as it was before the typing, though someone else has changed it', () => {
  const back = typedInto(typedInto(undefined, '1 packet', '2 packets'), '2 packets', '3 packets')

  expect(toSend(back, '3 packets')).toBeUndefined()
  expect(toSend(typedInto(undefined, '2 packets ', '2 packets'), '3 packets')).toBeUndefined()
})

it('sends nothing when the same is written already', () => {
  expect(toSend(typedInto(undefined, ' 3 packets', '2 packets'), '3 packets')).toBeUndefined()
})

it('sends again when more is typed after something was sent', () => {
  const sent = asSent('1', '')

  expect(toSend(typedInto(sent, '12', '1'), '1')).toBe('12')
})

it('lets go of what was sent when the level becomes another, but not of what is being written', () => {
  const typing = typedInto(undefined, '0', '')

  expect(afterSaid(asSent('0', ''))).toBeUndefined()
  expect(afterSaid(typing)).toBe(typing)
  expect(afterSaid(undefined)).toBeUndefined()
})

it('tells what is on its way to be saved', () => {
  const typing = typedInto(undefined, '1 packet', '2 packets')

  expect(goingFrom(undefined, '2 packets')).toBeUndefined()
  expect(goingFrom(typing, '2 packets')).toBe('1 packet')
  expect(goingFrom(asSent('1 packet', '2 packets'), '2 packets')).toBe('1 packet')
  expect(goingFrom(typedInto(typing, '2 packets', '2 packets'), '2 packets')).toBeUndefined()
})
