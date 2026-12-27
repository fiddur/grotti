package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.core.Overview
import io.github.fiddur.grotti.scope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/** The household whose lists are shown. With more than one it opens a sheet to choose from. */
@Composable
fun HouseholdTitle(account: Account, overview: Overview?) {
    val context = LocalContext.current
    val chosen = overview?.household
    val name = chosen?.name ?: stringResource(R.string.lists)
    var isChoosing by rememberSaveable { mutableStateOf(false) }

    if (overview == null || overview.households.size < 2) {
        Title(name)
    } else {
        Row(
            Modifier
                .clip(RoundedCornerShape(10.dp))
                .clickable(onClickLabel = stringResource(R.string.choose_household), role = Role.Button) { isChoosing = true }
                .heightIn(min = 48.dp)
                .padding(end = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Title(name, Modifier.weight(1f, fill = false))
            Drawing(Icons.down)
        }
    }
    if (isChoosing && overview != null) {
        Sheet(onClose = { isChoosing = false }) {
            Title(stringResource(R.string.choose_household), Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
            Column(Modifier.selectableGroup().padding(horizontal = 14.dp)) {
                overview.households.forEach { one ->
                    Choosable(one, one.id == chosen?.id) {
                        isChoosing = false
                        context.scope.launch(Dispatchers.IO) { account.copy.chooseHousehold(one.id) }
                    }
                }
            }
            Text(
                stringResource(R.string.only_yours_in_all),
                Modifier.padding(horizontal = 24.dp, vertical = 16.dp),
                style = Type.small,
                color = colors.textSoft,
            )
        }
    }
}

@Composable
private fun Choosable(household: Household, isChosen: Boolean, onChoose: () -> Unit) =
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(if (isChosen) colors.highlight else Color.Transparent)
            .selectable(isChosen, role = Role.RadioButton, onClick = onChoose)
            .heightIn(min = 60.dp)
            .padding(horizontal = 14.dp, vertical = 9.dp),
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Drawing(Icons.home)
        Column(Modifier.weight(1f)) {
            Text(household.name, style = Type.strong)
            Text(household.members.joinToString { it.person.name }, style = Type.small, color = colors.textSoft)
        }
        if (isChosen) Drawing(Icons.check)
    }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Sheet(onClose: () -> Unit, content: @Composable () -> Unit) =
    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberBottomSheetState(SheetValue.Hidden, setOf(SheetValue.Hidden, SheetValue.Expanded)),
        containerColor = colors.surface,
        contentColor = colors.text,
    ) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) { content() }
    }
