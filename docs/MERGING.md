# How changes are merged

People change the same list at the same time, and some of them have no connection. These are the rules for what
comes out of it. They are written once, in `packages/shared/src/merge`. The server uses them to decide, and the
web app uses them to show changes that have not been sent yet on top of what the server last said. The Android
app has the same rules in Kotlin.

The cases in `merge-cases/` are for all three. A new rule gets a case there. Each case is a row of changes, in
the order the server gets them, and what the item or thing looks like in the end. Only the fields that are named
have to match.

## What a change carries

- **Who** made it.
- **When** it was made, by the server's clock. The server moves it to after the last change they had seen, if a
  slow clock says otherwise.
- **What they had seen**: the number of the last change they knew of.
- Its own number, `seq`, which the server gives it when it comes.

A change _knows_ an earlier one if its maker had seen that number, or if the same person made it before. The
same person can use several apps. `isSamePerson` tells.

## Lists

- **Ticks:** every person has their own tick. Taking ticks away only takes those that the person knew of, so a
  tick made meanwhile still counts. Adding more of something that is ticked puts it back among what is left, if
  the tick was known.
- **Left for next time:** every person has their own mark, as with ticks. Bringing an item back only takes the marks
  that the person knew of. Ticking it off, adding more of it, needing more of it or wanting it back after it was cleared
  takes the marks that were known too. Leaving something for next time does not count as doing something to it, so it
  does not keep an item that somebody else removed.
- **Shopping:** the last of the marks counts. An item is out of the way for those who had started to shop before it was
  left, and it is there for those who start later. So nothing has to be sent when a new trip begins, and it works
  without a connection.
- **Amounts:** everything that is added is kept as its own part and added up. Writing the whole amount replaces
  the added parts that the writer knew of, and recipes keep only their names. If two people write it, the last
  one wins. It also goes before what another app needs.
- **Name and section:** each is by itself, and what was written last wins.
- **Labels:** each label is by itself too. Two people can mark an item with one each, and it gets both. Whoever last marked it
  with a label, or took that one off, wins.
- **Another name** makes it the thing in the pantry with that name, or none. What another app needs stays the thing
  it was if nothing has the new name. The server does this, and the apps while a change waits, since they know the
  whole pantry.
- **A former name of the thing**, written by someone who did not know that the thing had got another, leaves the item with
  the thing. Someone who writes it after the thing was renamed means something else, so the item lets go of the thing.
  What is added by a former name goes on the row where that was written, or else is something new.
- **Comments:** all are kept.
- **The same thing added twice** becomes one item. It is the same if it is the same thing in the pantry, or else
  if the name is the same. The id that was not used goes in `also_ids` and still works. A section that someone
  has chosen, or taken away, is not changed by adding.
- **What another app needs** is kept up to date by that app. Needing more counts as doing something to the item, and
  puts it back among what is left if the app knew that it was ticked. Needing less does not, and neither does the
  same amount in another unit. When a removed item comes back, what it counted as bought is needed again, and the
  purchase is forgotten. When it comes back because the app needs more, what was bought still counts, and what people
  had added to it before it was bought is gone.
- **An app is not the person who connected it** when it sends what it needs. Neither knows what the other did unless
  they had seen its number. Whatever apps need or no longer need, they know of each other.

The server decides where each need goes when an app sends them:

- A need with the same key stays on its item, also when a person has given the item another name. If the app means
  something else by it now, it goes to another item, and what was bought for it is forgotten.
- A new need goes to the item on the list that is the same thing. If that has been bought and cleared but is still
  needed, by this app or another, it comes back with both.
- A need that has been bought and cleared stays away until the app needs more of it than what was bought and what is at
  home. It may go down and up, be left out and sent again, or change its unit. That it runs out at home does not
  bring it back.
- What an app with the same name had sent before it was disconnected becomes the app's own when it sends again, with
  what was bought.
- What was bought without an amount does not count when an amount is needed, whichever app needs it.
- If somebody has added the same thing after it was cleared, the needs move there when more is needed.
- If two items on the list have become the same thing in the pantry, the needs move to the first of them, so that
  what is at home counts once. An item that is ticked stays as it is, unless more is needed of it.
- An item that nobody needs any more is removed. It stays if it is ticked, and with a mark if somebody has commented
  on it, changed its name, section or labels, or chosen to keep it. The mark goes away if an app needs it again.
- What an app needs is remembered on a removed item for as long as the app sends it, also after 30 days. What was
  bought for a need that is no longer sent is forgotten after 30 days.

## Taking something away

Removing, clearing and putting away are the same here.

- It is gone if whoever took it away knew everything that others had done to it.
- Otherwise it is kept, with a mark that says who took it away and what the others did. It does not matter which
  of them comes to the server first.
