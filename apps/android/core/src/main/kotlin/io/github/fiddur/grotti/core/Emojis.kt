package io.github.fiddur.grotti.core

private const val REGION = "[\\x{1F1E6}-\\x{1F1FF}]"
private const val PICTURE =
    "[\\u00A9\\u00AE\\u203C\\u2049\\u2122\\u2139\\u2194-\\u21AA\\u231A-\\u23FF\\u24C2\\u25AA-\\u25FE\\u2600-\\u27BF\\u2934\\u2935" +
        "\\u2B05-\\u2B55\\u3030\\u303D\\u3297\\u3299\\x{1F000}-\\x{1F1E5}\\x{1F200}-\\x{1FAFF}]"
private const val DRESSED = "$PICTURE[\\x{1F3FB}-\\x{1F3FF}]?\\uFE0F?[\\x{E0020}-\\x{E007F}]*"

private val emojis = Regex("$REGION$REGION|[0-9#*]\\uFE0F?\\u20E3|$DRESSED(?:\\u200D$DRESSED)*")

/** What a label can have with one press. The web has the same in packages/shared/src/emojis.ts. */
val SUGGESTED_EMOJIS = listOf("❗", "⏰", "👀", "🍀", "❓", "⭐", "❤️", "💰", "🎉", "🎁", "🍽️", "🌱", "❄️", "👶", "🐶", "🐱")

/** The emoji that somebody has written, where [before] was. Without one before it is the last, and what stands around it is left out. */
fun emojiWritten(text: String, before: String?): String? {
    val all = emojis.findAll(text).map { it.value }.toList()

    return all.findLast { it != before } ?: all.firstOrNull()
}
