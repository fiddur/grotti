import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'

import { argumentsFor, usedInAndroid } from './arguments.ts'

const english = {
  lists: {
    left_of: '{left} left on {list}',
    things_on: '{count, plural, one {# thing on {list}} other {# things on {list}}}',
    saved: 'Saved',
    shared_by: 'Shared by {name}',
    web_only: '{one} and {other}',
  },
}
const used = new Set(['left_of', 'things_on', 'saved', 'shared_by'])

it('finds the texts that the Android app uses, in code and in XML', () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'grotti-'))
  writeFileSync(path.join(folder, 'One.kt'), 'stringResource(R.string.saved) + R.plurals.things_on')
  writeFileSync(path.join(folder, 'two.xml'), '<a android:label="@string/shared_by" />')
  writeFileSync(path.join(folder, 'three.txt'), 'R.string.web_only')

  expect([...usedInAndroid(folder)].toSorted()).toEqual(['saved', 'shared_by', 'things_on'])
  rmSync(folder, { recursive: true })
})

it('writes the order of what a text is given, when that is more than one thing', () => {
  expect(argumentsFor(english, used, {})).toEqual({ left_of: ['left', 'list'], things_on: ['count', 'list'] })
})

it('keeps the order that the app already gives them in', () => {
  expect(argumentsFor(english, used, { left_of: ['list', 'left'] })['left_of']).toEqual(['list', 'left'])
})

it('stops when a text is given something else than the app gives it', () => {
  expect(() => argumentsFor(english, used, { left_of: ['left', 'who'] })).toThrow('left_of')
  expect(() => argumentsFor(english, used, { saved: ['who', 'when'] })).toThrow('saved')
})

it('forgets a text that the app no longer uses', () => {
  expect(argumentsFor(english, new Set(['left_of']), { things_on: ['count', 'list'] })).toEqual({
    left_of: ['left', 'list'],
  })
})
