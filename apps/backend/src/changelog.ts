import type { Release } from '@grotti/shared'

export const releases: Release[] = [
  {
    version: '0.9.0',
    date: '2026-12-31',
    notes: [
      {
        sv: 'När du planerar en lista bockar du inte av längre, du väljer. Tryck på rutan framför en eller flera varor, så visas längst ner vad du kan göra med dem: märka dem, lägga dem i skafferiet eller ta bort dem. Inget försvinner av sig självt. I butiken, när du har tryckt på ”Handla”, bockar du av som förut',
        en: 'When you plan a list you no longer tick things off, you select them. Press the box in front of one or more things, and what you can do with them shows at the bottom: label them, put them in the pantry or remove them. Nothing goes away by itself. In the store, once you have pressed “Shop”, you tick off as before',
      },
      {
        sv: 'Märk varor med etiketter, till exempel ”Behövs nu” och ”Om det finns”. Etiketten är en emoji bredvid varans namn, så att raden inte tar mer plats, både hemma och i butiken. I ICA:s app syns den inte. Varje hushåll har sina egna etiketter, och de ansvariga väljer namn och emoji på hushållets sida',
        en: 'Mark things with labels, such as “Needed now” and “If found”. The label is an emoji beside the name of the thing, so that the row takes no more room, both at home and in the store. It does not show in ICA’s app. Each household has its own labels, and those who run the household choose names and emojis on its page',
      },
      {
        sv: 'Tar du bort något du har valt kan du ångra det i tio sekunder',
        en: 'When you remove what you have selected, you can undo it for ten seconds',
      },
      {
        sv: 'Assistenter och andra appar kan märka varor och ändra hushållets etiketter',
        en: 'Assistants and other apps can label things and change the labels of a household',
      },
    ],
  },
  {
    version: '0.8.0',
    date: '2026-12-29',
    notes: [
      {
        sv: 'Kortet om vad som ligger i vagnen kommer när du trycker på ”Klar”, inte varje gång du öppnar listan. ”Handla” är den gula knappen på listan igen',
        en: 'The card about what is in the cart comes when you press “Done”, not every time you open the list. “Shop” is the yellow button on the list again',
      },
      {
        sv: 'I butiken står avdelningens namn kvar högst upp medan du bläddrar, med hur många varor som är kvar i den. Det som inte har någon avdelning står först, så att du inte går förbi det',
        en: 'In the store the name of the section stays at the top while you scroll, with how many things are left in it. What has no section comes first, so that you do not walk past it',
      },
      {
        sv: 'Lägger någon till något medan du handlar får du veta det längst ner på sidan. Tryck på ”Visa”, så ser du var på listan det står',
        en: 'When somebody adds something while you shop, you are told at the end of the page. Press “Show” to see where on the list it is',
      },
      {
        sv: 'När du har bockat av något eller sparat det till nästa gång visar en linje under raden hur länge den står kvar, och på samma plats finns ”Ångra” för det du sparade',
        en: 'When you have ticked something off or left it for next time, a line under the row shows how long it stays there, and “Undo” is in the same place for what you left',
      },
      {
        sv: 'En tunn linje på varje rad visar var du bockar av och var du öppnar varan. Knappen för nästa gång syns tydligare i butiken',
        en: 'A thin line on each row shows where you tick it off and where you open the thing. The button for next time is easier to see in the store',
      },
      {
        sv: 'På telefonen står det kortare vem som gjorde vad och när, så att det får plats på raden. På varans sida är ”Bocka av” den gula knappen medan du handlar',
        en: 'On the phone it says in fewer words who did what and when, so that it fits on the row. On the page of a thing, “Tick it off” is the yellow button while you shop',
      },
      {
        sv: 'När ICA vill att du loggar in igen står det på en smal rad på listan, med ”Logga in” bredvid. De andra ser vem det är som behöver logga in',
        en: 'When ICA wants you to sign in again, it says so on one thin row on the list, with “Sign in” beside it. The others see who it is that has to sign in',
      },
      {
        sv: 'På telefonen får skafferiet mer plats: knapparna för att inventera och lägga till står högst upp, sökfältet ligger under dem, och vyn och rummen delar på en rad. I Androidappen täcker ingen knapp raderna längre',
        en: 'On the phone the pantry gets more room: the buttons to count and to add are at the top, the search field is right below them, and the view and the rooms share one row. In the Android app no button covers the rows any more',
      },
      {
        sv: 'På en varas sida i skafferiet ligger ”Slå ihop med en annan” och ”Ta bort” nu under de tre prickarna högst upp, så att du inte kommer åt dem av misstag',
        en: 'On the page of a thing in the pantry, “Merge with another” and “Remove” are now under the three dots at the top, so that you do not press them by mistake',
      },
      {
        sv: 'Skriver du en mängd på något som är slut visas det direkt att det finns. När något är slut är fältet för mängden nedtonat',
        en: 'When you write an amount for something that is out, it shows at once that there is some. While something is out, the field for the amount is dimmed',
      },
      {
        sv: 'Det du har valt, till exempel en vy, ett rum eller hur mycket det finns, är grönt med en kant både i Androidappen och på webben. Det gula är kvar för det viktigaste på sidan',
        en: 'What you have chosen, such as a view, a room or how much there is, is green with an edge both in the Android app and on the web. The yellow is kept for what matters most on the page',
      },
      {
        sv: 'När du lägger varor i skafferiet i telefonens webbläsare står mängden bredvid namnet, med platsen under, som i Androidappen',
        en: 'When you put things in the pantry in the browser of a phone, the amount is beside the name and the place below, as in the Android app',
      },
      {
        sv: 'På webben visar ett recept först det som saknas och sedan det ni har, och när du har lagt till något står det ovanför knappen, där det syns',
        en: 'On the web a recipe first shows what is short and then what you have, and when you have added something it says so above the button, where you see it',
      },
      {
        sv: 'På webben i telefonen visar listen överst din bild i stället för hjulet. Kör eller administrerar du servern finns knappen Server nu på din kontosida',
        en: 'On the web on a phone, the top bar shows your picture instead of the wheel. If you run or administer the server, the Server button is now on your account page',
      },
      {
        sv: 'Kontosidan på webben börjar med dig: bild, namn och språk, sedan hur du loggar in och sedan inloggningen på telefonen',
        en: 'The account page on the web starts with you: picture, name and language, then how you sign in, and then signing in on your phone',
      },
      {
        sv: 'Förslaget på startsidan att hämta Androidappen går att stänga, och visas inte på iPhone och iPad',
        en: 'The offer of the Android app on the start page can be closed, and is not shown on an iPhone or iPad',
      },
      {
        sv: 'När Androidappen frågar innan något tas bort har knappen som gör det en varningsfärg, och Avbryt är inte längre den gula knappen',
        en: 'When the Android app asks before something is removed, the button that does it has a warning color, and Cancel is no longer the yellow one',
      },
      {
        sv: 'I Androidappen syns namn och mängd igen på varor som är sparade till nästa gång. De kunde försvinna från raden på listan hemma',
        en: 'In the Android app the name and the amount show again on things that are left for next time. They could be missing from the row on the list at home',
      },
    ],
  },
  {
    version: '0.7.2',
    date: '2026-12-29',
    notes: [
      {
        sv: 'När du går tillbaka i Androidappen glider hela sidan ut åt höger, och sidan du kom från ligger stilla under den. Från Android 16 följer den med fingret när du sveper. Förr låg den ena sidan halvt genomskinlig ovanpå den andra. En sida som öppnas kommer in från höger',
        en: 'When you go back in the Android app, the whole page slides out to the right, and the page you came from lies still under it. From Android 16 on it follows your finger when you swipe. Before, one page lay half transparent on top of the other. A page that opens comes in from the right',
      },
      {
        sv: 'Uppdaterar du Androidappen flera versioner på en gång får varje versions nyheter en egen rubrik, med den senaste först. Det syns från och med nästa uppdatering. Förr stod allt under den senaste versionen',
        en: 'When you update the Android app several versions at once, the news of each version gets a heading of its own, newest first. You will see it from the next update on. Before, all of it stood under the latest version',
      },
    ],
  },
  {
    version: '0.7.1',
    date: '2026-12-29',
    notes: [
      {
        sv: 'När två varor har slagits ihop medan någon annan var utan nät blir det rätt mängd på listan och i skafferiet, också om den personen tog bort en av dem eller markerade den som slut. Förr kunde varan som blev kvar visas som slut, eller så kom det som hade tagits bort tillbaka',
        en: 'When two things have been merged while somebody else was without a connection, the amounts on the list and in the pantry come out right, also if that person removed one of the two or marked it as out. Before, the one that was left could be shown as out, or what had been removed could come back',
      },
      {
        sv: 'På webben står ”Slå ihop med en annan” kvar på varans sida när någon annan bockar av den, så att inget flyttar sig under fingret',
        en: 'On the web, “Merge with another” stays on the page of a thing when somebody else ticks it off, so that nothing moves under your finger',
      },
      {
        sv: 'I Androidappen kan du inte längre bli kvar som halvt inloggad när du öppnar en länk till en annan server just som en inloggning blir klar',
        en: 'In the Android app you can no longer end up half signed in when you open a link to another server just as a sign-in is finishing',
      },
      {
        sv: 'När en plats i skafferiet tas bort följer det som någon hade räknat där med, också om någon annan utan nät tog bort varan',
        en: 'When a place in the pantry is taken away, what somebody had counted there is kept, also if somebody else without a connection removed the thing',
      },
      {
        sv: 'I Androidappen kommer kortet om vad som ligger i vagnen också när du öppnar en lista som just håller på att hämtas',
        en: 'In the Android app the card about what is in the cart also comes when you open a list that is just being fetched',
      },
      {
        sv: 'Om servern har varit borta en stund medan du har Grotti öppet skickas det du har bockat av inom en kvarts minut efter att den är tillbaka. Förr kunde det ta en hel minut',
        en: 'If the server has been away for a while with Grotti open, what you have ticked off is sent within a quarter of a minute after it is back. Before, it could take a whole minute',
      },
      {
        sv: 'Om två personer markerar samma vara som slut, och någon lägger in mer av den däremellan utan att den andra ser det, finns det som lades in kvar. Förr kunde det försvinna',
        en: 'If two people mark the same thing as out, and somebody puts in more of it in between without the other seeing it, what was put in stays. Before, it could disappear',
      },
    ],
  },
  {
    version: '0.7.0',
    date: '2026-12-29',
    notes: [
      {
        sv: 'Tryck på ”Handla” i butiken, så visas listan avdelning för avdelning i er butiksordning. Då räcker det att trycka var som helst på raden för att bocka av, och håller du på en rad öppnas varan. När du trycker på ”Klar” kan du lägga det som ligger i vagnen i skafferiet',
        en: 'Press “Shop” in the store, and the list is shown section by section in your store order. Then you can press anywhere on a row to tick it off, and hold a row to open it. When you press “Done” you can put what is in the cart in the pantry',
      },
      {
        sv: 'Är något slut, eller kan det vänta, trycker du på pilen på raden. Varan läggs undan till nästa gång någon handlar, men står kvar på listan',
        en: 'If something is sold out, or can wait, press the arrow on the row. It is put aside until the next time somebody shops, but stays on the list',
      },
      {
        sv: 'De andra ser att du handlar just nu. Det de lägger till medan du är i butiken hamnar i sin avdelning hos dig',
        en: 'The others see that you are shopping. What they add while you are in the store turns up in its section on your screen',
      },
      {
        sv: 'När du inte handlar står listan i bokstavsordning, så att det är lätt att se om något redan finns där. Vill du hellre ha den i den ordning varorna lades till väljer du det i listans meny',
        en: 'When you are not shopping the list is in alphabetical order, so that it is easy to see if something is on it already. If you would rather have it in the order things were added, choose that in the list’s menu',
      },
      {
        sv: 'Under ”Dina uppgifter” står det nu att andra på listan ser när du handlar från den, och hur länge det sparas',
        en: 'Under “Privacy” it now says that others on the list see when you shop from it, and how long that is kept',
      },
      {
        sv: 'Du kan ha en bild i stället för en bokstav i en cirkel. Välj en på din kontosida, på webben eller i Androidappen. Loggar du in med Google visas bilden därifrån från och med nästa gång du gör det, om du inte har valt något annat. Sidan ”Dina uppgifter” säger vad som sparas och vem som ser det',
        en: 'You can have a picture instead of a letter in a circle. Choose one on your account page, on the web or in the Android app. If you sign in with Google, the picture from there is shown from the next time you do, unless you have chosen something else. The page “Privacy” tells what is saved and who sees it',
      },
      {
        sv: 'En lista som är kopplad till ICA blir lika på båda sidor, också när ICA har svarat dåligt flera gånger i rad eller när en vara ändras på båda håll samtidigt. Har du listan öppen ser du genast om kopplingen krånglar',
        en: 'A list that is linked to ICA ends up the same on both sides, also when ICA has answered badly several times in a row, or when a thing is changed on both at once. If you have the list open, you see at once when something is wrong with the link',
      },
    ],
  },
  {
    version: '0.6.0',
    date: '2026-12-28',
    notes: [
      {
        sv: 'Varorna i skafferiet ligger också kvar medan du använder det, som raderna på en lista. Det som någon annan lägger till medan du har skafferiet öppet hamnar sist, och ett tryck på något som just har flyttat sig gör ingenting',
        en: 'The things in the pantry also stay where they are while you use it, like the rows of a list. What someone else adds while you have the pantry open goes last, and pressing something that has just moved does nothing',
      },
      {
        sv: 'En vara i skafferiet kan ha ett namn på varje språk, och en lista kan visas på svenska eller engelska. Samma skafferi kan då ha en lista på varje språk, och ICA får det svenska namnet. Språket väljer du under Namn, sortering och språk i listans meny',
        en: 'A thing in the pantry can have a name in each language, and a list can be shown in Swedish or English. The same pantry can then have a list in each, and ICA gets the Swedish name. You choose the language under Name, sorting and language in the list’s menu',
      },
      {
        sv: 'En lista som är kopplad till ICA föreslår ICA:s egna varunamn när du skriver, så att ICA vet var i butiken varan finns. Under ICA i listans meny står det vad ICA inte känner igen',
        en: 'A list that is linked to ICA suggests ICA’s own names for goods as you write, so that ICA knows where in the store they are. Under ICA in the list’s menu you see what ICA does not recognise',
      },
      {
        sv: 'Android-appen försöker en gång till när servern inte svarar, och sidan med borttagna listor har fått knappen ”Försök igen”',
        en: 'The Android app tries once more when the server does not answer, and the page with deleted lists has got a “Try again” button',
      },
      {
        sv: 'De vanliga avdelningarna, som Mejeri och ägg, visas på ditt språk, eller på listans om den har ett eget, även om hushållet skapades på ett annat. Avdelningar som ni själva har döpt heter som förut',
        en: 'The usual sections, such as Dairy and eggs, are shown in your language, or in that of the list if it has one, also when the household was made in another. Sections that you have named yourselves keep their names',
      },
      {
        sv: 'Under ”Dina uppgifter” står det nu att ICA kan få en varas namn från skafferiet, att servern sparar vad ICA inte känner igen, vem som ser det och hur ICA:s varunamn hämtas',
        en: 'Under “Privacy” it now says that ICA can get the name of a thing from the pantry, that the server saves what ICA does not recognise, who sees that, and how ICA’s names for goods are fetched',
      },
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-28',
    notes: [
      {
        sv: 'Raderna på en lista ligger kvar medan du använder den, så att du inte råkar trycka på fel vara. Det som bockas av, av dig eller någon annan, flyttas till ”I vagnen” först när ingen har rört listan på fyra sekunder. Meddelanden som kommer medan en sida är öppen lägger sig längst ner i stället för att knuffa undan det du ska trycka på',
        en: 'The rows of a list stay where they are while you use it, so that you do not press the wrong thing. What is ticked off, by you or someone else, only moves to “In the cart” when nobody has touched the list for four seconds. Messages that come while a page is open lie at the bottom instead of pushing away what you were about to press',
      },
      {
        sv: 'Slå ihop två rader som är samma vara, på en lista eller i skafferiet. Mängderna läggs ihop, och skafferiet kan komma ihåg båda namnen',
        en: 'Merge two rows that are the same thing, on a list or in the pantry. The amounts are added up, and the pantry can remember both names',
      },
      {
        sv: 'Knappen ”Packa upp” på listan heter nu ”Lägg i skafferiet”, så att det syns vart varorna tar vägen. Med stor text på telefonen får knapparna en egen rad i stället för att trängas',
        en: 'The button “Put away” on the list is now called “Put in the pantry”, so that it says where things go. With large text on the phone, the buttons get a line of their own instead of being squeezed',
      },
      {
        sv: 'Skapa en ny avdelning direkt där du väljer avdelning för en vara. Den används för varan på en gång och läggs sist i butiksordningen. Det går också utan anslutning. Bara den som är ansvarig för hushållet kan skapa avdelningar',
        en: 'Make a new section right where you choose the section of a thing. The thing goes there at once, and the section is put last in the order of the store. It works without a connection too. Only those who run the household can make sections',
      },
      {
        sv: 'Du ser listan växa när du lägger till varor, också på telefonen. Det du nyss har lagt till ligger överst, närmast fältet, och varorna hamnar i sina avdelningar när du är klar',
        en: 'You see the list grow while you add things, on the phone too. What you have just added is at the top, by the field, and things go to their sections when you are done',
      },
      {
        sv: 'Skafferiet vet var på platsen varje vara finns, till exempel i vilken låda. Skriv A, B eller vad du vill, så visas platsen låda för låda. Du kan söka på den, inventera en i taget och ändra den utan att röra mängden',
        en: 'The pantry knows where in a place each thing is, for example in which box. Write A, B or whatever you like, and the place is shown box by box. You can search for it, count one at a time and change it without touching the amount',
      },
      {
        sv: 'Lägg till en vara på en lista med ett tryck, direkt från skafferiet när det visas efter vara. Du väljer listan en gång för alla rader, och kan ångra på samma ställe',
        en: 'Put a thing on a list with one tap, straight from the pantry when it is shown by thing. You choose the list once for all rows, and can undo it in the same place',
      },
      {
        sv: 'Visa ett rum i taget i skafferiet, och sortera efter namn eller efter var varorna finns',
        en: 'See one room at a time in the pantry, and sort by name or by where the things are',
      },
      {
        sv: 'I Safari öppnar ett klick i skafferiet rätt vara också när fönstret är brett',
        en: 'In Safari, a click in the pantry opens the right thing in a wide window too',
      },
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-28',
    notes: [
      {
        sv: 'Koppla en lista till en av dina listor hos ICA, så synkas varor, mängder och vad som är avbockat åt båda hållen. Du gör det under ICA i listans meny. Den som driver servern slår på det under Inställningar, och servern måste stå i Sverige',
        en: 'Link a list to one of your lists in ICA, and they are kept the same: things, amounts and ticks go both ways. You link it under ICA in the list’s menu. Whoever runs the server turns it on under Settings, and the server has to be in Sweden',
      },
      {
        sv: 'Sidan om dina uppgifter berättar nu också vad som sparas och skickas när en lista är kopplad till ICA, och villkoren säger vad som gäller för kopplingen',
        en: 'The page about your data now also tells what is saved and sent when a list is linked to ICA, and the terms say what goes for the link',
      },
      {
        sv: 'Grotti kan nu översättas till fler språk. Hur man gör står i docs/TRANSLATING.md på GitHub',
        en: 'Grotti can now be translated into more languages. docs/TRANSLATING.md on GitHub tells how',
      },
      {
        sv: 'Svenskan är genomarbetad överallt: på webben, i Androidappen och i mejlen. Det som står på listor och i skafferiet heter nu varor, och när ni kommer hem från affären packar ni upp dem',
        en: 'The Swedish has been gone through everywhere: on the web, in the Android app and in emails',
      },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-28',
    notes: [
      {
        sv: 'Klicka på en vara på listan för att byta namn på den. Namnet står i ett eget fält ovanför mängden och sparas när du är klar, precis som mängden',
        en: 'Click a thing on the list to change what it is called. The name has a field of its own above the amount and is saved when you are done, just like the amount',
      },
      {
        sv: 'Språket du väljer på din kontosida gäller nu också i Androidappen, som tidigare alltid följde telefonen. Du kan också låta det följa webbläsaren och telefonen. Har du redan valt ett språk behöver du välja det en gång till',
        en: 'The language that you choose on your account page now goes for the Android app too, which until now always followed the phone. You can also let it follow the browser and the phone. If you have chosen a language already, you need to do it once more',
      },
      {
        sv: 'Den som driver servern kan välja ett standardspråk under Inställningar. Det gäller för alla som inte själva har valt språk, och på inloggningssidan. Där kan man också byta språk innan man loggar in',
        en: 'Whoever runs the server can choose a default language under Settings. It is for everyone who hasn’t chosen a language themselves, and for the sign-in page. You can also change the language there before you sign in',
      },
      {
        sv: 'Androidappen vet vilken server den hämtades från. Öppna den och tryck på ”Logga in”, så behöver du varken skanna en kod eller skriva en adress. Det går fortfarande att välja en annan server',
        en: 'The Android app knows which server it was downloaded from. Open it and press “Sign in”, and there is no code to scan or address to write. You can still choose another server',
      },
      {
        sv: 'Två nya sidor, om dina uppgifter och om villkoren. Alla kan läsa dem på /privacy och /terms, även utan att logga in. Länkarna finns där du loggar in, längst ner på varje sida och i Androidappen',
        en: 'Two new pages, about your data and about the terms. Anyone can read them at /privacy and /terms, also without signing in. The links are where you sign in, at the bottom of each page and in the Android app',
      },
      {
        sv: 'Den som driver servern kan ange sitt namn och vart man vänder sig med frågor. Det står under Inställningar och visas på de två sidorna',
        en: 'Whoever runs the server can write who they are and where to send questions. It is under Settings, and shown on the two pages',
      },
      {
        sv: 'Gamla inbjudningar, med e-postadressen de skickades till, tas bort 30 dagar efter att de har slutat gälla',
        en: 'Old invitations, with the email address they were sent to, are deleted 30 days after they have stopped working',
      },
      {
        sv: 'Bjud in hela familjen till hushållet med en enda länk, till exempel i familjechatten. Den fungerar för flera i sju dagar, om du inte väljer att den bara ska gälla för en person. Den slutar fungera om någon lämnar hushållet eller tas bort',
        en: 'Invite the whole family to the household with a single link, for example in the family chat. It works for several people for seven days, unless you choose that it is for one person only. It stops working if someone leaves the household or is removed',
      },
      {
        sv: 'Det du skriver för att lägga till något på en lista försvinner inte längre om du börjar skriva i samma stund som listan öppnas',
        en: 'What you write to add to a list is not lost if you start writing the moment the list opens',
      },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-28',
    notes: [
      {
        sv: 'Skafferiet på webben. Se vad som finns hemma efter plats eller efter vara, sök efter var något är, inventera en plats i taget och flytta varor mellan platser',
        en: 'The pantry on the web. See what is at home by place or by thing, search for where something is, count one place at a time and move things between places',
      },
      {
        sv: 'Packa upp det ni har handlat. Varje vara hamnar där den låg förra gången, med den mängd ni faktiskt köpte',
        en: 'Put away what you bought. Each thing goes where it was put last time, with the amount you really bought',
      },
      {
        sv: 'Skafferiet fungerar även utan anslutning. Det du gör skickas när anslutningen är tillbaka',
        en: 'The pantry also works without a connection. What you do is sent when it is back',
      },
      {
        sv: 'På hushållets sida står hur mycket som finns på varje plats, och vad som alltid finns hemma',
        en: 'The household page shows how much there is in each place, and what is always at home',
      },
      {
        sv: 'Grotti finns nu också som app för Android, med samma funktioner som på webben och med listor och skafferi även utan anslutning. Hämta den genom att öppna /app på din server med telefonen',
        en: 'Grotti is now an app for Android too, with the same functions as on the web, and lists and pantry also without a connection. Open /app on your server on the phone to get it',
      },
      {
        sv: 'En mängd som du håller på att skriva sparas även om du stänger eller laddar om sidan',
        en: 'An amount that you are writing is saved also when you close the page or load it again',
      },
      {
        sv: 'Det som läggs till från ett recept står i receptets ordning',
        en: 'What is added from a recipe is in the order of the recipe',
      },
      {
        sv: 'En app som planerar, till exempel måltiderna på ett läger, kan hålla en lista uppdaterad. På listan står vad som behövs, vad som finns hemma och vad som är kvar att köpa. Det ni har köpt förblir köpt',
        en: 'An app that plans, such as the meals at a camp, can keep a list up to date. The list shows what is needed, what is at home and what is left to buy. What you have bought stays bought',
      },
      {
        sv: 'Om du byter hushåll innan du skapar din första lista hamnar den i rätt hushåll',
        en: 'If you switch household before you make your first list, it is made in the right household',
      },
      {
        sv: 'Menyn där du väljer hushåll öppnas under sin knapp även när du har rullat ner på sidan',
        en: 'The menu where you choose a household opens under its button also when you have scrolled down the page',
      },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-27',
    notes: [
      {
        sv: 'Den som sätter upp servern skapar det första kontot i webbläsaren, med startkoden från loggen',
        en: 'Whoever sets up the server makes the first account in the browser, with the setup code from the log',
      },
      {
        sv: 'Logga in med passkey, Google eller en egen inloggningstjänst. Det finns inga lösenord',
        en: 'Sign in with a passkey, Google or your own sign-in service. There are no passwords',
      },
      {
        sv: 'Inköpslistor som alla i hushållet ser och ändrar tillsammans. Det någon bockar av syns direkt hos de andra, och listor kan delas med någon utanför hushållet',
        en: 'Shopping lists that everyone in the household sees and changes together. A tick shows at once for the others, and a list can be shared with someone outside the household',
      },
      {
        sv: 'Listorna i webbläsaren fungerar även utan anslutning. Det du gör skickas när anslutningen är tillbaka. Har någon ändrat det du tog bort finns det kvar, med en markering, tills någon av er väljer',
        en: 'Lists also work without a connection in the browser. What you do is sent when it is back. If someone changed what you removed, it stays with a mark until one of you chooses',
      },
      {
        sv: 'Starta ett hushåll, bjud in dem du bor med och bestäm förvaringsplatser och butiksordning',
        en: 'Start a household, invite those you live with and set up storage places and store order',
      },
      {
        sv: 'Assistenter och andra appar kan ansluta till Grotti, och du kan skapa API-nycklar. Du väljer vad var och en får göra och på vilka listor',
        en: 'Assistants and other apps can connect to Grotti, and you can make API keys. You choose what each may do and on which lists',
      },
      {
        sv: 'Assistenter och andra appar kan läsa och ändra i hushållets skafferi: vad som finns, hur mycket och var. De kan lägga in ett helt skafferi på en gång',
        en: 'Assistants and other apps can read and change the household’s pantry: what there is, how much and where. They can add a whole pantry at once',
      },
      {
        sv: 'Anslut din Byggvir på din kontosida, välj ett recept och lägg bara det som saknas hemma på en lista',
        en: 'Connect your Byggvir on your account page, choose a recipe and put only what is short at home on a list',
      },
    ],
  },
]
