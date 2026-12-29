package io.github.fiddur.grotti.ui

import android.content.ClipData
import android.content.ClipDescription
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PersistableBundle
import android.widget.Toast
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.core.graphics.createBitmap
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.core.Contact
import kotlinx.coroutines.launch

/** A page of settings, with a way back at the top. */
@Composable
fun ScrolledPage(
    title: String,
    onBack: () -> Unit,
    below: String = "",
    bottom: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) = FullPage(bottom = bottom) {
    PageHeader(title, below, onBack)
    Column(
        Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        content = content,
    )
}

/** What a page is about. */
@Composable
fun Intro(text: String) = Text(text, Modifier.padding(horizontal = 4.dp), color = colors.textSoft)

@Composable
fun Hint(text: String, modifier: Modifier = Modifier) =
    Text(text, modifier.padding(horizontal = 4.dp), style = Type.small, color = colors.textSoft)

/** Whether the server can be asked for something now. */
@Composable
fun isOn(account: Account): Boolean {
    val contact by account.live.contact.collectAsStateWithLifecycle()

    return contact == Contact.GOOD
}

@Composable
fun NeedsConnection(account: Account) {
    if (!isOn(account)) Text(stringResource(R.string.needs_connection), color = colors.textSoft)
}

/** What was [read], or why it is not there yet. */
@Composable
fun <Value> Loaded(account: Account, read: Reading<Value>, content: @Composable (Value) -> Unit) {
    val value = read.value
    when {
        value != null -> content(value)

        !isOn(account) -> NeedsConnection(account)

        read.problem != null -> {
            Problem(read.problem)
            PlainButton(stringResource(R.string.try_again), read.again)
        }

        else -> Text(stringResource(R.string.reading_lists), color = colors.textSoft)
    }
}

/** Leads to another page. */
@Composable
fun GoTo(icon: ImageVector, title: String, text: String?, onClick: () -> Unit) =
    Line(icon, title, text, beside = { Drawing(Icons.next) }, onClick = onClick)

/** A row that says something, and perhaps has something to do [beside] it. */
@Composable
fun Told(
    title: String,
    text: String?,
    picture: @Composable () -> Unit,
    below: @Composable ColumnScope.() -> Unit = {},
    beside: @Composable () -> Unit = {},
) = Row(
    Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(start = 20.dp, top = 9.dp, end = 12.dp, bottom = 9.dp),
    horizontalArrangement = Arrangement.spacedBy(16.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    picture()
    Column(Modifier.weight(1f)) {
        Text(title, style = Type.strong)
        if (text != null) Text(text, style = Type.small, color = colors.textSoft)
        below()
    }
    beside()
}

@Composable
fun TextAction(
    text: String,
    onClick: () -> Unit,
    enabled: Boolean = true,
    isWarning: Boolean = false,
    about: String? = null,
) {
    val name = if (about == null) Modifier else Modifier.semantics { contentDescription = "$text: $about" }

    TextButton(onClick, name.heightIn(min = 48.dp), enabled) {
        Text(
            text,
            style = Type.strong,
            color = when {
                !enabled -> colors.textSoft
                isWarning -> colors.warningText
                else -> colors.link
            },
        )
    }
}

@Composable
private fun Toggled(
    title: String,
    text: String?,
    isOn: Boolean,
    role: Role,
    enabled: Boolean,
    onChange: (Boolean) -> Unit,
    mark: @Composable () -> Unit,
) = Row(
    Modifier
        .fillMaxWidth()
        .heightIn(min = 56.dp)
        .toggleable(isOn, enabled = enabled, role = role, onValueChange = onChange)
        .padding(horizontal = 20.dp, vertical = 9.dp),
    horizontalArrangement = Arrangement.spacedBy(16.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    Column(Modifier.weight(1f)) {
        Text(title, style = Type.strong)
        if (text != null) Text(text, style = Type.small, color = colors.textSoft)
    }
    mark()
}

@Composable
fun Toggle(title: String, text: String?, isOn: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit) =
    Toggled(title, text, isOn, Role.Switch, enabled, onChange) {
        Switch(
            isOn,
            onCheckedChange = null,
            enabled = enabled,
            colors = SwitchDefaults.colors(
                checkedTrackColor = colors.controlOn,
                uncheckedTrackColor = colors.surface,
                uncheckedBorderColor = colors.control,
                uncheckedThumbColor = colors.control,
            ),
        )
    }

@Composable
fun Tick(title: String, text: String?, isOn: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit) =
    Toggled(title, text, isOn, Role.Checkbox, enabled, onChange) {
        Checkbox(
            isOn,
            onCheckedChange = null,
            enabled = enabled,
            colors = CheckboxDefaults.colors(checkedColor = colors.controlOn, uncheckedColor = colors.control),
        )
    }

private const val QUIET_ZONE = 2

/** One pixel for each square, which is then drawn as large as there is room for. */
private fun codeOf(text: String): BitmapPainter {
    val squares = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, mapOf(EncodeHintType.MARGIN to QUIET_ZONE))
    val (dark, light) = android.graphics.Color.BLACK to android.graphics.Color.WHITE
    val pixels = IntArray(squares.width * squares.height) { at ->
        if (squares[at % squares.width, at / squares.width]) dark else light
    }
    val picture = createBitmap(squares.width, squares.height)
    picture.setPixels(pixels, 0, squares.width, 0, 0, squares.width, squares.height)

    return BitmapPainter(picture.asImageBitmap(), filterQuality = FilterQuality.None)
}

/** For another phone to scan. It is black on white in both looks, since not every phone reads the opposite. */
@Composable
fun Code(text: String, label: String, modifier: Modifier = Modifier) {
    val code = remember(text) { codeOf(text) }

    Image(
        code,
        label,
        modifier
            .widthIn(max = 260.dp)
            .fillMaxWidth()
            .aspectRatio(1f)
            .background(Color.White, RoundedCornerShape(10.dp))
            .padding(8.dp),
    )
}

/** The phone shows what was copied, but not what is [secret]. */
@Composable
fun copying(secret: Boolean): (label: String, text: String) -> Unit {
    val clipboard = LocalClipboard.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    return { label, text ->
        val copied = ClipData.newPlainText(label, text)
        if (secret && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            copied.description.extras = PersistableBundle().apply { putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true) }
        }
        scope.launch {
            clipboard.setClipEntry(ClipEntry(copied))
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                Toast.makeText(context, R.string.copied, Toast.LENGTH_SHORT).show()
            }
        }
    }
}

/** An address or a key to take somewhere else. */
@Composable
fun ToCopy(label: String, text: String, secret: Boolean = false) {
    val copy = copying(secret)

    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, style = Type.small, color = colors.textSoft)
        Row(
            Modifier.fillMaxWidth().background(colors.sunken, RoundedCornerShape(10.dp)).padding(start = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SelectionContainer(Modifier.weight(1f).padding(vertical = 12.dp)) {
                Text(text, style = Type.small.copy(fontFamily = FontFamily.Monospace))
            }
            IconAction(Icons.copy, stringResource(R.string.copy), { copy(label, text) })
        }
    }
}

fun Context.share(text: String) = startActivity(
    Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null),
)
