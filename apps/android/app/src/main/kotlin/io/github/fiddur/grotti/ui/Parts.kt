package io.github.fiddur.grotti.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedIconButton
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.R

private val buttonShape = RoundedCornerShape(10.dp)

@Composable
fun MainButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null,
) =
    Button(
        onClick = onClick,
        modifier = modifier.heightIn(min = 54.dp),
        enabled = enabled,
        shape = buttonShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = colors.accent,
            contentColor = colors.onAccent,
            disabledContainerColor = colors.sunken,
            disabledContentColor = colors.textSoft,
        ),
    ) {
        if (icon != null) Drawing(icon, Modifier.padding(end = 8.dp))
        Text(text, style = Type.button, textAlign = TextAlign.Center)
    }

@Composable
fun PlainButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    edge: Color = colors.line,
) =
    OutlinedButton(
        onClick = onClick,
        modifier = modifier.heightIn(min = 50.dp),
        enabled = enabled,
        shape = buttonShape,
        colors = ButtonDefaults.outlinedButtonColors(containerColor = colors.surface, contentColor = colors.text),
        border = BorderStroke(1.5.dp, edge),
    ) {
        if (icon != null) Drawing(icon, Modifier.padding(end = 8.dp))
        Text(text, style = Type.strong, textAlign = TextAlign.Center)
    }

@Composable
private fun DangerButton(text: String, onClick: () -> Unit, enabled: Boolean) =
    Button(
        onClick = onClick,
        modifier = Modifier.heightIn(min = 50.dp),
        enabled = enabled,
        shape = buttonShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = colors.danger,
            contentColor = colors.onPerson,
            disabledContainerColor = colors.sunken,
            disabledContentColor = colors.textSoft,
        ),
    ) { Text(text, style = Type.strong, textAlign = TextAlign.Center) }

@Composable
fun Card(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) =
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
        color = colors.surface,
        contentColor = colors.text,
    ) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp), content = content)
    }

@Composable
fun PageHeader(title: String, below: String, onBack: () -> Unit, beside: @Composable () -> Unit = {}) =
    PageHeader(title, onBack, beside) { if (below.isNotEmpty()) Text(below, style = Type.small, color = colors.textSoft) }

@Composable
fun PageHeader(title: String, onBack: () -> Unit, beside: @Composable () -> Unit, below: @Composable () -> Unit) =
    Row(
        Modifier.fillMaxWidth().padding(PaddingValues(start = 8.dp, top = 6.dp, end = 12.dp, bottom = 10.dp)),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onBack, Modifier.size(48.dp)) {
            Drawing(Icons.back, label = stringResource(R.string.back), size = 24.dp)
        }
        Column(Modifier.weight(1f)) {
            Text(title, Modifier.semantics { heading() }, style = Type.title)
            below()
        }
        beside()
    }

@Composable
fun IconAction(icon: ImageVector, label: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) =
    IconButton(onClick = onClick, modifier.size(48.dp), enabled = enabled) { Drawing(icon, label = label, size = 24.dp) }

/** One of a few at the top of a page. It has its text beside it where there is room. */
@Composable
fun TopAction(icon: ImageVector, label: String, isRoomy: Boolean, onClick: () -> Unit) =
    if (isRoomy) {
        PlainButton(label, onClick, icon = icon)
    } else {
        OutlinedIconButton(
            onClick,
            Modifier.size(48.dp),
            shape = buttonShape,
            colors = IconButtonDefaults.outlinedIconButtonColors(containerColor = colors.surface, contentColor = colors.text),
            border = BorderStroke(1.dp, colors.fieldBorder),
        ) { Drawing(icon, label = label) }
    }

/** What someone most likely wants to do on the page, over the rest of it. */
@Composable
fun MainAction(text: String, modifier: Modifier, onClick: () -> Unit) =
    ExtendedFloatingActionButton(
        onClick = onClick,
        modifier = modifier.padding(16.dp),
        shape = RoundedCornerShape(14.dp),
        containerColor = colors.accent,
        contentColor = colors.onAccent,
    ) {
        Drawing(Icons.plus, Modifier.padding(end = 8.dp))
        Text(text, style = Type.button)
    }