- The mark goes away when someone who knows of it chooses to keep or to remove.
- Of several removals, the last one is shown. One of them being made with full knowledge is enough.
- Someone who knows that it is gone brings it back by doing something to it, without a mark. Adding the same
  thing again makes a new item instead.
- Someone who adds the same thing without knowing that somebody else took it away gets the mark. If they took it
  away themselves, with another app, it becomes a new item.
- What someone did later, with another app, goes before their own removal.
- **Putting away** counts in the pantry even if the item is kept, since it has been bought. If somebody else has put
  the same item away already, and the person did not know it, it is not counted again, unless someone ticked it off
  between the two times. It does not matter which of them comes to the server first. If the item is kept and
  somebody who knows it puts it away again, it has been bought again.
- Keeping something that was cleared or put away also takes away its ticks, since more of it is wanted.

## The pantry

- **A count** says what there was at that moment. It replaces everything put in or taken out before it, whenever
  that is sent. What comes after it is added. The last count wins.
- **Moving** takes from one place and puts in another. More than there is cannot be taken out, so what is put in
  later is all there.
- **Where in a place** a thing is, such as a box, is by itself: what was said last wins, and saying it does not change
  what was counted. Something with such a spot is there, also when nobody has counted it.
- **Moving everything** that is there but not counted moves it as not counted. The spot in the new place is the one that is
  given with the move, or else the one it had there.
- **Used up** in one place works as taking something away, but only what others did in that place matters, and
  only until then: counting, putting in, moving, and choosing to keep it. What is put in later is there without a
  mark, and a later count settles it. If two people use it up, and the later one did not know of something that was put in
  between, what was put in is there with the mark.
- **A place that is taken away** leaves what was there without a place. That is not something done to the thing, so
  it brings nothing back. What someone did to the thing in that place still counts against a removal by someone who did
  not know of it.
- **Name, note and the other details:** each is by itself, and what was written last wins. So is the name in each
  language. An empty one that is written last takes it away.
- **Every name that it was ever called** and is not called now is kept in `former_names`, also one that lost to a later one.
  So it does not matter in which order they came. Rows on lists keep what was written, and show what came instead.
- **The same thing added twice** becomes one thing. It is the same if the name of one is any name of the other. Two
  things that only have another name in common are not the same. The id that was not used goes in `also_ids` and
  still works. Adding one that is there already adds its names, and fills in what nobody has written: note, section,
  density and the name in a language. A name in a language that has one already goes among the other names. Someone who knows that it was removed makes a new thing.
- **What is put away** goes to the thing of the item, or else to the one with its name, by the same rule.
- **An amount for a place that is gone**, from someone who did not know that, is there without a place. If the thing
  is there without a place already, the amount is left out, since it may be the same one: what was in the place
  went there. This is for what is put in or added. A count of a thing in that place, or that it is used up there, is
  not made, and whoever did it is told so.

## Making two rows one

Someone can say that two rows on a list, or two things in the pantry, are the same. Only the server does this, in
`services/joining.ts`, so it needs a connection. The apps first send what is waiting about the two, and wait with the
merge if that does not work. It cannot be undone. One of them keeps its name and its id, and the other's id goes in
`also_ids`.

- **On a list** the amounts are added up, and every recipe and need comes along. A whole amount that somebody had written
  of one row counts beside what the other has. So a need from another app goes on counting when it changes. Only when both
  rows have a need, and one of them also has a whole amount, what is left to buy of the other is written as it is then.
  `merge-cases/joined.json` has the cases, which the Android app has to pass too, since the apps say what comes out of it
  before it is done.
- What is at home counts for a need from another app. So a guest on the list cannot make a row with a need one with a row
  that is something else in the pantry, or they would find out how much of that there is.
- It is ticked if both were. The apps only offer to merge what is ticked with what is ticked, and what is left with what
  is left.
- It is left for next time if both were.
- It has the labels of both.
- The row becomes the same thing as the one that is left, unless only the other is still in the pantry.
- **In the pantry** what there is in the same place is added up, and plenty of one is plenty of both. A place that only one
  of them is in stays as it is. If they were in different boxes, it is in both, but not in the box of one
  that is out. All names are kept, and one note comes after the other. The name in a language that both have is the one
  of the thing that is left, and the other's goes among the other names. A row that was written with the main name of
  either shows the name in the language of its list, when there is one.
- It is always at home if either was, and does not go into the pantry if either did not.
- What the one that is left lacks, such as a section, a density or a name in a language, comes from the other. Comments are
  kept from both.
