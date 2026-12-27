package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

private fun drawing(name: String, lines: String): ImageVector =
    ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        .addPath(
            pathData = addPathNodes(lines),
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 2f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
        .build()

/** The same drawings as in the web app's icons.tsx. */
object Icons {
    val back = drawing("back", "M19 12H5M11 6l-6 6 6 6")
    val lists = drawing(
        "lists",
        "M10 6h10M10 12h10M10 18h10" + circle(5f, 6f, 1.3f) + circle(5f, 12f, 1.3f) + circle(5f, 18f, 1.3f),
    )
    val pantry = drawing(
        "pantry",
        "M5.5 3h13a1.5 1.5 0 0 1 1.5 1.5v15a1.5 1.5 0 0 1-1.5 1.500h-13a1.5 1.5 0 0 1-1.5-1.500v-15" +
            "a1.5 1.5 0 0 1 1.5-1.500zM4 12h16M10 7.500h4M10 16.500h4",
    )
    val recipes = drawing("recipes", "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6")
    val household = drawing(
        "household",
        circle(9f, 8f, 3.5f) +
            "M2.5 20c.6-3.8 3-6 6.5-6s5.9 2.2 6.5 6M16 4.800a3.5 3.5 0 0 1 0 6.4" +
            "M18 14.500c2 .8 3.2 2.7 3.5 5.5",
    )
    val check = drawing("check", "M5 12.5l4.5 4.5L19 7.5")
    val download = drawing("download", "M12 4v11M7 10.500l5 5 5-5M5 20h14")
    val lock = drawing(
        "lock",
        "M6.5 11h11a1.5 1.5 0 0 1 1.5 1.500v6a1.5 1.5 0 0 1-1.5 1.500h-11a1.5 1.5 0 0 1-1.5-1.500v-6" +
            "a1.5 1.5 0 0 1 1.5-1.500zM8 11V8a4 4 0 0 1 8 0v3",
    )
    val scan = drawing("scan", "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16")
    val phone = drawing("phone", "M8.5 3h7a1.5 1.5 0 0 1 1.5 1.500v15a1.5 1.5 0 0 1-1.5 1.500h-7" +
        "a1.5 1.5 0 0 1-1.5-1.500v-15a1.5 1.5 0 0 1 1.5-1.500zM11 18h2")
}

private fun circle(x: Float, y: Float, radius: Float) =
    "M${x - radius} ${y}a$radius $radius 0 1 0 ${2 * radius} 0a$radius $radius 0 1 0 ${-2 * radius} 0z"

@Composable
fun Drawing(icon: ImageVector, modifier: Modifier = Modifier, label: String? = null, size: Dp = 22.dp) =
    Icon(icon, contentDescription = label, modifier = modifier.size(size))
