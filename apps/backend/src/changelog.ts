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
        sv: 'Starta ett hushåll, bjud in dem du bor med och bestäm förvaringsplatser och butiksordning',
        en: 'Start a household, invite those you live with and set up storage places and store order',
      },
    ],
  },
]
