package io.github.fiddur.grotti

import android.content.Context
import com.journeyapps.barcodescanner.CaptureActivity

class ScanActivity : CaptureActivity() {
    override fun attachBaseContext(newBase: Context) = super.attachBaseContext(newBase.inItsLanguage())
}
