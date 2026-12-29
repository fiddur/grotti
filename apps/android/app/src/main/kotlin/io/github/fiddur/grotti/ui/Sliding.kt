package io.github.fiddur.grotti.ui

import android.os.SystemClock
import androidx.compose.animation.AnimatedContentScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.unit.dp
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import io.github.fiddur.grotti.core.JUST_NOW

private const val SLIDE = 300

/** A page that slides, and where it is, so that what is on it can tell its own moves from those of the whole page. */
class Sliding {
    var at: LayoutCoordinates? = null
}

val LocalSliding = compositionLocalOf<Sliding?> { null }

private class Slides {
    var moving = 0
    var movedAt = 0L

    fun isMoving() = moving > 0 && SystemClock.elapsedRealtime() - movedAt < JUST_NOW
}

private val LocalSlides = compositionLocalOf { Slides() }

/**
 * A page comes in from the right on top of the one it was opened from, and goes back there. When someone swipes, it follows
 * the finger, to the right from either edge, since that is where the arrow at the top sends it. The page under it stands
 * still. A finger that comes down meanwhile does nothing.
 */
@Composable
fun SlidingPages(navigation: NavHostController, start: Any, pages: NavGraphBuilder.() -> Unit) {
    val slides = remember { Slides() }

    CompositionLocalProvider(LocalSlides provides slides) {
        NavHost(
            navigation,
            startDestination = start,
            modifier = Modifier.watchingTouches(slides) { event ->
                if (event.type == PointerEventType.Press && slides.isMoving()) event.changes.forEach { it.consume() }
            },
            enterTransition = { slideInHorizontally(tween(SLIDE)) { it } },
            exitTransition = { ExitTransition.KeepUntilTransitionsFinished },
            popEnterTransition = { EnterTransition.None },
            popExitTransition = { slideOutHorizontally(tween(SLIDE)) { it } },
            predictivePopEnterTransition = { EnterTransition.None },
            predictivePopExitTransition = { slideOutHorizontally(tween(SLIDE, easing = LinearEasing)) { it } },
            builder = pages,
        )
    }
}

/** Every page is made with this, since it has to cover the one under it. */
inline fun <reified Route : Any> NavGraphBuilder.page(
    noinline content: @Composable AnimatedContentScope.(NavBackStackEntry) -> Unit,
) = composable<Route> { Covering { content(it) } }

@Composable
fun AnimatedContentScope.Covering(content: @Composable () -> Unit) {
    val slides = LocalSlides.current
    val sliding = remember { Sliding() }
    val isMoving = transition.currentState != transition.targetState
    val edge = colors.line

    DisposableEffect(isMoving) {
        if (isMoving) {
            slides.moving++
            slides.movedAt = SystemClock.elapsedRealtime()
        }
        onDispose { if (isMoving) slides.moving-- }
    }

    CompositionLocalProvider(LocalSliding provides sliding) {
        Box(
            Modifier
                .fillMaxSize()
                .onPlaced { sliding.at = it }
                .onGloballyPositioned { slides.movedAt = SystemClock.elapsedRealtime() }
                .drawBehind { drawRect(edge, Offset(-1.dp.toPx(), 0f), Size(1.dp.toPx(), size.height)) }
                .background(colors.page),
        ) { content() }
    }
}
