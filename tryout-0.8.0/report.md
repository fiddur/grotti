## Tryout of 0.8.0

**The fault I found is mended in 4c34fe9, and I found nothing else that should stop the release.** The first part below is about the mend. The rest was tried on fcf962b.

### The mend, tried on 4c34fe9

- **Rows for "Next time" in the Android app:** 21 things with and without amounts, comments, recipes, long names and an app's needs, all marked for next time. No name, amount, mark or recipe label is missing or cut at 390 dp in light and dark, 320 dp in Swedish, on a wide screen and with text at 1.5 times the size.
- **On the way:** the first mend, 8c8e7d8, brought the names back but could drop the recipe's label when the mark came. In 0.7.2 and fcf962b, the last labels of a thing in several recipes could be missing too. Both are mended in 4c34fe9.
- **The changed screens in the Android app:** all six variants again, all right.
- **Two buttons on the web:** "Put in the pantry" under "All done" ignores a press just as it comes, and "Sign in" on the ICA line ignores one just as the card pushes it down. Both work 0.8 s later, and "Put in the pantry" also works from the keyboard.
- **Left for later:** some rows grow when somebody else puts a thing off. It is 10 dp for what an app needs, 2 dp for a comment with a recipe, and one line for a thing with one recipe.

![A list before and after everything was marked for next time, in light, dark and at 320 dp in Swedish](https://raw.githubusercontent.com/fiddur/grotti/bcede8931d703a72f334f2226ba2aeb48d93936d/tryout-0.8.0/next-time-rows-4c34fe9.jpg)

---

# The first tryout, on fcf962b

Everything but one thing worked, in light and in dark.

### The fault, now mended: empty rows in the Android app

When a list is open at home, a thing marked "Next time" can show only its ring and its arrow. The name, the mark and the amount are all gone. In this tryout every such thing with an amount was empty, on phones and on a wide screen, in light and dark. "Rapsolja med smak av smör" was empty without an amount too, while "Lättmjölk" without one was right.

![The same list before and after four things were marked for next time](https://raw.githubusercontent.com/fiddur/grotti/e9e808573958c209833900f24610205a307bc3a3/tryout-0.8.0/next-time-mark-fault.png)

- **It is not new.** 0.7.2 shows the same empty rows with the same list. It matters more now, because the card after Done leads to the list where the names are missing.
- **Cause:** `NameAndMore` in `ui/ItemRow.kt` lays the name, the mark and the amount in a `FlowRow`, inside a row with its height from `IntrinsicSize.Min`. With that height taken away, all the texts are there.
- **Why the tests are green:** the milk in `TripTest` has a short name and no amount. The tests also find a text that is 0 by 0 in size.
- **A mend that worked here:** the name and amount on one row, the mark on a line under them. I tried it at 390 dp in light and 320 dp in dark. It is a suggestion that nobody has reviewed.

![The same list with the mend, before and after, and at 320 dp in Swedish](https://raw.githubusercontent.com/fiddur/grotti/e9e808573958c209833900f24610205a307bc3a3/tryout-0.8.0/next-time-mark-mended.png)

I saw this with the app run without a phone (Robolectric). The short case looks the same there as on CI's emulators, but nobody has looked at the empty rows on a real phone.

### What was tried

**Light and dark, web.** About 145 screens each at 390 and 1280 px, the new parts also at 800 px, and at 320 px in Swedish. I measured the contrast of every text, field and icon. No text that is in use is under 4.5:1 (3:1 for large text), and no icon is under 3:1. Only switched-off buttons and fields are lower. The new parts, light / dark:

| Part | Light | Dark |
| --- | --- | --- |
| Edge around "Next time" and Undo | 3.0 | 4.0 |
| Line under a row that is about to move | 9.6 | 3.5 |
| Edge of a chosen button | 7.5 | 4.4 |
| Section heading | 7.0 | 9.6 |
| Text of the thin ICA line | 7.8 | 8.4 |
| White on the red buttons | 7.8 | 5.6 |

In light, the fill of a chosen button is almost the same as what is around it. The edge is what shows the choice, and it does so clearly.

![Shopping on the web in light and dark](https://raw.githubusercontent.com/fiddur/grotti/e9e808573958c209833900f24610205a307bc3a3/tryout-0.8.0/web-shopping.jpg)
![After Done, and a thing in the pantry, on the web in light and dark](https://raw.githubusercontent.com/fiddur/grotti/e9e808573958c209833900f24610205a307bc3a3/tryout-0.8.0/web-done-and-thing.jpg)

**Light and dark, Android.** The changed screens at 390 dp, at 320 dp in Swedish and on a wide screen, and CI's emulator pictures for the ICA line, recipes and kept things. All right, apart from the empty rows.

![Shopping in the Android app in light and dark](https://raw.githubusercontent.com/fiddur/grotti/e9e808573958c209833900f24610205a307bc3a3/tryout-0.8.0/android-shopping.jpg)

**Nothing moves under a finger, web.** Two people on the same list, in Chromium, with the message, Show, the sticky headings and the line also tried in Firefox and WebKit.
- Rows moved 3.7 s after the last touch, as the line reached its end. A new touch started the line again.
- Undo stands exactly where "Next time" stood.
- Rows in view stayed when three things were added above them.
- 48 taps while another person changed the list, in Firefox and WebKit: none landed on another row.

**Updating from 0.7.2.** Open pages in Firefox and WebKit, each with three changes waiting, sent them all within 14 s after the server was back, and became 0.8.0 by themselves. A page in the middle of shopping kept its two ticks and its "next time". The database was whole afterwards.

**CI.** All checks on fcf962b are green.

### Small things, none of which need to stop the release

1. **Web at 320 px, Swedish:** a name beside "Nästa gång" and an amount gets about 36 px, so "Havredryck" breaks into four pieces. It was narrow in 0.7.2 too, and is now 6 px narrower. The mark under the name would mend this as well.
2. **Android at 320 dp, Swedish:** the button "Flytta" on a thing's page breaks as "Flytt/a".
3. **Web:** when somebody gives a thing far above a name of several lines, the rows in view move down by 43 to 66 px. 0.7.2 does the same.
4. **Web on a phone:** the page "Add to the list" can be pushed 7 px sideways when something under "You often buy" is on the list already. That code has not changed since 0.7.2.
5. **Firefox with touch:** a press of about 0.4 s on a row while shopping does nothing. Known since 0.7.0.

### Not tried

A real phone, a real iPhone, a screen reader, the real ICA and Byggvir, and larger text in the Android app other than on the list's rows. Updating the Android app itself was only tried by CI.

---
_Generated by [Claude Code](https://claude.ai/code)_
