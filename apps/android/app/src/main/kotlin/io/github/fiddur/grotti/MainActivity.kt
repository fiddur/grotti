package io.github.fiddur.grotti

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import io.github.fiddur.grotti.ui.GrottiScreens
import io.github.fiddur.grotti.ui.GrottiTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent {
            GrottiTheme { GrottiScreens(phone, updater) }
        }
    }
}