- A mark on either, because somebody removed it, is taken away. Whoever merges them wants to have it.
- Merging on a list can **remember that they are the same**: the names then belong to one thing in the pantry. It takes
  that at least one of them is there. Merging in the pantry leaves the rows on the lists as they are, but they
  become the same thing, so what is at home counts for both.

### What was done without knowing of it

A change to one of the two, made by someone who did not know that they had become one, is only about that one.
`services/joined.ts` remembers how both were for as long as changes are kept, 30 days. It makes the change to the one it
was about, and passes on what that alters. The result is the same as if the change had come before the merge:

- A new amount or count replaces only what that one had, and the other's stays.
- Another box replaces only the one that it was in, and the amount stays.
- Removing it, clearing it or putting it away takes only its part from the row. If somebody else had changed that one, or
  an app needs more of it than it did, the row stays as it was, with a mark.
- When both are gone, so is the row. A change that brings one of them back brings back only that one, not ticked and with a
  mark, and what an app needed of it is needed again. If somebody who knew brings the row back, it is the one that went
  last.
- Adding or putting away one of them again goes by who removed that one, not by who removed the other. Whoever did not
  know that it was gone brings it back with a mark. Whoever had removed it themself only puts in what they add now, with
  the other one if that is there, and else as a new one.
- A mark that one of them was used up goes with it when it is removed, so what there is of the other stays. It is there
  again if that one is brought back, unless somebody has counted since.
- A mark is about one of them. It stays while the other is changed, and goes when that one is gone.
- The row is ticked when both have been ticked, and what is left is ticked when the other is gone. When somebody who knew
  adds more to the row or takes away its tick, neither of the two counts as ticked any longer. It is the same with what is
  left for next time.
- When somebody who knew wants to keep the row, the one that the mark was about is kept.
- What an app needs is about the one it needs it of. When it needs more of one that was ticked or bought, that one is left to
  buy again, whatever happens to the other.
- Changing a name, a section, a label or a note is about the row that is left. New other names do not take away the name of the one
  that is gone.

What somebody who knew writes after the merge stands. A count of the thing is not changed by a count of one of the two, and
an amount for the whole row only gets more beside it if the other was written later.

## The same moment

If two things were written at the same moment, the one that knew of the other wins. If neither did, their values
decide: the one that comes last when both are written as JSON. For the whole amount that is amount, unit and id,
and for a count level, amount, unit and who counted.

## What may depend on the order

Changes that were made without knowing of each other give the same result in whatever order they come. A test
plays random changes in random orders to check this. These are the exceptions, where what comes first to the
server decides:

- Someone removes a thing and adds the same thing again while offline, or adds it with one app and clears it with
  another. It becomes a new item, or a part of the old one if that was kept meanwhile. So it is with a thing in the
  pantry too, and with one of two that have become one, where it becomes a part of the one that is left. What others then
  do to the old one without knowing that, such as counting or removing it, is then done to the new.
- Someone changes the name of an item while somebody else adds more under the old name. It becomes a part of the
  item with the new name, or an item of its own.
- Two people add the same thing with different sections, or as different things in the pantry. The first one
  counts. The same goes for the note, section, density and names in other languages of a thing in the pantry.
- Someone changes the names of a thing while somebody else adds the same thing. It may become a thing of its own,
  or one without the names that were added.
- Someone brings back what was taken away while somebody else, who does not know that it was gone, changes it. It
  is there either way, with or without a mark.
- Someone moves everything from a place, or takes a place away, while others change what is there. What was there
  when the move came is moved. If somebody else then uses up what was there without a place, without knowing that, what
  was moved there is used up too.
- One of two things that have become one is removed, somebody counts, uses up or moves what is there without a place, and
  then a place is taken away. If the one that was removed comes back, what it had in that place is not there.
- Somebody uses up what there is of two things that have become one, and somebody else, who does not know that they have,
  moves everything of one of them. What they moved is in the new place.
- Two people put the same item away with different amounts or places. The first one counts.
- Someone uses up one of two things that have become one, while somebody else has counted it, and one of the two is counted
  again. What there is comes out the same, but the mark may be missing.
- Two rows become one while somebody else adds more under the name that is gone. It becomes a row of its own, unless the
  name is remembered in the pantry. If they add it with the same id as before, it counts again. The same goes for either
  name when both have been put away as different things.
- Two things become one while somebody else buys one of them, and its name has been changed, or is only another name of
  both. What is put away may then be taken for the other one, so a later count of either comes out wrong.
- Two rows become one, with their names remembered in the pantry, while somebody else buys one of them. What is at home
  of both then counts for the one that was bought, so more of what an app needs may stay on the list than has to.
- Someone clears an item that another app needs while somebody else puts it away. If it is cleared first, it counts
  both as bought and as at home.
- One person uses two apps, and one of them is offline. What they put away with both is counted once.
