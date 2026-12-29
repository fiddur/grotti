package io.github.fiddur.grotti.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import io.github.fiddur.grotti.R

/** The colors of the web app, by the same names as in its app.css. */
@Immutable
data class Colors(
    val page: Color,
    val surface: Color,
    val sunken: Color,
    val text: Color,
    val textSoft: Color,
    val placeholder: Color,
    val line: Color,
    val fieldBorder: Color,
    val control: Color,
    val controlOn: Color,
    val dial: Color,
    val link: Color,
    val chip: Color,
    val highlight: Color,
    val warningText: Color,
    val danger: Color,
    val bar: Color,
    val barText: Color,
    val barTextSoft: Color,
    val barLine: Color,
    val people: List<Color> = listOf(
        Color(0xFF27607F),
        Color(0xFF94420E),
        Color(0xFF5B479B),
        Color(0xFF8A2F5C),
        Color(0xFF5A6118),
    ),
    val onPerson: Color = Color(0xFFFFFFFF),
    val accent: Color = Color(0xFFEFA738),
    val onAccent: Color = Color(0xFF15241D),
)

private val light = Colors(
    page = Color(0xFFEAF0E7),
    surface = Color(0xFFFFFFFF),
    sunken = Color(0xFFDDE6D9),
    text = Color(0xFF15241D),
    textSoft = Color(0xFF435349),
    placeholder = Color(0xFF55645B),
    line = Color(0xFFCAD5C7),
    fieldBorder = Color(0xFF8A9794),
    control = Color(0xFF6E8075),
    controlOn = Color(0xFF1F4D3A),
    dial = Color(0xFFCAD5C7),
    link = Color(0xFF1F5C45),
    chip = Color(0xFFD9E8DD),
    highlight = Color(0xFFFCEBCB),
    warningText = Color(0xFF8A3B0A),
    danger = Color(0xFF8A3B0A),
    bar = Color(0xFF1F4D3A),
    barText = Color(0xFFF3F7F0),
    barTextSoft = Color(0xFFB9CFC3),
    barLine = Color(0xFF3A6654),
)

private val dark = Colors(
    page = Color(0xFF101A15),
    surface = Color(0xFF1B2822),
    sunken = Color(0xFF0A110E),
    text = Color(0xFFEAF1E7),
    textSoft = Color(0xFFB4C2B8),
    placeholder = Color(0xFF9DADA2),
    line = Color(0xFF33443B),
    fieldBorder = Color(0xFF74867B),
    control = Color(0xFF8FA096),
    controlOn = Color(0xFF3F8765),
    dial = Color(0xFF3A4D43),
    link = Color(0xFF8CCBAA),
    chip = Color(0xFF2A4639),
    highlight = Color(0xFF4A3813),
    warningText = Color(0xFFF3B27A),
    danger = Color(0xFFA4501C),
    bar = Color(0xFF14291F),
    barText = Color(0xFFF3F7F0),
    barTextSoft = Color(0xFFA9C0B3),
    barLine = Color(0xFF2C4A3D),
)

private val LocalColors = staticCompositionLocalOf { light }

val colors: Colors
    @Composable get() = LocalColors.current

private val figtree = FontFamily(
    Font(R.font.figtree_regular, FontWeight.Normal),
    Font(R.font.figtree_medium, FontWeight.Medium),
    Font(R.font.figtree_semibold, FontWeight.SemiBold),
    Font(R.font.figtree_bold, FontWeight.Bold),
)

private val gabarito = FontFamily(Font(R.font.gabarito_bold, FontWeight.Bold))

object Type {
    val body = TextStyle(fontFamily = figtree, fontSize = 16.sp, lineHeight = 22.sp)
    val strong = body.copy(fontWeight = FontWeight.SemiBold)
    val small = body.copy(fontSize = 14.sp, lineHeight = 20.sp)
    val tab = body.copy(fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.Medium)
    val display = TextStyle(
        fontFamily = gabarito,
        fontWeight = FontWeight.Bold,
        fontSize = 34.sp,
        lineHeight = 37.sp,
        letterSpacing = (-0.02).em,
    )
    val title = display.copy(fontSize = 28.sp, lineHeight = 31.sp, letterSpacing = (-0.01).em)
    val heading = title.copy(fontSize = 20.sp, lineHeight = 24.sp)
    val group = body.copy(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Bold)
    val dial = body.copy(fontSize = 14.sp, lineHeight = 14.sp, fontWeight = FontWeight.Bold)
    val button = display.copy(fontSize = 18.sp, lineHeight = 22.sp, letterSpacing = 0.em)
}

@Composable
fun GrottiTheme(content: @Composable () -> Unit) {
    val chosen = if (isSystemInDarkTheme()) dark else light
    val scheme = (if (isSystemInDarkTheme()) darkColorScheme() else lightColorScheme()).copy(
        primary = chosen.controlOn,
        onPrimary = Color.White,
        background = chosen.page,
        onBackground = chosen.text,
        surface = chosen.surface,
        onSurface = chosen.text,
        onSurfaceVariant = chosen.textSoft,
        outline = chosen.fieldBorder,
        outlineVariant = chosen.line,
        error = chosen.warningText,
    )

    MaterialTheme(colorScheme = scheme, typography = Typography(bodyLarge = Type.body, bodySmall = Type.tab)) {
        CompositionLocalProvider(
            LocalColors provides chosen,
            LocalContentColor provides chosen.text,
            LocalTextStyle provides Type.body,
            content = content,
        )
    }
}
