import type { Release } from '@grotti/shared'

export const releases: Release[] = [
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
        sv: 'Inköpslistor som alla i hushållet ser och ändrar tillsammans. En bock syns direkt hos de andra, och listor kan delas med någon utanför hushållet',
        en: 'Shopping lists that everyone in the household sees and changes together. A tick shows at once for the others, and a list can be shared with someone outside the household',
      },
      {
        sv: 'Listorna fungerar också utan anslutning i webbläsaren. Det du gör skickas när den är tillbaka. Har någon ändrat det du tog bort så finns det kvar, med ett märke, tills någon av er väljer',
        en: 'Lists also work without a connection in the browser. What you do is sent when it is back. If someone changed what you removed, it stays with a mark until one of you chooses',
      },
      {
        sv: 'Starta ett hushåll, bjud in dem du bor med och bestäm förvaringsplatser och butiksordning',
        en: 'Start a household, invite those you live with and set up storage places and store order',
      },
      {
        sv: 'Assistenter och andra appar kan ansluta till Grotti, och du kan göra API-nycklar. Du väljer vad var och en får göra och på vilka listor',
        en: 'Assistants and other apps can connect to Grotti, and you can make API keys. You choose what each may do and on which lists',
      },
      {
        sv: 'Assistenter och andra appar kan läsa och ändra i hushållets skafferi: vad som finns, hur mycket och var. De kan lägga in ett helt skafferi på en gång',
        en: 'Assistants and other apps can read and change the household’s pantry: what there is, how much and where. They can add a whole pantry at once',
      },
      {
        sv: 'Koppla din Byggvir på din kontosida, välj ett recept och lägg bara det som fattas hemma på en lista',
        en: 'Connect your Byggvir on your account page, choose a recipe and put only what is short at home on a list',
      },
    ],
  },
]
