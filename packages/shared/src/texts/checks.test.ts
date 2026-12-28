import { describe, expect, it } from 'vitest'

import { langs, languages } from '../generated/languages.ts'
import { mixedUpUnits } from '../unit-words.ts'
import { checkLanguage, withMissing } from './checks.ts'

const TAKEN = new Set(
  'abstract as assert boolean break byte case catch char class const continue default do double else enum extends false final finally float for fun goto if implements import in instanceof int interface is long native new null object package private protected public return short static strictfp super switch synchronized this throw throws transient true try typealias typeof val var void volatile when while'.split(
    ' ',
  ),
)

describe('the languages', () => {
  it.each(langs)('has nothing wrong in %s.json', (lang) => {
    expect(checkLanguage(lang, languages[lang], languages.en).wrong).toEqual([])
  })

  it.each(['en', 'sv'] as const)('has every text in %s.json', (lang) => {
    expect(checkLanguage(lang, languages[lang], languages.en).missing).toEqual([])
  })

  it('has every text under a name of its own, which both apps can use', () => {
    const keys = Object.values(languages.en).flatMap((texts) => Object.keys(texts))

    expect(keys.length).toBeGreaterThan(1000)
    expect(keys.filter((key, at) => keys.indexOf(key) !== at)).toEqual([])
    expect(keys.filter((key) => !/^[a-z][a-z0-9_]*$/.test(key) || TAKEN.has(key))).toEqual([])
  })

  it.each(langs)('has no word for a unit in %s.json that means another one', (lang) => {
    expect(mixedUpUnits(languages[lang], Object.values(languages))).toEqual([])
  })
})

const english = {
  language: { language_name: 'English' },
  lists: {
    left_of: '{left} left on {list}',
    things: '{count, plural, one {# thing} other {# things}}',
    saved: 'Saved',
    shared: '{count, plural, one {The list {name}} other {# lists, also {name}}}',
  },
}
const inPolish = (lists: Record<string, string>) =>
  checkLanguage('pl', { language: { language_name: 'Polski' }, lists }, english)
const things = '{count, plural, one {# rzecz} few {# rzeczy} many {# rzeczy} other {# rzeczy}}'
const shared =
  '{count, plural, one {Lista {name}} few {# listy, też {name}} many {# list, też {name}} other {# listy, też {name}}}'

describe('checking a language', () => {
  it('is satisfied with one that has everything', () => {
    expect(inPolish({ left_of: 'Na {list}: {left}', things, saved: 'Zapisano', shared })).toEqual({
      wrong: [],
      missing: [],
    })
  })

  it('tells what is missing, also a form of a plural, and does not call that wrong', () => {
    const { wrong, missing } = inPolish({
      left_of: '',
      things: '{count, plural, one {# rzecz} other {# rzeczy}}',
    })

    expect(missing).toEqual(['left_of', 'things (few)', 'things (many)', 'saved', 'shared'])
    expect(wrong).toEqual([])
  })

  it('lets a language do without a plural', () => {
    const areas = { language: { language_name: '日本語' }, lists: { things: '{count}個' } }

    expect(checkLanguage('ja', areas, english).wrong).toEqual([])
  })

  it.each([
    [{ left_of: '{left} na {lista}' }, ['left_of has {lista}', 'left_of leaves out {list}']],
    [{ left_of: '{left na {list}' }, ['left_of has a { or }']],
    [{ things: '{count, plural, one {rzecz} two {# rzeczy} other {# rzeczy}}' }, ['things has the form two']],
    [{ saved: "Zapisano' " }, ['saved starts or ends', 'saved has a straight']],
    [{ left_of: '{left, plural, other {# na {list}}}' }, ['left_of has a plural for {left}']],
    [
      { shared: '{count, plural, one {Lista {name}} few {# listy} many {# list} other {# listy {name}}}' },
      ['shared leaves out {name} in the form few', 'shared leaves out {name} in the form many'],
    ],
    [
      { shared: '{count, plural, one {Lista {name}} other {Listy {name}}}' },
      ['shared leaves out {count} in the form other'],
    ],
    [{ gone: 'Nie ma' }, ['lists.gone is not in en.json']],
  ])('finds what is wrong in %o', (lists, wrong) => {
    const found = inPolish(lists).wrong

    expect(found).toHaveLength(wrong.length)
    expect(found.map((one, at) => one.startsWith(wrong[at] ?? '?'))).toEqual(wrong.map(() => true))
  })

  it('wants the name of the language, and a tag that others know', () => {
    expect(checkLanguage('de', {}, english).wrong).toEqual(['language_name has to be there'])
    expect(checkLanguage('pt_BR', {}, english).wrong).toHaveLength(1)
    expect(checkLanguage('pt-br', {}, english).wrong).toHaveLength(1)
  })

  it('makes a file to fill in, in the order of the English one', () => {
    expect(withMissing({ lists: { saved: 'Zapisano', gone: 'Nie ma' } }, english)).toEqual({
      language: { language_name: '' },
      lists: { left_of: '', things: '', saved: 'Zapisano', shared: '' },
    })
  })
})

describe('checking the units of a language', () => {
  const mixedUp = (units: Record<string, string>, written: Record<string, string> = {}) => {
    const german = { units, written }

    return mixedUpUnits(german, [languages.sv, languages.en, german])
  }

  it('finds one word for two units', () => {
    const unit_box = '{count, plural, one {Packung} other {Packungen}}'

    expect(mixedUp({ unit_packet: 'Packung', unit_box })).toEqual([
      'unit_box has Packung, which already means packet',
    ])
  })

  it('finds a word that means something else in another language', () => {
    expect(mixedUp({ unit_tube: 'Pack' }, { written_can: 'Dose, Box' })).toEqual([
      'written_can has Box, which already means box',
      'unit_tube has Pack, which already means packet',
    ])
  })

  it('lets two units that are as much share a word', () => {
    expect(mixedUp({ unit_tsk: 'TL', unit_tsp: 'TL', unit_krm: 'ml' })).toEqual([])
    expect(mixedUp({ unit_tsk: 'TL', unit_msk: 'TL' })).toHaveLength(1)
  })
})