/**
 * A page on top of the others, no wider than is good to read. What is in [bottom] stays above the keyboard, and is green
 * all the way down when [isGreenBottom]. What is in [greenTop] is green all the way up.
 */
@Composable
fun FullPage(
    modifier: Modifier = Modifier,
    bottom: (@Composable () -> Unit)? = null,
    greenTop: (@Composable () -> Unit)? = null,
    isGreenBottom: Boolean = false,
    content: @Composable ColumnScope.() -> Unit,
) =
    Column(modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
        if (greenTop != null) GreenTop(greenTop)
        val sides = if (greenTop == null) WindowInsetsSides.Top + WindowInsetsSides.Horizontal else WindowInsetsSides.Horizontal
        val all = if (bottom == null) sides + WindowInsetsSides.Bottom else sides
        Column(
            Modifier.weight(1f).windowInsetsPadding(WindowInsets.safeDrawing.only(all)).widthIn(max = 720.dp).fillMaxWidth(),
            content = content,
        )
        if (bottom != null) {
            if (isGreenBottom) LightBottom()
            Column(
                Modifier
                    .fillMaxWidth()
                    .background(if (isGreenBottom) colors.bar else colors.surface)
                    .windowInsetsPadding(
                        WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal),
                    ),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                HorizontalDivider(color = if (isGreenBottom) colors.barLine else colors.line)
                CompositionLocalProvider(LocalContentColor provides if (isGreenBottom) colors.barText else colors.text) {
                    Box(Modifier.widthIn(max = 720.dp).padding(horizontal = 12.dp, vertical = 10.dp)) { bottom() }
                }
            }
        }
    }

@Composable
private fun GreenTop(content: @Composable () -> Unit) {
    LightClock()
    Surface(color = colors.bar, contentColor = colors.barText) {
        Box(
            Modifier
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)),
            contentAlignment = Alignment.TopCenter,
        ) {
            Box(Modifier.widthIn(max = 720.dp)) { content() }
        }
    }
}

@Composable
fun GroupName(text: String, modifier: Modifier = Modifier) = Text(
    text,
    modifier.padding(start = 4.dp, top = 16.dp, bottom = 8.dp).semantics { heading() },
    style = Type.group,
    color = colors.textSoft,
)

@Composable
fun fieldColors(isFaint: Boolean = false) = OutlinedTextFieldDefaults.colors(
    focusedContainerColor = colors.surface,
    unfocusedContainerColor = if (isFaint) colors.page else colors.surface,
    unfocusedBorderColor = if (isFaint) colors.line else colors.fieldBorder,
    errorContainerColor = colors.surface,
    focusedLabelColor = colors.link,
    focusedPlaceholderColor = colors.placeholder,
    unfocusedPlaceholderColor = colors.placeholder,
)

@Composable
fun Field(
    value: String,
    onValue: (String) -> Unit,
    modifier: Modifier = Modifier,
    label: String? = null,
    placeholder: String? = null,
    longest: Int = 200,
    isWrong: Boolean = false,
    isFaint: Boolean = false,
    enterKey: ImeAction = ImeAction.Done,
    kind: KeyboardType = KeyboardType.Text,
    below: String? = null,
    onEnter: () -> Unit,
) = OutlinedTextField(
    value = value,
    onValueChange = { onValue(it.take(longest)) },
    modifier = modifier,
    textStyle = Type.body,
    label = label?.let { { Text(it) } },
    placeholder = placeholder?.let { { Text(it) } },
    supportingText = below?.let { { Text(it, style = Type.small) } },
    isError = isWrong,
    singleLine = true,
    shape = RoundedCornerShape(10.dp),
    keyboardOptions = KeyboardOptions(
        capitalization = if (kind == KeyboardType.Text) KeyboardCapitalization.Sentences else KeyboardCapitalization.None,
        autoCorrectEnabled = kind == KeyboardType.Text,
        keyboardType = kind,
        imeAction = enterKey,
    ),
    keyboardActions = KeyboardActions(onAny = { onEnter() }),
    colors = fieldColors(isFaint),
)

