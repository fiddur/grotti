package io.github.fiddur.grotti

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import io.github.fiddur.grotti.ui.GrottiScreens
import io.github.fiddur.grotti.ui.GrottiTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun attachBaseContext(newBase: Context) = super.attachBaseContext(newBase.inItsLanguage())

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) comeBack(intent)
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { phone.wantedLanguage.collect { it?.let(::speak) } }
        }
        setContent {
            GrottiTheme { GrottiScreens(phone, updater) }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        comeBack(intent)
    }

    /** From a page in the browser or a notification. Opened from the recent apps it is an old one. */
    private fun comeBack(intent: Intent) {
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        toOpenIn(intent)?.let(phone::open)
        val back = intent.dataString ?: return
        scope.launch { phone.comeBack(back) }
    }
}
