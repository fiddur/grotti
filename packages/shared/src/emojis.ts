const REGION = '[\\u{1F1E6}-\\u{1F1FF}]'
const PICTURE =
  '[\\u00A9\\u00AE\\u203C\\u2049\\u2122\\u2139\\u2194-\\u21AA\\u231A-\\u23FF\\u24C2\\u25AA-\\u25FE\\u2600-\\u27BF\\u2934\\u2935\\u2B05-\\u2B55\\u3030\\u303D\\u3297\\u3299\\u{1F000}-\\u{1F1E5}\\u{1F200}-\\u{1FAFF}]'
const DRESSED = `${PICTURE}[\\u{1F3FB}-\\u{1F3FF}]?\\uFE0F?[\\u{E0020}-\\u{E007F}]*`
const EMOJI = `${REGION}${REGION}|[0-9#*]\\uFE0F?\\u20E3|${DRESSED}(?:\\u200D${DRESSED})*`

const emojis = new RegExp(EMOJI, 'gu')

export const suggestedEmojis: readonly string[] = [
  '❗',
  '⏰',
  '👀',
  '🍀',
  '❓',
  '⭐',
  '❤️',
  '💰',
  '🎉',
  '🎁',
  '🍽️',
  '🌱',
  '❄️',
  '👶',
  '🐶',
  '🐱',
]

export const emojiWritten = (text: string, before: string | null): string | null => {
  const all = [...(text.match(emojis) ?? [])]

  return all.findLast((emoji) => emoji !== before) ?? all[0] ?? null
}

export const isEmoji = (text: string): boolean => emojiWritten(text, null) === text
