package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.infrastructure.Serializer
import io.github.fiddur.grotti.api.models.AddCommentInput
import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.ChangeStamp
import io.github.fiddur.grotti.api.models.ClearTickedInput
import io.github.fiddur.grotti.api.models.DeleteCommentInput
import io.github.fiddur.grotti.api.models.RemoveItemInput
import io.github.fiddur.grotti.api.models.ResolveKeptInput
import io.github.fiddur.grotti.api.models.SetItemAmountInput
import io.github.fiddur.grotti.api.models.TickItemInput
import io.github.fiddur.grotti.api.models.UntickItemInput
import io.github.fiddur.grotti.api.models.UpdateItemInput
import io.github.fiddur.grotti.api.models.Written
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.decodeFromJsonElement

private inline fun <reified Input> WaitingChange.body(): Input {
    val json = Serializer.kotlinxSerializationJson
    val change = json.encodeToJsonElement(ChangeStamp.serializer(), stamp)

    return json.decodeFromJsonElement<Input>(JsonObject(input + ("change" to change)))
}

private fun WaitingChange.id(name: String): String =
    requireNotNull((input[name] as? JsonPrimitive)?.content) { "$operation has no $name" }

/** Sends one change. The operations here are those that can be done without a connection. */
suspend fun Grotti.send(change: WaitingChange): Written {
    fun list() = change.id("list_id")
    fun item() = change.id("item_id")

    return when (change.operation) {
        "add_items" -> items.addItems(list(), change.body<AddItemsInput>())
        "update_item" -> items.updateItem(list(), item(), change.body<UpdateItemInput>())
        "set_item_amount" -> items.setItemAmount(list(), item(), change.body<SetItemAmountInput>())
        "tick_item" -> items.tickItem(list(), item(), change.body<TickItemInput>())
        "untick_item" -> items.untickItem(list(), item(), change.body<UntickItemInput>())
        "remove_item" -> items.removeItem(list(), item(), change.body<RemoveItemInput>())
        "clear_ticked" -> items.clearTicked(list(), change.body<ClearTickedInput>())
        "resolve_kept" -> items.resolveKept(change.body<ResolveKeptInput>())
        "add_comment" -> comments.addComment(change.body<AddCommentInput>())
        "delete_comment" -> comments.deleteComment(change.id("comment_id"), change.body<DeleteCommentInput>())
        else -> error("Nothing sends ${change.operation}")
    }
}
