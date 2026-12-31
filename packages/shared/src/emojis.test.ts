import { describe, expect, it } from 'vitest'

import cases from '../../../amount-cases/emojis.json' with { type: 'json' }
import { emojiWritten, isEmoji, suggestedEmojis } from './emojis.ts'
import { usualEmojis } from './labels.ts'
import { EmojiCasesSchema } from './merge/testing.ts'

const { suggested, written: all } = EmojiCasesSchema.parse(cases)

describe('the cases for emojis', () => {
  it.each(all)('$about', ({ before, written, emoji }) => {
    expect(emojiWritten(written, before)).toBe(emoji)
    if (emoji !== null) expect(isEmoji(emoji)).toBe(true)
    expect(isEmoji(written)).toBe(written === emoji)
  })

  it('suggests the same ones in both apps, and the usual ones first', () => {
    expect(suggestedEmojis).toEqual(suggested)
    expect(suggested.filter((one) => !isEmoji(one))).toEqual([])
    expect(suggested).toEqual(expect.arrayContaining(Object.values(usualEmojis)))
  })
})
