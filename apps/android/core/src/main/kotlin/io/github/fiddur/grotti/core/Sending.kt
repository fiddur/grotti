package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.AddCommentInput
import io.github.fiddur.grotti.api.models.AddItemsInput
import io.github.fiddur.grotti.api.models.AddThingsInput
import io.github.fiddur.grotti.api.models.BringBackItemInput
import io.github.fiddur.grotti.api.models.ChangeStamp
import io.github.fiddur.grotti.api.models.ClearTickedInput
import io.github.fiddur.grotti.api.models.DeleteCommentInput
import io.github.fiddur.grotti.api.models.MoveStockInput
import io.github.fiddur.grotti.api.models.PutAwayInput
import io.github.fiddur.grotti.api.models.PutOffItemInput
import io.github.fiddur.grotti.api.models.RemoveItemInput
import io.github.fiddur.grotti.api.models.RemoveThingInput
import io.github.fiddur.grotti.api.models.ResolveKeptInput
import io.github.fiddur.grotti.api.models.RestoreThingInput
import io.github.fiddur.grotti.api.models.SetItemAmountInput
import io.github.fiddur.grotti.api.models.SetStockInput
import io.github.fiddur.grotti.api.models.StartShoppingInput
import io.github.fiddur.grotti.api.models.StopShoppingInput
import io.github.fiddur.grotti.api.models.TickItemInput
import io.github.fiddur.grotti.api.models.UntickItemInput
import io.github.fiddur.grotti.api.models.UpdateItemInput
import io.github.fiddur.grotti.api.models.UpdateThingInput
import io.github.fiddur.grotti.api.models.UseUpInput
import io.github.fiddur.grotti.api.models.Written
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement

/** Nothing on this phone can make a request of it, so trying again would not help. */
class CannotBeSent(why: String) : Exception(why)

private inline fun <reified Input> WaitingChange.body(): Input {
    val change = apiJson.encodeToJsonElement(ChangeStamp.serializer(), stamp)

    return try {
        apiJson.decodeFromJsonElement<Input>(JsonObject(input + ("change" to change)))
    } catch (failure: Exception) {
        throw CannotBeSent(failure.message.orEmpty())
    }
}

private fun WaitingChange.id(name: String): String =
    (input[name] as? JsonPrimitive)?.contentOrNull ?: throw CannotBeSent("$operation has no $name")

suspend fun Grotti.send(change: WaitingChange): Written {
    fun list() = change.id("list_id")
    fun item() = change.id("item_id")
    fun thing() = change.id("thing_id")

    return when (change.operation) {
        "add_items" -> items.addItems(list(), change.body<AddItemsInput>())
        "update_item" -> items.updateItem(list(), item(), change.body<UpdateItemInput>())
        "set_item_amount" -> items.setItemAmount(list(), item(), change.body<SetItemAmountInput>())
        "tick_item" -> items.tickItem(list(), item(), change.body<TickItemInput>())
        "untick_item" -> items.untickItem(list(), item(), change.body<UntickItemInput>())
        "put_off_item" -> items.putOffItem(list(), item(), change.body<PutOffItemInput>())
        "bring_back_item" -> items.bringBackItem(list(), item(), change.body<BringBackItemInput>())
        "start_shopping" -> lists.startShopping(list(), change.body<StartShoppingInput>())
        "stop_shopping" -> lists.stopShopping(list(), change.body<StopShoppingInput>())
        "remove_item" -> items.removeItem(list(), item(), change.body<RemoveItemInput>())
        "clear_ticked" -> items.clearTicked(list(), change.body<ClearTickedInput>())
        "put_away" -> items.putAway(list(), change.body<PutAwayInput>())
        "resolve_kept" -> items.resolveKept(change.body<ResolveKeptInput>())
        "add_comment" -> comments.addComment(change.body<AddCommentInput>())
        "delete_comment" -> comments.deleteComment(change.id("comment_id"), change.body<DeleteCommentInput>())
        "add_things" -> pantry.addThings(change.id("household_id"), change.body<AddThingsInput>())
        "update_thing" -> pantry.updateThing(thing(), change.body<UpdateThingInput>())
        "remove_thing" -> pantry.removeThing(thing(), change.body<RemoveThingInput>())
        "restore_thing" -> pantry.restoreThing(thing(), change.body<RestoreThingInput>())
        "set_stock" -> pantry.setStock(thing(), change.body<SetStockInput>())
        "move_stock" -> pantry.moveStock(thing(), change.body<MoveStockInput>())
        "use_up" -> pantry.useUp(thing(), change.body<UseUpInput>())
        else -> throw CannotBeSent("Nothing sends ${change.operation}")
    }
}
