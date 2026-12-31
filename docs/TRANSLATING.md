# Translating Grotti

Everything that Grotti says is in the folder [`languages`](../languages), in one file for each language: what stands in
the web app, in the Android app and in emails, and the names of units. `en.json` is the original. What a language does
not have yet is shown in English, so a translation can be used before it is finished.

## Add a language

You need Node 24 and pnpm, and the steps under "Work on it" in the [README](../README.md). The example is German.
Use the [tag](https://en.wikipedia.org/wiki/IETF_language_tag) of your language, with a region only if it matters, such
as `pt-BR`.

1. `pnpm languages de` makes `languages/de.json`, with every text empty.
2. Write `language_name` first: what the language calls itself, such as Deutsch. That is what people choose.
3. Translate, with `en.json` beside it. The texts have the same names in the same order in both.
4. `pnpm languages de` tells what is left, and what is wrong. Run it as often as you like.
5. `pnpm generate` tells the server and both apps about the language.
6. `pnpm check && pnpm test`, and then [look at it](#look-at-it).
7. Make a pull request to `develop`.

If you cannot run this, a pull request with only the file is welcome too. Someone else does the rest.

To go on with a language that is there, do the same from step 3. After a new version, `pnpm languages` tells what each
language lacks, and `pnpm languages de` adds the new texts to the file, empty.

The files are nested JSON with texts in ICU MessageFormat, which services for translators such as
[Weblate](https://docs.weblate.org/en/latest/formats/json.html) can work with.

## How a text is written

**Names in braces** are filled in by Grotti. Keep them as they are, and put them where your language wants them:

```json
"left_of": "{left} left, {ticked} ticked off"
"left_of": "Noch {left}, {ticked} abgehakt"
```

**What depends on a number** has one text for each form that the language has. `#` is the number:

```json
"things_count": "{count, plural, one {# thing} other {# things}}"
"things_count": "{count, plural, one {# rzecz} few {# rzeczy} many {# rzeczy} other {# rzeczy}}"
```

The names of the forms are `zero`, `one`, `two`, `few`, `many` and `other`.
[Which ones a language has](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html) is
decided by Unicode, and `pnpm languages de` tells when one is missing. `other` always has to be there. When the number
does not matter in your language, write the text without them: `"{count}個"`. A form can only be used where English has
one. If you need one somewhere else, ask for it in an issue.

**Quotation marks and apostrophes** are those of your language, such as „…“ and ’. A straight `'` is a sign in ICU
MessageFormat, so it may not be used.

## What the areas are

The texts are grouped by where they are shown. The name of a text often says more, and searching for it in `apps/web/src`
and `apps/android/app/src/main` finds the place.

| Area                                                                         | What it is                                                                                 |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `home`, `lists`, `pantry`, `recipes`, `household`, `join`, `account`, `apps` | The pages for these                                                                        |
| `ica`                                                                        | Linking a list to one in ICA, the Swedish grocery chain. Only servers in Sweden can use it |
| `merging`                                                                    | Making two rows into one, on a list or in the pantry                                       |
| `sections`                                                                   | The parts of a store that a list is sorted by                                              |
| `labels`                                                                     | What things on a list can be marked with, to start with                                    |
| `sign_in`                                                                    | Signing in, and the first start of a server                                                |
| `admin`                                                                      | What the superadmin sees                                                                   |
| `navigation`, `forms`, `versions`                                            | The menu, buttons and errors that are the same everywhere, and new versions                |
| `mails`                                                                      | Emails. An empty line starts a new paragraph                                               |
| `legal`                                                                      | [Privacy and terms](#privacy-and-terms)                                                    |
| `android`                                                                    | What only the Android app says, also in Android's own menus and notifications              |
| `units`, `written`                                                           | [Units](#units)                                                                            |

A household gets the names in `sections` and `labels` when it is made, in the language of whoever makes it. Everyone then
sees them in their own language, or in that of the list if it has one, since Grotti knows them by these names. So do not
change one that is in use without need: a section or a label that has the old name is shown with it to everyone. When a
household has the same one in two languages, both are shown as they are saved.

### Units

`units` has the short name of each unit, as it stands after a number: "2 cans", "3 dl". `written` has what people may
write for the same unit, with commas between, as they would in a recipe or in a hurry: full names, short names, one and
several. Capitals and full stops do not matter.

`krm`, `tsk` and `msk` are the Swedish measuring spoons of 1, 5 and 15 ml. `tsp`, `tbsp`, `floz` and `cup` are the
American ones. If your language has no word of its own, use the most common short name.

`written_about`, `written_to` and `written_of` are the small words around an amount: "about 2", "2 to 3", "3 slices of
bread". Use commas here too, if there are several. `written_of` only counts in small letters, so that "de" in Spanish does
not take the first word of De Cecco.

Grotti understands the words of every language at once, since a Swedish recipe can be added by someone who reads English.
So a word may not mean one unit in your language and another one in another, and two units may not have the same name.
`pnpm languages de` tells when they do. Leave the word out of `written`. In `units`, use another word, such as Schachtel
for a box when Packung is a packet, or leave it empty.

### Privacy and terms

People have to be able to trust these. Say exactly what the English text says, not more and not less, even if it could be
put more beautifully. Whoever runs a server answers for them.

## The words Grotti uses

Use the same word for the same thing everywhere. Choose the everyday word, the one people would use in their own kitchen.

| English                     | Swedish                    | What it means                                                                                             |
| --------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------- |
| household                   | hushåll                    | Those who live together, or shop together. It has a pantry and lists                                      |
| pantry                      | skafferi                   | Everything that the household keeps at home, also in the fridge and the freezer. Not a piece of furniture |
| thing                       | vara                       | Something on a list or in the pantry: food, but also soap and light bulbs                                 |
| place                       | plats                      | Where things are kept, such as the fridge or a shelf                                                      |
| section                     | avdelning                  | A part of a store, such as dairy                                                                          |
| store                       | butik                      | Where people shop                                                                                         |
| tick off                    | bocka av                   | Mark that something is in the basket                                                                      |
| shop                        | handla                     | Be in the store with the list. A list that somebody shops from is shown by section                        |
| next time                   | nästa gång                 | The next time that somebody shops. What is left for next time stays on the list                           |
| put in the pantry           | lägga i skafferiet         | Move what was bought from the list to its place in the pantry. The button says where things go            |
| runs the household          | ansvarig                   | May invite and remove people, and change places. Not who does the housework                               |
| server                      | server                     | The Grotti that people have connected to                                                                  |
| runs the server, superadmin | driver servern, superadmin | Whoever has installed Grotti and decides how it is set up                                                 |
| looks after the server      | administrera servern       | What admins, and apps that they let in, do with its users and settings                                    |
| app                         | app                        | Another program that is connected to Grotti, or Grotti on the phone                                       |

Byggvir, Grotti and ICA are names. Keep them, but bend them as your language does. For passkey, use the word that phones
use in your language. Phones in Swedish have not agreed on one, so there it is passkey.

Speak to people as a friend would. Use the informal word for "you" if your language has one. Say what happens and what to
do, in short, whole sentences. Buttons say what they do.

### In Swedish

- Things are "varor", so that "den" is always right: "Den är slut".
- Say "du" to one person, and "ni" about what the household does together.
- "Skapa" a list, a link or a key, "ansluta" an app or a Byggvir, but "koppla" a list to one in ICA. "Logga in på" the
  phone and "spara på" it. What goes both ways is "synkat".
- Names that people have chosen do not bend. Put a place in brackets, "400 g hemma (Kylskåpet)", since nobody knows
  whether it is "i" or "på", and write "Plats för {name}" rather than "{name}s plats".
- "Androidappen" and "Androidtelefon" are one word. "E-post" is the way, "ett mejl" is what is sent.
- A space before the dots in "Hämtar …", and ”these” quotation marks.

## Look at it

```sh
pnpm dev:backend
pnpm dev:web
```

Open http://localhost:5173. The first start asks for the setup code that the backend writes. Then choose the
language on the account page. Look at a narrow window too, since long words may not fit. In the Android app, the language
is chosen in the same way, and [The Android app](ANDROID.md) tells how to build it.

## What is not in the files

- Dates, times, numbers, and "A, B and C" come from the browser and the phone, which know most languages.
- What is new in each version is written in Swedish and English. Other languages see the English.
- What people have named things stays as they wrote it.
- What programs read, such as the descriptions of the API and the tools for assistants, is only in English.
- Languages that are written from right to left have not been tried yet. Make an issue if you want to help with one.

## Change what Grotti says

For those who build Grotti:

- A new text goes in its area in `en.json` and in `sv.json`, which both have to be complete. Its name says what it is for,
  in `snake_case`, is not used in any other area, and is no word in Kotlin or Java. The apps build no sentences out of
  pieces, since the order is not the same in every language.
- The web app uses it with `say('left_of', { left, ticked })`, the server with `sayIn(lang)`, and the Android app with
  `stringResource(R.string.left_of, left, ticked)`. A text with a plural is `pluralStringResource(R.plurals.things_count,
  count, count)`. Android gets its texts when it builds.
- Android gives values by order, not by name. When there are two or more, `pnpm generate` writes the order in
  `apps/android/arguments.json`. Change it there if the app gives them in another.
- When a text gets another meaning, give it a new name. Otherwise the other languages go on saying the old thing.
- `pnpm generate` after a new language, or a new text in the Android app.
