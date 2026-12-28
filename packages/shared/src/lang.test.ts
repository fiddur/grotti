import { describe, expect, it } from 'vitest'

import { pickLang } from './lang.ts'

describe('pickLang', () => {
  it('takes the first language that Grotti speaks', () => {
    expect(pickLang(['tlh-US', 'sv-SE', 'en'])).toBe('sv')
    expect(pickLang(['en-GB', 'sv'])).toBe('en')
  })

  it('reads the tag whatever its case', () => {
    expect(pickLang(['SV-fi'])).toBe('sv')
  })

  it('falls back to English', () => {
    expect(pickLang(['tlh'])).toBe('en')
    expect(pickLang([])).toBe('en')
  })
})
