package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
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

/** What is in [filled] has no hole in it. */
private fun drawing(name: String, lines: String, width: Float = 2f, filled: String = ""): ImageVector =
    ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        .addPath(
            pathData = addPathNodes(lines),
            stroke = SolidColor(Color.Black),
            strokeLineWidth = width,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
        .addPath(addPathNodes(filled), fill = SolidColor(Color.Black))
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
    val count = drawing("count", "M3 6.5l2 2L8.5 5M3 15.500l2 2L8.500 14M12.500 7H21M12.500 16H21")
    val merge = drawing("merge", "M5 4c0 6 7 5 7 11v5M19 4c0 6-7 5-7 11M8.500 16.500L12 20l3.500-3.500")
    val check = drawing("check", "M5 12.5l4.5 4.5L19 7.5")
    val download = drawing("download", "M12 4v11M7 10.500l5 5 5-5M5 20h14")
    val lock = drawing(
        "lock",
        "M6.5 11h11a1.5 1.5 0 0 1 1.5 1.500v6a1.5 1.5 0 0 1-1.5 1.500h-11a1.5 1.5 0 0 1-1.5-1.500v-6" +
            "a1.5 1.5 0 0 1 1.5-1.500zM8 11V8a4 4 0 0 1 8 0v3",
    )
    val home = drawing("home", "M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z")
    val down = drawing("down", "M6 9l6 6 6-6")
    val plus = drawing("plus", "M12 5v14M5 12h14")
    val minus = drawing("minus", "M5 12h14")
    val cross = drawing("cross", "M6 6l12 12M18 6L6 18")
    val leave = drawing("leave", "M14 4H5v16h9M10 12h10M16.5 8.5L20 12l-3.5 3.5")
    val share = drawing(
        "share",
        circle(6f, 12f, 2.6f) + circle(17.5f, 5.5f, 2.6f) + circle(17.5f, 18.5f, 2.6f) +
            "M8.3 10.7l6.9-3.9M8.3 13.3l6.9 3.9",
    )
    val more = drawing("more", "M12 5.5h.01M12 12h.01M12 18.5h.01", width = 3.5f)
    val trash = drawing("trash", "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5")
    val comment = drawing("comment", "M4 5h16v11h-9l-4 4v-4H4z")
    val clock = drawing("clock", circle(12f, 12f, 8.5f) + "M12 7v5.3l3.3 2")
    val later = drawing(
        "later",
        "M3.5 14.5a8.3 8.3 0 0 1 15.7-1.8M20.7 7l-1.4 5.900-5.8-1.700",
        filled = circle(11.5f, 18f, 2.3f),
    )
    val cart = drawing(
        "cart",
        "M2.5 4H5l2.6 11.500h10.200L20.500 7.500H6" + circle(9f, 19.5f, 1.4f) + circle(16.5f, 19.5f, 1.4f),
    )
    val noSignal = drawing(
        "no_signal",
        "M4 4l16 16M2.5 9.5A14 14 0 0 1 7 6.6M10.5 5.6A14 14 0 0 1 21.5 9.5M5.8 13a9.3 9.3 0 0 1 4.2-2.3" +
            "M14.5 11A9.3 9.3 0 0 1 18.2 13M9 16.3a4.5 4.5 0 0 1 5-.6M12 19.5h.01",
    )
    val next = drawing("next", "M9.5 6l6 6-6 6")
    val scan = drawing("scan", "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16")
    val server = drawing("server", box(4f, 4f, 16f, 7f) + box(4f, 13f, 16f, 7f) + "M8 7.5h.01M8 16.5h.01")
    val account = drawing(
        "account",
        circle(12f, 12f, 3f) +
            "M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1",
    )
    val assistant = drawing("assistant", "M4 17l5-5-5-5M12 18h8")
    val app = drawing(
        "app",
        box(4f, 4f, 7f, 7f) + box(13f, 13f, 7f, 7f) +
            "M13 7.5h3a1.5 1.5 0 0 1 1.5 1.5V13M11 16.5H8A1.5 1.5 0 0 1 6.5 15V11",
    )
    val link = drawing(
        "link",
        "M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5",
    )
    val key = drawing("key", circle(8f, 15.5f, 4f) + "M11 12.5L20 3.5M16.5 7l3 3")
    val sync = drawing("sync", "M5 10a7.5 7.5 0 0 1 13-2.5L20 10M20 5v5h-5M19 14a7.5 7.5 0 0 1-13 2.5L4 14M4 19v-5h5")
    val mail = drawing("mail", box(3f, 5f, 18f, 14f) + "M4 7l8 6.5L20 7")
    val copy = drawing("copy", box(9f, 9f, 11f, 11f) + "M5 15H4V4h11v1")
    val grip = drawing("grip", "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01", width = 3f)
    val move = drawing("move", "M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4")
    val up = drawing("up", "M6 15l6-6 6 6")
    val undo = drawing("undo", "M8.5 5L4 9.5 8.5 14M4 9.5h10a5.5 5.5 0 0 1 0 11H9")
    val label = drawing("label", "M4 4h8l8.5 8.5-7.5 7.5L4 11.5z", filled = circle(8.3f, 8.3f, 1.5f))
    val phone = drawing("phone", "M8.5 3h7a1.5 1.5 0 0 1 1.5 1.500v15a1.5 1.5 0 0 1-1.5 1.500h-7" +
        "a1.5 1.5 0 0 1-1.5-1.500v-15a1.5 1.5 0 0 1 1.5-1.500zM11 18h2")
}

private fun circle(x: Float, y: Float, radius: Float) =
    "M${x - radius} ${y}a$radius $radius 0 1 0 ${2 * radius} 0a$radius $radius 0 1 0 ${-2 * radius} 0z"

private const val CORNER = 1.5f

private fun box(x: Float, y: Float, width: Float, height: Float): String {
    val (across, along) = width - 2 * CORNER to height - 2 * CORNER
    val turn = "a$CORNER $CORNER 0 0 1"

    return "M${x + CORNER} ${y}h$across$turn $CORNER $CORNER" +
        "v$along$turn ${-CORNER} $CORNER" +
        "h${-across}$turn ${-CORNER} ${-CORNER}" +
        "v${-along}$turn $CORNER ${-CORNER}z"
}

@Composable
fun Drawing(
    icon: ImageVector,
    modifier: Modifier = Modifier,
    label: String? = null,
    size: Dp = 22.dp,
    tint: Color = LocalContentColor.current,
) =
    Icon(icon, contentDescription = label, modifier = modifier.size(size), tint = tint)
