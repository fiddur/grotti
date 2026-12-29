package io.github.fiddur.grotti.ui

import android.os.SystemClock
import androidx.activity.compose.BackHandler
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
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

/** There are two [pages] for as long as one of them slides. */
private class Slides(val goBack: () -> Unit) {
    var pages by mutableIntStateOf(0)
    var movedAt = 0L

    fun isMoving() = pages > 1 && SystemClock.elapsedRealtime() - movedAt < JUST_NOW
}

private val LocalSlides = staticCompositionLocalOf<Slides> { error("A page is only shown by SlidingPages") }

/**
 * A page comes in from the right on top of the one it was opened from, and goes back there. When someone swipes, it follows
 * the finger, to the right from either edge, since that is where the arrow at the top sends it. The page under it stands
 * still. A finger that comes down meanwhile does nothing.
 */
@Composable
fun SlidingPages(navigation: NavHostController, start: Any, pages: NavGraphBuilder.() -> Unit) {
    val slides = remember(navigation) {
        Slides(goBack = { if (navigation.previousBackStackEntry != null) navigation.popBackStack() })
    }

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

/**
 * Someone who swipes while a page still slides goes back when they let go, without the page following the finger. NavHost
 * would otherwise leave the page where the slide had got to if they changed their mind.
 */
@Composable
fun Covering(content: @Composable () -> Unit) {
    val slides = LocalSlides.current
    val sliding = remember { Sliding() }
    val edge = colors.line

    DisposableEffect(slides) {
        slides.pages++
        slides.movedAt = SystemClock.elapsedRealtime()
        onDispose { slides.pages-- }
    }
    BackHandler(enabled = slides.pages > 1, onBack = slides.goBack)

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
