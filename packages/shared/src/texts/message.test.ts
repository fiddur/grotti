import { describe, expect, it } from 'vitest'

import { readMessage, writeMessage } from './message.ts'

const inEnglish = (count: number) => new Intl.PluralRules('en').select(count)
const inPolish = (count: number) => new Intl.PluralRules('pl').select(count)

describe('a text with something to fill in', () => {
  it('gets what belongs there, as many times as it is asked for', () => {
    const text = '{name} and {other}, but mostly {name}'

    expect(writeMessage(text, { name: 'Elin', other: 'Maja' }, inEnglish)).toBe(
      'Elin and Maja, but mostly Elin',
    )
  })

  it('leaves what it gets as it is', () => {
    expect(writeMessage('On {list}', { list: '{name} #1' }, inEnglish)).toBe('On {name} #1')
  })

  it('shows the name of what is missing', () => {
    expect(writeMessage('On {list}', {}, inEnglish)).toBe('On {list}')
  })
})

describe('a text about a number', () => {
  const text = 'On {list}: {count, plural, one {# thing} other {# things}}.'

  it('goes by the number', () => {
    expect(writeMessage(text, { list: 'Friday', count: 1 }, inEnglish)).toBe('On Friday: 1 thing.')
    expect(writeMessage(text, { list: 'Friday', count: 0 }, inEnglish)).toBe('On Friday: 0 things.')
  })

  it('has as many forms as the language needs', () => {
    const things = '{count, plural, one {# rzecz} few {# rzeczy} many {# rzeczy na {list}} other {# rzeczy}}'

    expect([1, 3, 5].map((count) => writeMessage(things, { count, list: 'liście' }, inPolish))).toEqual([
      '1 rzecz',
      '3 rzeczy',
      '5 rzeczy na liście',
    ])
  })

  it('takes the last form when the one it needs is missing', () => {
    expect(writeMessage('{count, plural, one {# rzecz} other {# rzeczy}}', { count: 3 }, inPolish)).toBe(
      '3 rzeczy',
    )
  })

  it('may be written on several lines', () => {
    expect(
      writeMessage('{ count, plural,\n  one {# thing}\n  other {# things}\n}', { count: 2 }, inEnglish),
    ).toBe('2 things')
  })

  it('keeps a number sign that is not about it', () => {
    expect(writeMessage('{name} is #1', { name: 'Grotti' }, inEnglish)).toBe('Grotti is #1')
  })
})

describe('a text that is written wrong', () => {
  it.each([
    'Add {name',
    'Add name}',
    'Add {the name}',
    'Add {}',
    '{count, plural, one {# thing}}',
    '{count, plural, one {# thing} other {# things}',
    '{count, plural, one {# thing} one {# thing} other {# things}}',
    '{count, plural, single {# thing} other {# things}}',
    '{count, plural, =1 {one thing} other {# things}}',
    '{count, plural, other {{all, plural, other {#}}}}',
    '{who, select, other {them}}',
  ])('is not read: %s', (text) => {
    expect(readMessage(text)).toBeUndefined()
    expect(writeMessage(text, { name: 'milk', count: 1 }, inEnglish)).toBe(text)
  })
})
