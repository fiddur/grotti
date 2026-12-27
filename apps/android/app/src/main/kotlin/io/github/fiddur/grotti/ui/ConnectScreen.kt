package io.github.fiddur.grotti.ui

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import io.github.fiddur.grotti.Connecting
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.core.Answer
import io.github.fiddur.grotti.core.hostIn
import kotlinx.coroutines.launch

@Composable
private fun problemWith(result: Connecting?): String? = when (result) {
    null, Connecting.Connected -> null

    Connecting.NotAnAddress -> stringResource(R.string.not_an_address)

    is Connecting.Failed -> stringResource(
        when (result.answer) {
            Answer.NotGrotti -> R.string.not_grotti
            Answer.NotSafe -> R.string.not_safe
            Answer.NoAnswer, is Answer.Found -> R.string.no_answer
        },
        hostIn(result.address),
    )
}

/** Outlives a turned phone, so that an attempt goes on. */
private class Attempt(private val phone: Phone) : ViewModel() {
    var looking by mutableStateOf(false)
        private set
    var result by mutableStateOf<Connecting?>(null)
        private set

    fun forget() {
        result = null
    }

    fun connectTo(address: String) {
        if (looking || address.isBlank()) return
        looking = true
        result = null
        viewModelScope.launch {
            result = phone.connectTo(address)
            looking = false
        }
    }
}

/** The top of the screen is dark in both looks, so the clock above it has to be light. */
@Composable
private fun LightClock() {
    val window = LocalActivity.current?.window ?: return
    val view = LocalView.current

    DisposableEffect(window, view) {
        val bars = WindowCompat.getInsetsController(window, view)
        val before = bars.isAppearanceLightStatusBars
        bars.isAppearanceLightStatusBars = false
        onDispose { bars.isAppearanceLightStatusBars = before }
    }
}

@Composable
fun ConnectScreen(phone: Phone) {
    val attempt = viewModel { Attempt(phone) }
    var address by rememberSaveable { mutableStateOf("") }
    val problem = problemWith(attempt.result)
    val connect = { attempt.connectTo(address) }

    LightClock()
    Column(Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState())) {
        Column(
            Modifier
                .fillMaxWidth()
                .background(colors.bar)
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
                .heightIn(min = 280.dp)
                .padding(28.dp),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Image(painterResource(R.drawable.logo_on_dark), stringResource(R.string.app_name))
            Text(
                stringResource(R.string.connect_headline),
                Modifier.widthIn(max = 300.dp).semantics { heading() },
                style = Type.display,
                color = colors.barText,
            )
        }
        Column(
            Modifier
                .align(Alignment.CenterHorizontally)
                .widthIn(max = 480.dp)
                .fillMaxWidth()
                .windowInsetsPadding(
                    WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal),
                )
                .padding(28.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            Text(stringResource(R.string.connect_text), color = colors.textSoft)
            OutlinedTextField(
                value = address,
                onValueChange = {
                    address = it
                    attempt.forget()
                },
                modifier = Modifier.fillMaxWidth(),
                textStyle = Type.body,
                label = { Text(stringResource(R.string.server_address)) },
                placeholder = { Text(stringResource(R.string.server_address_example)) },
                readOnly = attempt.looking,
                isError = problem != null,
                singleLine = true,
                shape = RoundedCornerShape(10.dp),
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.None,
                    autoCorrectEnabled = false,
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Go,
                ),
                keyboardActions = KeyboardActions(onGo = { connect() }),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = colors.surface,
                    unfocusedContainerColor = colors.surface,
                    errorContainerColor = colors.surface,
                    focusedLabelColor = colors.link,
                    focusedPlaceholderColor = colors.placeholder,
                    unfocusedPlaceholderColor = colors.placeholder,
                ),
            )
            if (problem != null) {
                Text(
                    problem,
                    Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    color = colors.warningText,
                )
            }
            MainButton(
                stringResource(if (attempt.looking) R.string.connecting else R.string.connect),
                onClick = connect,
                modifier = Modifier.fillMaxWidth(),
                enabled = !attempt.looking && address.isNotBlank(),
            )
        }
    }
}
