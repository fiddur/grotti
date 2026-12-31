import type { Say } from '@grotti/shared'

import { emojiWritten, suggestedEmojis } from '@grotti/shared'
import { useId } from 'preact/hooks'

export const EmojiChoice = ({
  say,
  emoji,
  onChosen,
}: {
  say: Say
  emoji: string | null
  onChosen: (emoji: string | null) => void
}) => {
  const id = useId()
  const other = emoji === null || suggestedEmojis.includes(emoji) ? null : emoji

  return (
    <div class="field">
      <span class="as-label" id={id}>
        {say('emoji')}
      </span>
      <div class="emoji-choices" role="group" aria-labelledby={id} aria-describedby={`${id}-hint`}>
        <button type="button" class="none" aria-pressed={emoji === null} onClick={() => onChosen(null)}>
          {say('no_emoji')}
        </button>
        {suggestedEmojis.map((one) => (
          <button key={one} type="button" aria-pressed={emoji === one} onClick={() => onChosen(one)}>
            {one}
          </button>
        ))}
      </div>
      <label class="other-emoji">
        {say('other_emoji')}
        <input
          value={other ?? ''}
          maxLength={80}
          autocomplete="off"
          onInput={({ currentTarget }) => {
            const written = emojiWritten(currentTarget.value, other)
            currentTarget.value = written ?? ''
            if (written !== other) onChosen(written)
          }}
        />
      </label>
      <p class="hint" id={`${id}-hint`}>
        {say('emoji_text')}
      </p>
    </div>
  )
}
