package io.github.fiddur.grotti.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.core.pictureOf

private const val MOST = 4

/** Everyone has the same color as on the web, by avatar.tsx. */
@Composable
private fun colorOf(id: String) = colors.people.let { all -> all[id.fold(7) { sum, letter -> (sum * 31 + letter.code) % 9973 } % all.size] }

@Composable
private fun Avatar(name: String, id: String, picture: String?, size: Dp) =
    Box(Modifier.size(size).background(colorOf(id), CircleShape), contentAlignment = Alignment.Center) {
        val face = faceIn(picture)
        if (face != null) Image(
            face,
            contentDescription = null,
            Modifier.fillMaxSize().clip(CircleShape),
            contentScale = ContentScale.Crop,
        ) else Text(
            name.take(1).uppercase(),
            color = colors.onPerson,
            style = Type.body.copy(
                fontSize = with(LocalDensity.current) { (size * 0.46f).toSp() },
                lineHeight = 1.em,
                fontWeight = FontWeight.Bold,
            ),
        )
    }

/** For beside the name, so it says nothing by itself. */
@Composable
fun Avatar(by: Author, size: Dp) = Box(Modifier.clearAndSetSemantics {}) {
    Avatar(by.name, by.accountId ?: by.id, LocalFaces.current.known.pictureOf(by), size)
}

@Composable
fun Avatar(person: Person, size: Dp) = Box(Modifier.clearAndSetSemantics {}) {
    Avatar(person.name, person.id, person.picture, size)
}

@Composable
fun Avatars(people: List<Person>, modifier: Modifier = Modifier) {
    val shown = if (people.size > MOST) people.take(MOST - 1) else people
    val names = people.joinToString { it.name }

    Row(
        modifier.clearAndSetSemantics { contentDescription = names },
        horizontalArrangement = Arrangement.spacedBy(3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        shown.forEach { Avatar(it.name, it.id, it.picture, 24.dp) }
        if (shown.size < people.size) Text("+${people.size - shown.size}", style = Type.small, color = colors.textSoft)
    }
}
