# A “put it on my list” button in another app

How a recipe site, or anything else with ingredients, puts what is missing at home on someone's list in Grotti.
[The API](API.md) has the details of everything here. The examples use `https://grotti.example.org`.

- [What people see](#what-people-see)
- [Connect](#connect)
- [Choose a list](#choose-a-list)
- [See what is at home](#see-what-is-at-home)
- [Add what is missing](#add-what-is-missing)
- [When something goes wrong](#when-something-goes-wrong)

An app that keeps a list up to date by itself, such as a meal planner, should use
[`replace_needs`](API.md#keeping-a-list-up-to-date) instead.

## What people see

1. The first time, they give the address of their Grotti and approve your app there.
2. On a recipe, they choose the servings and press the button.
3. They choose a list, and see each ingredient with what is at home. What is missing is chosen from the start.
4. They press “Put 3 things on the list”.

## Connect

Follow [Asking a person](API.md#asking-a-person), with `scope=lists:add pantry:read`:

- `lists:add` lets the app see the names of the lists that the person picks and put things on them, but not read what is
  on them.
- `pantry:read` lets it compare with what is at home. It is optional.

The person can switch off either right, so look at `scope` in the answer with the tokens, or at `rights` from
`GET /api/me`.

Call Grotti from your server. A page in the browser cannot, since only the addresses for connecting answer other
sites. People type the address of their Grotti, so make sure that your server only asks public addresses.

## Choose a list

```sh
curl -H "Authorization: Bearer …" https://grotti.example.org/api/lists
```

`lists` has the ones that were picked for the app, with `id`, `name` and `household_id`. With `pantry:read`,
`GET /api/households` has the names of the households that were picked.

## See what is at home

A list with a `household_id` can be compared with that household's pantry. Send the whole recipe at once, already for the
servings that are wanted:

```sh
curl -H "Authorization: Bearer …" -H "Content-Type: application/json" \
  https://grotti.example.org/api/households/{household_id}/compare -d '{
    "ingredients": [
      { "name": "mandelmjöl", "amount": 3.5, "unit": "dl", "grams_per_dl": 40 },
      { "name": "mjölk", "amount": 12, "amount_max": 15, "unit": "dl" },
      { "name": "rundkornigt ris", "note": "grötris", "amount": 4, "unit": "dl" },
      { "name": "salt" }
    ]
  }'
```

Only `name` is needed. Leave out a field that you have nothing for, since `null` is an error. Write the amount and the unit
in their own fields, never in the name. `note` helps Grotti recognize the thing, and `grams_per_dl` is used when the
household has not said what it weighs.

```json
{
  "household_id": "8a44…",
  "ingredients": [
    {
      "id": "1",
      "name": "mandelmjöl",
      "thing_id": "8cd2…",
      "needed": { "amount": 3.5, "unit": "dl" },
      "state": "short",
      "at_home": [{ "amount": 100, "unit": "g" }],
      "places": ["Skafferiet"],
      "to_buy": { "amount": 1, "unit": "dl" }
    }
  ]
}
```

`id` is the number of the row that you sent, from 1.

| `state`   | What it means                         | Chosen from the start | What to add |
| --------- | ------------------------------------- | --------------------- | ----------- |
| `missing` | Not at home                           | Yes                   | `to_buy`    |
| `short`   | Some of it is missing                 | Yes                   | `to_buy`    |
| `some`    | At home, but nobody has said how much | No                    | `needed`    |
| `enough`  | Nothing has to be bought              | No                    | `needed`    |
| `always`  | The household always has it           | No                    | `needed`    |

`to_buy` and `needed` are `null` when the recipe has no amount. Then add only the name.

Without `pantry:read`, or for a list without a `household_id`, there is nothing to compare with. The same goes when the
answer is 404, since the household was not picked for the app. Choose every ingredient from the start instead, with its
whole amount.

## Add what is missing

```sh
curl -H "Authorization: Bearer …" -H "Content-Type: application/json" \
  https://grotti.example.org/api/lists/{list_id}/items -d '{
    "items": [
      {
        "name": "mandelmjöl",
        "amount": 1,
        "unit": "dl",
        "thing_id": "8cd2…",
        "recipe_name": "Glutenfria mandelscones",
        "recipe_url": "https://recipes.example.org/mandelscones",
        "recipe_private": false
      }
    ],
    "change": { "id": "a new UUID", "made_at": "2026-12-28T12:00:00Z", "seen": 0 }
  }'
```

- Give `thing_id` when the comparison had one, so that it becomes the same thing as in the pantry.
- `recipe_name` is shown on each thing. With `recipe_private`, others on the list see the name but not the address.
- With `change`, the same thing can be sent again if the answer is lost. It is done once for each `id`. An app that only
  adds has not seen what is on the list, so `seen` is 0.
- One call takes at most 200 things. Send more in several calls, each with its own `id`.

What is on the list already gets the amounts added up. Grotti shows the person's name, and that it was done through your
app. Link to `https://grotti.example.org/lists/{list_id}` when it is done.

## When something goes wrong

| Answer                            | What to do                                                                             |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| 401 `not_signed_in`               | [Renew](API.md#asking-a-person) once and try again. If that fails, ask them to connect |
| 403 `not_allowed`                 | The person has taken back a right. Ask them to connect again                           |
| 404 when adding, or 410 `deleted` | The list is gone, or no longer picked for the app. Read the lists again                |
| 200 with a change of `list_gone`  | The list had been deleted, and nothing was added. Read the lists again                 |
| 429, 5xx or no answer             | Keep what they chose, and send the same thing with the same `id` when they try again   |
