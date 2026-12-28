package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Comment
import io.github.fiddur.grotti.core.isSamePersonAs
import java.time.Instant

private const val LONGEST_COMMENT = 2000

fun Author.isMe(me: Author?): Boolean = me != null && isSamePersonAs(me)

@Composable
fun Comments(comments: List<Comment>, none: String, me: Author?, now: Instant, onDelete: (id: String) -> Unit) =
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val isLate = isDrawn()

        Text(stringResource(R.string.comments), Modifier.padding(top = 8.dp).semantics { heading() }, style = Type.group)
        if (comments.isEmpty()) Text(none, color = colors.textSoft)
        comments.forEach { comment ->
            key(comment.id) {
                Box(Modifier.missedWhenPushed(isLate)) { OneComment(comment, comment.by.isMe(me), now) { onDelete(comment.id) } }
            }
        }
    }

@Composable
private fun OneComment(comment: Comment, isMine: Boolean, now: Instant, onDelete: () -> Unit) =
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Avatar(comment.by, 34.dp)
        Column(Modifier.weight(1f)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(nameOf(comment.by), Modifier.weight(1f, fill = false), style = Type.strong)
                Text(momentText(comment.at, now), style = Type.small, color = colors.textSoft)
            }
            Text(comment.text)
        }
        if (isMine) IconAction(Icons.cross, stringResource(R.string.delete_comment), onDelete)
    }

@Composable
fun NewComment(onSend: (String) -> Unit) {
    var text by rememberSaveable { mutableStateOf("") }
    val send = {
        val written = text.trim()
        if (written.isNotEmpty()) {
            onSend(written)
            text = ""
        }
    }

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        Field(
            text,
            { text = it },
            Modifier.weight(1f),
            placeholder = stringResource(R.string.write_comment),
            longest = LONGEST_COMMENT,
            enterKey = ImeAction.Send,
            onEnter = send,
        )
        PlainButton(stringResource(R.string.send), send, enabled = text.isNotBlank())
    }
}
