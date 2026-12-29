package io.github.fiddur.grotti.ui

import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import io.github.fiddur.grotti.Connecting
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.ScanActivity
import io.github.fiddur.grotti.core.Answer
import io.github.fiddur.grotti.core.hostIn
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch

@Composable
private fun problemWith(result: Connecting?): String? = when (result) {
    null, Connecting.Connected, Connecting.HasAnother -> null

    Connecting.NotAnAddress -> stringResource(R.string.not_an_address)

    Connecting.NotACode -> stringResource(R.string.not_a_code)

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
    private var running: Job? = null
    var looking by mutableStateOf(false)
        private set
    var result by mutableStateOf<Connecting?>(null)
        private set

    fun forget() {
        result = null
    }

    fun connectTo(address: String) {
        if (!looking && address.isNotBlank()) look { phone.connectTo(address) }
    }

    fun connectByCode(scanned: String) {
        if (!looking) look { phone.connectByCode(scanned) }
    }

    /** Instead of the address that someone may have written wrong, and still waits for. */
    fun connectFromPage(address: String) {
        running?.cancel()
        look { phone.connectTo(address, isFromPage = true) }
    }

    private fun look(connect: suspend () -> Connecting) {
        looking = true
        result = null
        running = viewModelScope.launch {
            val found = connect()
            ensureActive()
            result = found
            looking = false
        }
    }
}

@Composable
fun ConnectScreen(phone: Phone) {
    val attempt = viewModel { Attempt(phone) }
    var address by rememberSaveable { mutableStateOf("") }
    val problem = problemWith(attempt.result)
    val connect = { attempt.connectTo(address) }

    val wanted by phone.wanted.collectAsStateWithLifecycle()
    LaunchedEffect(wanted) {
        wanted?.let {
            address = it
            phone.lookElsewhere(it != phone.cameFrom)
            attempt.connectFromPage(it)
            phone.forgetWanted()
        }
    }

    val scan = rememberLauncherForActivityResult(ScanContract()) { scanned ->
        scanned.contents?.let { attempt.connectByCode(it) }
    }
    val canScan = LocalContext.current.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)
    val prompt = stringResource(R.string.scan_prompt)

    val cameFrom = phone.cameFrom
    val isLookingElsewhere by phone.isLookingElsewhere.collectAsStateWithLifecycle()
    val lookElsewhere = { isWanted: Boolean ->
        if (!attempt.looking) {
            attempt.forget()
            phone.lookElsewhere(isWanted)
        }
    }
    if (cameFrom != null && !isLookingElsewhere) {
        KnownServer(
            cameFrom,
            problem,
            isConnecting = attempt.looking,
            onSignIn = { attempt.connectTo(cameFrom) },
            onScan = { scan.launch(scanOptions(prompt)) }.takeIf { canScan },
            onOther = { lookElsewhere(true) },
        )
        return
    }

    BackHandler(cameFrom != null) { lookElsewhere(false) }
    OutsidePage(stringResource(R.string.connect_headline)) {
        if (canScan) {
            MainButton(
                stringResource(R.string.scan),
                onClick = { scan.launch(scanOptions(prompt)) },
                modifier = Modifier.fillMaxWidth(),
                enabled = !attempt.looking,
                icon = Icons.scan,
            )
            Text(stringResource(R.string.scan_text), color = colors.textSoft)
            HorizontalDivider(Modifier.padding(top = 4.dp), color = colors.line)
        }
        AboveKeyboard(problem) {
            AddressField(
                stringResource(if (canScan) R.string.server_address else R.string.server_address_alone),
                address,
                onChange = {
                    address = it
                    attempt.forget()
                },
                onGo = connect,
                readOnly = attempt.looking,
                isWrong = problem != null,
            )
            if (problem != null) Problem(problem)
        }
        PlainButton(
            stringResource(if (attempt.looking) R.string.connecting else R.string.sign_in),
            onClick = connect,
            modifier = Modifier.fillMaxWidth(),
            enabled = !attempt.looking && address.isNotBlank(),
        )
        if (cameFrom != null) {
            TextAction(stringResource(R.string.back_to_server, hostIn(cameFrom)), { lookElsewhere(false) }, !attempt.looking)
        }
    }
}

@Composable
private fun KnownServer(
    address: String,
    problem: String?,
    isConnecting: Boolean,
    onSignIn: () -> Unit,
    onScan: (() -> Unit)?,
    onOther: () -> Unit,
) = OutsidePage(stringResource(R.string.connect_headline)) {
    MainButton(
        stringResource(if (isConnecting) R.string.connecting else R.string.sign_in),
        onSignIn,
        Modifier.fillMaxWidth(),
        enabled = !isConnecting,
    )
    if (problem != null) Problem(problem)
    Text(stringResource(R.string.sign_in_text, hostIn(address)), color = colors.textSoft)
    HorizontalDivider(Modifier.padding(top = 4.dp), color = colors.line)
    if (onScan != null) {
        PlainButton(
            stringResource(R.string.scan),
            onScan,
            Modifier.fillMaxWidth(),
            enabled = !isConnecting,
            icon = Icons.scan,
        )
    }
    PlainButton(stringResource(R.string.other_server), onOther, Modifier.fillMaxWidth(), enabled = !isConnecting)
}

/** The keyboard would otherwise cover what went wrong, since only the field itself is scrolled to. */
@Composable
private fun AboveKeyboard(problem: String?, content: @Composable ColumnScope.() -> Unit) {
    val into = remember { BringIntoViewRequester() }
    val keyboard = WindowInsets.ime.getBottom(LocalDensity.current)

    LaunchedEffect(problem, keyboard) {
        if (problem != null) {
            // The page has to become shorter first.
            withFrameNanos {}
            into.bringIntoView()
        }
    }
    Column(Modifier.bringIntoViewRequester(into), verticalArrangement = Arrangement.spacedBy(18.dp), content = content)
}

fun scanOptions(prompt: String) = ScanOptions()
    .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
    .setCaptureActivity(ScanActivity::class.java)
    .setOrientationLocked(false)
    .setBeepEnabled(false)
    .setPrompt(prompt)

@Composable
private fun AddressField(
    label: String,
    address: String,
    onChange: (String) -> Unit,
    onGo: () -> Unit,
    readOnly: Boolean,
    isWrong: Boolean,
) = OutlinedTextField(
    value = address,
    onValueChange = onChange,
    modifier = Modifier.fillMaxWidth(),
    textStyle = Type.body,
    label = { Text(label) },
    placeholder = { Text(stringResource(R.string.server_address_example)) },
    readOnly = readOnly,
    isError = isWrong,
    singleLine = true,
    shape = RoundedCornerShape(10.dp),
    keyboardOptions = KeyboardOptions(
        capitalization = KeyboardCapitalization.None,
        autoCorrectEnabled = false,
        keyboardType = KeyboardType.Uri,
        imeAction = ImeAction.Go,
    ),
    keyboardActions = KeyboardActions(onGo = { onGo() }),
    colors = fieldColors(),
)
