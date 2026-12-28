package io.github.fiddur.grotti.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.ChoosePictureInput
import io.github.fiddur.grotti.api.models.Me
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.api.models.PictureChoice
import io.github.fiddur.grotti.api.models.SetPictureInput
import io.github.fiddur.grotti.pictureIn
import kotlinx.coroutines.launch

/** The buttons keep their places, so that a second press never does something else. */
@Composable
fun OwnPicture(now: Me, offersGoogle: Boolean, canChange: Boolean, onChange: (suspend Grotti.() -> Me) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var isUnreadable by rememberSaveable { mutableStateOf(false) }
    val choose = { from: PictureChoice ->
        isUnreadable = false
        onChange { me.choosePicture(ChoosePictureInput(from)) }
    }
    val picker = rememberLauncherForActivityResult(PickVisualMedia()) { file ->
        if (file != null) scope.launch {
            val image = context.pictureIn(file)
            isUnreadable = image == null
            if (image != null) onChange { me.setPicture(SetPictureInput(image)) }
        }
    }

    Column(Modifier.padding(bottom = 20.dp)) {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Avatar(Person(now.id, now.name, now.picture), 96.dp)
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.Start) {
                PlainButton(
                    stringResource(R.string.choose_picture),
                    { picker.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) },
                    enabled = canChange,
                )
                if (now.googlePicture != null) TextAction(
                    stringResource(R.string.use_google_picture),
                    { choose(PictureChoice.GOOGLE) },
                    enabled = canChange && now.picture != now.googlePicture,
                )
                TextAction(
                    stringResource(R.string.remove_picture),
                    { choose(if (now.googlePicture == null) PictureChoice.GOOGLE else PictureChoice.LETTER) },
                    enabled = canChange && now.picture != null,
                )
            }
        }
        Hint(stringResource(if (offersGoogle) R.string.picture_text_google else R.string.picture_text))
        if (isUnreadable) Problem(stringResource(R.string.picture_unreadable))
    }
}
