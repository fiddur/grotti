import { describe, expect, it } from 'vitest'

import { sectionIn, sectionWith } from './sections.ts'

describe('sections', () => {
  it('shows a usual section in the language of whoever looks', () => {
    expect(sectionIn('sv', 'Dairy and eggs')).toBe('Mejeri och ägg')
    expect(sectionIn('en', 'mejeri och  ägg')).toBe('Dairy and eggs')
    expect(sectionIn('sv', 'Mejeri och ägg')).toBe('Mejeri och ägg')
  })

  it('leaves a name that somebody has written as it is', () => {
    expect(sectionIn('sv', 'Dairy')).toBe('Dairy')
    expect(sectionIn('en', 'Från gården')).toBe('Från gården')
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
