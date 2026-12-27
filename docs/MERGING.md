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
- **When** it was made, by the server's clock.
- **What they had seen**: the number of the last change they knew of.
- Its own number, `seq`, which the server gives it when it comes.

A change _knows_ an earlier one if its maker had seen that number, or if the same person made it before. The
same person can use several apps. `isSamePerson` tells.

## Lists

- **Ticks:** every person has their own tick. Taking ticks away only takes those that the person knew of, so a
  tick made meanwhile still counts. Adding more of something that is ticked puts it back among what is left, if
  the tick was known.
- **Amounts:** everything that is added is kept as its own part and added up. Writing the whole amount replaces
  the added parts that the writer knew of, and recipes keep only their names. If two people write it, the last
  one wins. It also goes before what another app needs.
- **Name and section:** each is by itself, and what was written last wins.
- **Comments:** all are kept.
- **The same thing added twice** becomes one item. It is the same if it is the same thing in the pantry, or else
  if the name is the same. The id that was not used goes in `also_ids` and still works.

## Taking something away

Removing, clearing and putting away are the same here.

- It is gone if whoever took it away knew everything that others had done to it.
- Otherwise it is kept, with a mark that says who took it away and what the others did. It does not matter which
  of them comes to the server first.
- The mark goes away when someone who knows of it chooses to keep or to remove.
- Of several removals, the last one is shown. One of them being made with full knowledge is enough.
- Someone who knows that it is gone brings it back by doing something to it, without a mark. Adding the same
  thing again makes a new item instead.
- Someone who adds the same thing without knowing that it is gone gets the mark.
- Keeping something that was cleared or put away also takes away its ticks, since more of it is wanted.

## The pantry

- **A count** says what there was at that moment. It replaces everything put in or taken out before it, whenever
  that is sent. What comes after it is added. The last count wins.
- **Moving** takes from one place and puts in another.
- **Used up** in one place works as taking something away, but only what others did in that place matters.
- **Name, note and the other details:** each is by itself, and what was written last wins.

## The same moment

If two things were written at the same moment, the one that knew of the other wins. If neither did, their values
decide: the one that comes last when both are written as JSON.

## What may depend on the order

Changes that were made without knowing of each other give the same result in whatever order they come. A test
plays random changes in random orders to check this. There are two exceptions, and nothing is lost in either:

- Someone removes a thing and adds the same thing again while offline. It becomes a new item, or a part of the
  old one if that was kept meanwhile.
- Someone moves everything from a place while others change what is there. What was there when the move came is
  moved.
