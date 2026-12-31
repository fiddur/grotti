# Lists that follow ICA

A list can be linked to one of someone's lists in ICA's app, so that the two stay the same. ICA has no official way in for
other apps. Grotti uses the same addresses as ICA's own app, so it can stop working whenever ICA changes something. The list
in Grotti then works as before, without the link.

![Linking a list on the web, how the link is doing, and signing in again](images/ica-web.png)

![The same in the Android app](images/ica-android.png)

## To begin with

1. The server has to be in Sweden, since ICA refuses everyone else. It is turned on under Server and Settings.
2. Open ICA in the menu of a list, and sign in with your personnummer and your ICA password. Someone who only uses BankID
   with ICA has to get a password there first.
3. Choose which ICA list it goes with, or let Grotti make a new one.

Anyone who sees a list may link it, through their own ICA account. The others see whose account it is, what the ICA list
is called and what ICA does not recognise. The one who linked it and those who may manage the list can take the link away, and both lists then keep what they have.

## What is saved

The password is sent to ICA once and never saved or logged. ICA answers with a key, which is encrypted with the
server's own key before it is saved. After five wrong tries in fifteen minutes, one has to wait.

The key is renewed every few minutes, and ICA takes each one only once. So a server that is told to stop first waits for a
new key that is on its way, eight seconds at most. ICA has no way to take a key back, so signing out of ICA deletes it here
and nothing more.

When ICA no longer takes the key, the links wait and the person gets a notice that asks them to sign in again. What changed
meanwhile is sent then.

## What goes where

| From Grotti to ICA                            | From ICA to Grotti           | Stays in Grotti                         |
| --------------------------------------------- | ---------------------------- | --------------------------------------- |
| Things that are left to buy, with the amounts | New things and their amounts | Comments, recipes and who did what      |
| Ticks                                         | Ticks                        | What there is enough of at home         |
| New names and amounts                         | New names and amounts        | What was ticked before the lists linked |
| What was removed or put away                  | What was removed             | Labels                                  |

- Things with the same name become one when the lists are linked, also when the pantry knows the thing by another name.
  Each list keeps its own name for it.
- ICA gets the Swedish name of a thing, when the [pantry has one](API.md#names-in-several-languages), so that its own app
  can sort it into the right department. A list in English can then follow an ICA list in Swedish. Write the Swedish name
  under Name and more on the page of the thing. When there is none, ICA gets what was written, or the main
  name if that was written in another language. When a thing gets another name, or is merged with one that has a Swedish
  name, its rows at ICA follow. Only a list that shows names as someone wrote them keeps the old one at ICA too, when it is
  the main name that has changed.
- Two rows that somebody [makes one](MERGING.md#making-two-rows-one) here become one in ICA too.
- What is left for next time, and that somebody is shopping, stays in Grotti. In ICA such a row is still left to buy. If
  someone ticks it off there, it is ticked off here too.
- When both sides changed the same thing, such as the amount, Grotti's change wins. Changes to different things about it
  are both kept.
- ICA has one amount for each thing. "2 dl" and "1 paket" of the same thing become `2 dl + 1 paket`.
- What is done in ICA shows as done by the person who linked the list, through ICA.
- If someone else has commented on a thing, removing it in ICA keeps it here with a mark, as when
  [two people do so in Grotti](MERGING.md). Removing it once more in ICA takes it off here too.
- A removal in ICA counts as made when Grotti last saw the row there, since ICA does not tell. What was done here after that
  goes before it.
- If five or more things that are not ticked vanish from ICA at once, and they are at least half of the list, Grotti waits three
  minutes and asks four times before it believes it. The same goes when ICA says that the whole list is empty and two or
  more things were on it, ticked or not. What is written there meanwhile with the same name is the same thing.
- If the answer from ICA lacks something that has to be there, such as the rows, their names or all of their amounts, nothing
  is changed on either side, and Grotti tries again more and more seldom.
- A row that ICA does not take is sent three times, then three times more as a new row. After that it rests until the thing
  changes.
- ICA takes a whole row at a time. If someone changes a row there in the very moment Grotti sends another change to it,
  theirs is written over.

## Names that ICA knows

As far as we have seen, ICA sorts a row into a department by its name alone, and only when the row is new. So:

- What you write on a linked list is completed with ICA's own names for goods, after what the household has. That goes for
  lists in Swedish and lists that show things as written. The same names are offered when you change the name of something
  there, and for the Swedish name of a thing in the pantry.
- When something gets another name here, it gets a new row in ICA. What someone has done to the old row meanwhile in ICA's
  app without a connection is then lost, such as a tick in the store.
- The page about the link tells what ICA has no department for, so that you can give it a name that ICA knows. When ICA got
  the name from the pantry, as from a list in English, the page leads those who see the pantry to the thing there, where its Swedish name is. Nothing
  is told when ICA has given no row a department.

The server reads ICA's goods when the first list is linked, and then once a week. When that fails the lists still follow
each other, and it tries again the next day.

## When

Grotti sends three seconds after the last change. ICA does not tell when something has changed there, so Grotti asks: every
30 seconds while someone has the list open, and otherwise every five minutes. When ICA does not answer it waits longer each
time, an hour at most. "Send and fetch now" does it at once.

If the ICA list has been gone for an hour, the link is taken away and the person gets a notice. The link also goes when
the person no longer sees the list here.

## Where it is

`apps/backend/src/services/ica.ts` speaks with ICA, `ica-rules.ts` decides what goes where, `ica-sync.ts` does one round,
`ica-links.ts` keeps the links, `ica-accounts.ts` the sign-ins, and `ica-rounds.ts` says when. No test asks the real ICA.
`testing/ica.ts` is a made-up one that answers as the real one did on 28 December 2026, except about its goods. The real
answer to that has not been seen, so `ica.ts` takes any list of at least a hundred things with names, and `ica-goods.ts`
keeps them. When there is none, the log tells the shape of the answer: the names of its fields and how many there are of
each, never what is in them.

`pnpm tryout:ica` links lists to it in a browser. `node tryouts/with-made-up-ica.ts` is a whole server that has it instead
of the real one, which the tests of the Android app use. The person there is 199001019802 with the password
`Långt lösenord 7`.
