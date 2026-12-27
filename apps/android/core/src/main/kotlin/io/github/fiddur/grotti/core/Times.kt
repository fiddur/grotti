package io.github.fiddur.grotti.core

import java.time.Instant
import java.time.OffsetDateTime

fun instantOf(time: String): Instant = OffsetDateTime.parse(time).toInstant()