/** For a password. What is written comes from [keepingText], and is never saved on the phone. */
@Composable
fun SecretField(written: TextFieldState, modifier: Modifier, label: String, below: String, onEnter: () -> Unit) =
    OutlinedSecureTextField(
        state = written,
        modifier = modifier,
        textStyle = Type.body,
        label = { Text(label) },
        supportingText = { Text(below, style = Type.small) },
        shape = RoundedCornerShape(10.dp),
        onKeyboardAction = { onEnter() },
        colors = fieldColors(),
    )

/** One of a few, all of them in sight. */
@Composable
fun <One> Choice(
    label: String,
    options: List<Pair<One, String>>,
    chosen: One,
    enabled: Boolean = true,
    below: Map<One, String> = emptyMap(),
    onChoose: (One) -> Unit,
) =
    Column(Modifier.fillMaxWidth()) {
        GroupName(label)
        Surface(shape = RoundedCornerShape(14.dp), color = colors.surface, contentColor = colors.text) {
            Column(Modifier.selectableGroup()) {
                options.forEach { (one, name) ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp)
                            .selectable(one == chosen, enabled, role = Role.RadioButton, onClick = { onChoose(one) })
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(
                            one == chosen,
                            onClick = null,
                            colors = RadioButtonDefaults.colors(colors.controlOn, colors.control),
                        )
                        Column(Modifier.weight(1f)) {
                            Text(name)
                            below[one]?.let { Text(it, style = Type.small, color = colors.textSoft) }
                        }
                    }
                }
            }
        }
    }

/** Asks once more before something that cannot be taken back at once. */
@Composable
fun Ask(
    title: String,
    text: String,
    yes: String,
    no: String,
    onYes: () -> Unit,
    onNo: () -> Unit,
    problem: String? = null,
    isBusy: Boolean = false,
) = AlertDialog(
    onDismissRequest = { if (!isBusy) onNo() },
    title = { Text(title, style = Type.heading) },
    text = {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(text, style = Type.body)
            problem?.let { Problem(it) }
        }
    },
    confirmButton = {
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            DangerButton(yes, onYes, enabled = !isBusy)
            PlainButton(no, onNo, enabled = !isBusy, edge = colors.fieldBorder)
        }
    },
    shape = RoundedCornerShape(14.dp),
    containerColor = colors.surface,
    titleContentColor = colors.text,
    textContentColor = colors.text,
)

/** Something to choose in a menu or a list of things to do. */
@Composable
fun Line(
    icon: ImageVector,
    title: String,
    text: String? = null,
    enabled: Boolean = true,
    isWarning: Boolean = false,
    beside: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)?,
) = Row(
    Modifier
        .fillMaxWidth()
        .heightIn(min = 60.dp)
        .then(if (onClick == null) Modifier else Modifier.clickable(enabled, role = Role.Button, onClick = onClick))
        .padding(horizontal = 20.dp, vertical = 9.dp),
    horizontalArrangement = Arrangement.spacedBy(16.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    val color = when {
        !enabled -> colors.textSoft
        isWarning -> colors.warningText
        else -> colors.text
    }
    Icon(icon, contentDescription = null, Modifier.size(22.dp), tint = color)
    Column(Modifier.weight(1f)) {
        Text(title, style = Type.strong, color = color)
        if (text != null) Text(text, style = Type.small, color = colors.textSoft)
    }
    beside?.invoke()
}

@Composable
fun Notice(icon: ImageVector, title: String, text: String, modifier: Modifier = Modifier, buttons: @Composable () -> Unit) =
    Surface(
        modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
        shape = RoundedCornerShape(14.dp),
        color = colors.chip,
        contentColor = colors.text,
        shadowElevation = if (LocalIsOnTop.current) 6.dp else 0.dp,
        border = if (LocalIsOnTop.current) BorderStroke(1.dp, colors.line) else null,
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Drawing(icon, size = 24.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(title, style = Type.heading)
                    Text(text)
                }
            }
            buttons()
        }
    }
