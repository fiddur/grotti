package io.github.fiddur.grotti.core.merge

import kotlinx.serialization.json.JsonPrimitive
import java.math.BigDecimal

/** A value that someone writes. It may be null, and where there is no NewValue at all, nothing is written. */
data class NewValue<out Value>(val value: Value)

/** The text that JSON.stringify makes, which decides between two values that were written at the same moment. */
internal fun jsonText(value: Any?): String = when (value) {
    is String -> JsonPrimitive(value).toString()
    is Double -> BigDecimal(value.toString()).stripTrailingZeros().toPlainString()
    is List<*> -> value.joinToString(",", "[", "]") { jsonText(it) }
    else -> value.toString()
}
