# The API

Other apps can do what Grotti's own apps do with lists, pantries, recipes, households and the server, over REST
or MCP. Only a person's own account is left out. Both offer the same functions with the same input, answers and
rules. Your server describes the ones it has at `/api/openapi.json`, so that file is
the reference. Here is how to get in and what to know first.

The examples use `https://grotti.example.org`. Change it to your server.

- [An API key](#an-api-key) for a script or a screen of your own
- [Asking a person](#asking-a-person) for an app that others use
- [An assistant](#an-assistant) over MCP
- [What each right gives](#what-each-right-gives)
- [Reading and writing](#reading-and-writing)
- [Following what happens](#following-what-happens)
- [Pictures of people](#pictures-of-people)
- [Keeping a list up to date](#keeping-a-list-up-to-date)
- [Acting for people without an account](#acting-for-people-without-an-account)

## An API key

Open **Your account**, choose **New API key**, and pick what it may do and on which lists. The key is shown once.
Send it with each request:

```sh
curl -H "Authorization: Bearer grotti_key_…" https://grotti.example.org/api/me
```

```json
{
  "id": "7ce9…",
  "name": "Elin Ek",
  "email": null,
  "lang": "sv",
  "lang_from": "person",
  "role": null,
  "app": "Kitchen screen",
  "rights": ["lists:read"]
}
```

A key works until it is removed.

## Asking a person

Grotti is an OAuth 2.1 server for public clients: the authorization code flow with PKCE, and no client secrets.
`/.well-known/oauth-authorization-server` has all the addresses, and most OAuth libraries need nothing else.

**1. Say who the app is**, in one of two ways:

- Put a JSON document at an `https` address of your own and use that address as `client_id`. It needs
  `client_id` (the same address), `client_name` and `redirect_uris`. Grotti reads it again now and then. The
  address has to be reachable from the internet, without redirects.
- Or register once for each server, and save the `client_id` in the answer:

  ```sh
  curl https://grotti.example.org/oauth/register -H "Content-Type: application/json" \
    -d '{"client_name": "Byggvir", "redirect_uris": ["https://byggvir.example.org/grotti/back"]}'
  ```

A registration that nobody has connected with can be forgotten, and the person then sees that the server does not
know the app. So register again before you ask someone when nobody is connected.

A redirect address is `https`, a scheme of the app's own such as `byggvir://back`, or `http` on `localhost` or
`127.0.0.1`, where any port will do.

**2. Send the person** to `/oauth/authorize` with:

| Field                   | What it is                                                                   |
| ----------------------- | ---------------------------------------------------------------------------- |
| `response_type`         | `code`                                                                       |
| `client_id`             | From step 1                                                                  |
| `redirect_uri`          | One of the app's own                                                         |
| `scope`                 | The [rights](#what-each-right-gives) that the app wants, with spaces between |
| `state`                 | Something random that you recognize when the person comes back               |
| `code_challenge`        | The SHA-256 of a random `code_verifier`, in base64url                        |
| `code_challenge_method` | `S256`                                                                       |

<p>
  <img src="images/connect.png" alt="The page where someone lets Byggvir use their Grotti" height="520">
  <img src="images/connect-phone.png" alt="The same page on a phone, in dark mode" height="520">
</p>

Ask only for what the app needs. The person sees each right, can switch it off, and picks the lists and
households it is for. They come back to `redirect_uri` with `code`, or with `error=access_denied`, and with
`state` and `iss`, the address of the server.

**3. Get the tokens** within two minutes. The code works once, and a second try with it ends the connection.

```sh
curl https://grotti.example.org/oauth/token \
  -d grant_type=authorization_code -d client_id=app_… -d code=… \
  -d code_verifier=… --data-urlencode redirect_uri=https://byggvir.example.org/grotti/back
```

The answer has `access_token`, `refresh_token`, `expires_in` and `scope`, the rights that the person gave. They
may be fewer than you asked for, and can change later. `GET /api/me` always says which they are now.

**4. Renew.** An access token lasts an hour. After that the API answers 401:

```sh
curl https://grotti.example.org/oauth/token \
  -d grant_type=refresh_token -d client_id=app_… -d refresh_token=…
```

Each answer has a new `refresh_token`. Save it before you use the new access token. If the answer never reached
you, renew again with the same refresh token. That gives the same new tokens, until a minute after they were made
if they have been used. A later try with it ends the connection, since someone else may have it. A connection that
is not renewed for 90 days ends.

`invalid_grant` means that the token no longer works: ask the person again. To end the connection yourself, post either token as
`token` to `/oauth/revoke`.

## An assistant

Give the assistant the address `https://grotti.example.org/mcp`. It finds the rest by itself, and you approve it in the
browser as in [Asking a person](#asking-a-person). In Claude Code:

```sh
claude mcp add --transport http grotti https://grotti.example.org/mcp
```

An API key works there too, for an assistant that cannot open a browser:

```sh
claude mcp add --transport http grotti https://grotti.example.org/mcp \
  --header "Authorization: Bearer grotti_key_…"
```

A token that was asked for with `resource` set to the `/mcp` address, as assistants do, only works there. The
tools are the functions in `/api/openapi.json`, by the same names, except those that the assistant has no
right to use. Whoever runs the server can switch MCP off.

## What each right gives

| Right              | What the app may do                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------- |
| `lists:read`       | See lists, what is on them and the comments                                               |
| `lists:add`        | Put things on lists                                                                       |
| `lists:write`      | Everything with lists. Includes the two above                                             |
| `pantry:read`      | See what is at home                                                                       |
| `pantry:write`     | Change the pantry. Includes `pantry:read`                                                 |
| `recipes:read`     | See recipes in the Byggvirs that the person has connected                                 |
| `households:write` | Invite people, and what those who run a household do                                      |
| `server:write`     | What an administrator of the server does. Only an administrator can give it               |
| `people:act`       | [Say who did something](#acting-for-people-without-an-account) when it was not the person |

An app only reaches the lists and households that were picked for it, and never more than the person does. When
the person leaves a household, the app loses it too. A person's own account and connections are only for Grotti's own
apps.

## Reading and writing

Fields for `GET` go in the address, and for the rest in a JSON body. An answer that is not 2xx has an `error`, and
sometimes a `message` for whoever writes the app:

| Status | `error`               | What it means                                                            |
| ------ | --------------------- | ------------------------------------------------------------------------ |
| 400    | `bad_request`         | The input is wrong                                                       |
| 401    | `not_signed_in`       | The token is missing, too old or taken back                              |
| 403    | `not_allowed`         | The person or the app may not do this                                    |
| 404    | `not_found`           | It is not there, or the app may not know that it is                      |
| 409    | `conflict`            | It does not fit with what is there now                                   |
| 410    | `deleted`             | The list has been deleted                                                |
| 413    | `too_large`           | The request is too big                                                   |
| 426    | `app_too_old`         | Grotti's own Android app has to be updated                               |
| 429    | `too_many`            | Too many tries. Wait a while                                             |
| 500    | `failed`              | Something is wrong with the server. Its log says what                    |
| 501    | `not_built`           | This version of Grotti cannot do it yet                                  |
| 502    | `other_server_failed` | A server that Grotti asked, such as Byggvir, did not answer as it should |

**Changes that can be sent again.** Functions that change what is on a list or in a pantry take a `change`:

```json
{ "change": { "id": "a new UUID", "made_at": "2026-12-27T12:00:00Z", "seen": 1234 } }
```

If an answer is lost, send the same thing with the same `id`. It is done once, and you get the first answer.
`made_at` is when the person did it, and `seen` the change number they had seen by then, so that a change kept
while there was no connection does not undo what someone else did meanwhile. Take `seen` from reading: from a list,
from `/api/changes` or from `/api/events`. The answer to a change also has a `seen`, but that is only the number of
that change, and somebody else may have done something before it.

An app that sends changes at once can leave out `seen`, or the whole `change`. The change then counts as made by someone
who has seen everything. Never make up a number for `seen`: with 0, what the app adds counts as added by someone who did not
know what others had bought or taken off, and those things come back. The `id` is for one change only. With another
list, other things or other amounts, make a new one.

## Following what happens

`GET /api/lists/{list_id}` answers with `seen`, the number of the last change on the server. Two functions tell what has
changed since then, on all the lists and in all the households that the caller sees. An app that starts by reading
several lists goes on from the `seen` of the one it read first. A new key or a newly connected app has to read
everything first, since what an earlier one was told is not told again:

- **`GET /api/changes?after=1234`** answers at once, for an app that asks now and then. Use `seen` in the answer
  as `after` the next time. If `more` is true, ask again at once.
- **`GET /api/events?after=1234`** stays open and sends the changes as they happen, as
  [server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html). It needs `lists:read` or
  `pantry:read`.

```sh
curl -N -H "Authorization: Bearer grotti_key_…" "https://grotti.example.org/api/events?after=1234"
```

| Event        | What it has                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------ |
| `hello`      | Comes first. `version` of the server, and `seen`: what comes after that number is sent                       |
| `change`     | One change, as in `/api/changes`, with the item, thing, list, household or notice as it is now               |
| `here`       | `lists`: every list that someone has open or shops from, with who is `here`, `ticking` and `shopping`        |
| `seen`       | How far the stream has come. Sent every 5 seconds, so if nothing comes for 20 seconds the connection is gone |
| `start_over` | The number was too old or unknown. Read every list and pantry again, and go on from `seen`                   |

`hello`, `change`, `seen` and `start_over` have the change number as their `id`. A browser sends the last one back when it connects
again, and other apps can do the same with `after` or the header `Last-Event-ID`. Then nothing is lost and nothing comes
twice. Changes are kept for 30 days.

What to do with a change depends on its `kind`:

- `item`, `thing`, `list` and `household`: save it in place of what you had. Something changed several times comes
  once, as it is now. A removed item or thing has `removed` filled in. When two have been
  [made one](MERGING.md#making-two-rows-one), the id of the one that went is among the `also_ids` of the other. Forget what
  you had under it. It still works as an id.
- `list_added` and `household_added`: read the whole list or pantry, also when you have it already, because something
  about it looks different to you now. What was on the list can come just before `list_added`, and reading the list
  then gives you the rest.
- `list_gone` and `household_gone`: forget it. The person, or the app, no longer sees it, and nothing more is sent
  about it.
- `notice`: something the person should know. It is empty when it has been dismissed, or when it is about something
  that they no longer see.

When someone changes their name, a `list` or `household` change comes with the new name.
Items and things have the name they were read with until they are read again.

The stream ends when the access token does, so connect again with a new one. One person can have 50 open at a time.
Grotti’s own apps add `open=` with the id of the list on the screen, so that others see who is there.

A proxy may not notice at once that an app has gone. An app that opens and leaves many streams can give each one an id
of its own with `stream=`, and end it with `POST /api/events/end?stream=<the id>`. The web app does.

## Shopping from a list

`start_shopping` tells the others on a list that the person is in the store, and `stop_shopping` that they are done. A
person who does nothing on the list for 3 hours is no longer shopping. Grotti's own apps show the list by section
meanwhile, and otherwise from A to Z, also when its `sort` is `store`.

`put_off_item` leaves something for next time, when it is sold out or can wait, and `bring_back_item` takes that back. The
item is still on the list and still left to buy, so an app that knows nothing of this shows it as any other. `next_time` in
the item says who left it, and when. An app that shows a list to somebody who shops leaves out what has a last `next_time`
after they started. For everyone else, an item is marked as left for next time until `shopped_at` of the list is later
than that.

An app that acts for people without an account here can leave things for next time for them, but nobody is told that
those people are shopping.

## Labels

A household has labels to mark things on its lists with. It starts with two, “Needed now” and “If found”, and those who run
it change them with `set_labels`. They come as `labels` with the household and with each of its lists, in the order to show
them in. A list without a household has none.

Each label has a name and may have an `emoji`, exactly one. On a row the apps show the emoji beside the name of the thing, or
the name of the label under it when it has none. Give both for each label in `set_labels`, with `null` for no emoji.

`label_ids` in an item says which it has. Mark it with `update_item`: `add_labels` and `remove_labels` take ids, and what is
not named there stays as it is. Everyone who sees the list may do it, guests too. The first two are shown to each person in
their own language, as long as nobody has given them other names, and the API gives the names as they are saved.

## A whole pantry at once

`add_things` takes up to 1000 things, each with every place it is in. Places can be given by name, and new names
make new places when the person runs the household and the app has `households:write`:

```json
{
  "things": [
    {
      "name": "Grötris",
      "other_names": ["Rundkornigt ris"],
      "stock": [
        { "room": "Köket", "place": "Skafferiet", "amount": 300, "unit": "g" },
        { "room": "Källaren", "place": "Källarhyllan", "amount": 1, "unit": "kg", "spot": "R2" }
      ]
    },
    { "name": "Senap", "stock": [{ "place": "Kylskåpet" }] },
    { "name": "Salt", "always_at_home": true }
  ]
}
```

Things that are there already are found by their names, so the same pantry can be sent again. The amounts are then
counted anew in the places that are sent, and the other places stay as they are. If something is wrong with one
thing, nothing is added. One call takes at most 3000 amounts in all, and
makes at most 200 new places. A place given without its room is the one without a room, when several have the name. A note, a section or a density that a thing has
already is kept: change it with `update_thing`.

`spot` says where in the place a thing is, such as a box or a shelf, in at most 100 characters. A thing has one spot in each
place. Write several with a comma between them, such as `A, B`, and the apps show the thing in both. To change only the
spot, call `set_stock` with `spot` and without `level`: what was counted stays as it was. An empty `spot` takes it away.
`move_stock` takes the spot in the new place.

## Names in several languages

A thing in the pantry has one `name`, and can have one more for each language in `lang_names`:

```json
{
  "thing_id": "…",
  "lang_names": [
    { "lang": "sv", "name": "Vetemjöl" },
    { "lang": "en", "name": "flour" }
  ]
}
```

`update_thing` and `add_things` take them. Languages that are left out stay as they are, and an empty name takes one away.
Lists, recipes and `add_things` find the thing by any of its names.

A list has a `lang`, which anyone who sees the list can change with `update_list`. With `as_written` each thing on it is
called what someone wrote. With a language, things that the pantry knows are shown by their name in it, so the same pantry
can have a list in English and another in Swedish. An item then has a `name_here` besides its `name`. Show `name_here`
when it is there. `replace_needs` and `add_items` take a name in any language that the thing has one in.

When a thing gets another name, the old one goes in its `former_names`, with the `lang` it was in or none for the main
name. What was written on a list by a former name is shown by the one that came instead. A former name does not find the
thing in the pantry.

Two things can have the same name in one language. `suggest_things` then tells them apart by `thing_name`, what the pantry
calls each of them, which is left out when it is the same as `name`. Send its `thing_id` with what you add.

## Pictures of people

A person has `picture`, the id of their picture, and it is left out when they have none. Get it from `/api/pictures/{id}`, a JPEG or
PNG of at most 1024 × 1024 pixels. That address needs no token, so treat it like the picture itself. A new picture gets a new
id, and the old one answers 404. So keep a picture for as long as somebody has it, and never ask for it twice.

People are in the households, the lists and `GET /api/me`. When someone changes their picture, their households and lists come
as changes. An author, who did something, has no picture. Look for the person whose `id` is the author's `account_id`. Show a
letter when nobody has it.

## Recipes

A person connects their own [Byggvir](https://github.com/fiddur/byggvir) on their account page. An app with
`recipes:read` can then find recipes there with `search_recipes`, private ones too.

- `compare_ingredients` tells what a household lacks. Give it a recipe in Byggvir, or `ingredients` from any other
  site. It tells `short` and `missing` from `enough`, `some` (at home, but nobody has said how much) and `always`.
  An ingredient is found by the names of the thing, so a new name goes in its `other_names`.
- `add_recipe_to_list` puts what is short on a list, with the recipe's name on each thing. Others on the list see the
  name of a private recipe but not its address. With `ingredient_ids` you choose what is added.

[A “put it on my list” button](ADD-FROM-ANOTHER-APP.md) shows how any recipe site puts what is missing on a list, step by step.

Nothing is taken out of the pantry when somebody cooks. If Byggvir no longer lets Grotti in, the answer is `conflict` until
the person connects it again.

## Lists that follow ICA

A list that is [linked to ICA](ICA.md) has the ICA list's name in `ica_name`, whose account it goes through in `ica_through`
and how it is doing in `ica_state`: `in_step`, `waiting` when something has not been sent yet, or `sign_in_again`. An app with
`lists:write` can send and fetch at once with `sync_ica_now`, and take the link away with `unlink_ica_list`. Signing in to
ICA and linking lists is only for Grotti's own apps, which have `account:write`. Never ask for someone's ICA password in
another app.

`suggest_things` for a linked list also gives ICA's own names for goods, with `is_from_ica`, and `find_ica_goods` finds
them for a name anywhere else. ICA sorts by name, so a list is easier to shop from with those. `get_ica_status` tells in
`not_placed` which items ICA has no department for, and the name that ICA got in `name_there`. When that comes
from the pantry rather than from the list, `thing_id` is the thing to give another Swedish name. It is null for those who
may not see the pantry. When `name_there` then differs from `name`, it came from the pantry, so do not change the item.

## Keeping a list up to date

![A list that Sage Burner keeps up to date, with what is needed, what is at home and what is left to buy](images/needs.png)

<img src="images/needs-android.png" alt="The same list in the Android app" height="400">

An app that plans, such as a meal planner for a camp, can keep what it needs on a list with `replace_needs`. It sends
everything, every time something changes:

```sh
curl -X PUT -H "Authorization: Bearer …" -H "Content-Type: application/json" \
  https://grotti.example.org/api/lists/{list_id}/needs -d '{
    "needs": [
      { "key": "meal-41/rice", "name": "Rice", "amount": 5, "unit": "kg", "label": "Stew on Thursday" },
      { "key": "meal-42/rice", "name": "Rice", "amount": 3, "unit": "kg", "label": "Biryani on Friday" },
      { "key": "midsummer-2027/wish/coffee", "name": "Coffee", "label": "14 want it" }
    ]
  }'
```

- It replaces what the same app sent before, and nothing else. Rice is one thing on the list, with both meals on it
  and also what people add by hand. Sending the same again changes nothing.
- `key` is yours, and tells one need from another. Send the same key for as long as it is the same need, also when the
  amount or the label changes. What was bought is remembered by it, so never use a key again for another occasion, or
  next year's rice counts as bought already. The id of the meal is good in it. Its date is not, since what was bought
  would be asked for again when the meal moves to another day.
- What is left to buy tells what is at home, so only an app that somebody in the household has connected may do this, and
  not one that a guest on the list has. A guest's app can only take away what it needed. No right to the pantry is needed.
- Give `thing_id` when you know the thing in the pantry. Otherwise the name decides, by all the names of the thing.
- Leave out a need when it is over, such as a meal that has been eaten. What was at home for it has been used, and
  would otherwise be asked for again when more is needed.
- What is no longer needed goes off the list. If it is ticked it stays until it is cleared, and if somebody has
  written on it, it stays with a mark until someone chooses or you need it again.

Read the list to see how it goes. `get_list` has only what is on it now. An item that has gone off it comes with
`removed` in `get_changes` and in the answer to `replace_needs`. On each item:

| Field     | What it tells                                                                                        |
| --------- | ---------------------------------------------------------------------------------------------------- |
| `parts`   | Why it is there. Yours have `kind` `need` and your `label`                                           |
| `total`   | How much is needed in all                                                                            |
| `bought`  | What has been bought of what apps need, by whom. What was put in the pantry is counted there instead |
| `to_buy`  | What is left to buy, without what was bought and what is at home. It changes when the pantry does    |
| `enough`  | Nothing has to be bought                                                                             |
| `ticks`   | Who has it in the cart                                                                               |
| `removed` | It is off the list: bought and cleared, put away, or taken off by hand, which also counts as bought  |

What has been bought and cleared comes back only when there is something left to buy of it, and then only the rest is
left to buy. A meal can change back and forth, or be cancelled and planned again within 30 days. What was only in the
cart when the meal was cancelled is not known to be for it, and is asked for if the meal comes back. That it runs out
at home does not bring back something that was bought and cleared, only that more is needed. At home, an amount
counts, and so does plenty. That there is some, without an amount, takes nothing off. A purchase without an amount
covers a need without one, and when an amount is needed later it is asked for.

Grotti tells people which apps keep a list up to date, with a link to them. If the app is disconnected, what it needed
stays on the list. When an app with the same name is let in on the list again, it goes on from there. If you change
the key of your app, take the old one away before the new one sends anything. While both are there they count as two
apps, and everything is needed twice.

## Acting for people without an account

A site for a camp or a club can let its own users shop from a Grotti list, without accounts in Grotti. Someone
with an account connects the site and gives it `people:act`. The site then says who does each thing:

```json
{ "acting_for": { "id": "the person's id on your site", "name": "Kim" } }
```

Grotti shows "Kim" together with the name of the app. Use the same `id` each time, so that Kim stays one person when
the name changes. The app still reaches only what was picked for it.
