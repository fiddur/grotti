import { describe, expect, it } from 'vitest'

import type { Lang } from './lang.ts'

import { sectionsIn, sectionsOn, sectionWith } from './sections.ts'

const shown = (lang: Lang, ...names: string[]): string[] =>
  sectionsIn(
    lang,
    names.map((name) => ({ name })),
  ).map(({ name }) => name)

describe('sections', () => {
  it('shows a usual section in the language of whoever looks', () => {
    expect(shown('sv', 'Dairy and eggs', 'Frozen')).toEqual(['Mejeri och ägg', 'Fryst'])
    expect(shown('en', 'mejeri och  ägg')).toEqual(['Dairy and eggs'])
    expect(shown('sv', 'Mejeri och ägg')).toEqual(['Mejeri och ägg'])
  })

  it('shows them in the language of the list, when it has one', () => {
    const frozen = [{ name: 'Frozen' }]
    expect(sectionsOn({ lang: 'sv' }, frozen, 'en')).toEqual([{ name: 'Fryst' }])
    expect(sectionsOn({ lang: 'as_written' }, frozen, 'sv')).toEqual([{ name: 'Fryst' }])
    expect(sectionsOn({}, frozen, 'sv')).toEqual([{ name: 'Fryst' }])
  })

  it('leaves a name that somebody has written as it is', () => {
    expect(shown('sv', 'Dairy')).toEqual(['Dairy'])
    expect(shown('en', 'Från gården', 'FROZEN')).toEqual(['Från gården', 'FROZEN'])
  })

  it('shows a usual section that is there in two languages as both are saved', () => {
    expect(shown('sv', 'Dairy and eggs', 'Frozen', 'Mejeri och ägg')).toEqual([
      'Dairy and eggs',
      'Fryst',
      'Mejeri och ägg',
    ])
  })

  it('finds a usual section by its name in any language, and first the one that is called just that', () => {
    const [dairy, farm, mejeri] = [
      { name: 'Dairy and eggs' },
      { name: 'Från gården' },
      { name: 'Mejeri och ägg' },
    ]
    expect(sectionWith([farm, dairy], 'mejeri och ägg')).toBe(dairy)
    expect(sectionWith([dairy, mejeri], 'Mejeri och ägg')).toBe(mejeri)
    expect(sectionWith([dairy], 'från gården')).toBe(undefined)
    expect(sectionWith([dairy, farm], 'FRÅN GÅRDEN')).toBe(farm)
  })
})
