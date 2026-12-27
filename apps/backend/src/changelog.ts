import type { Release } from '@grotti/shared'

export const releases: Release[] = [
  {
    version: '0.1.0',
    date: '2026-12-27',
    notes: [
      {
        sv: 'Grotti går att installera. Servern startar och visar sin första sida, men konton och listor är inte byggda än',
        en: 'Grotti can be installed. The server starts and shows its first page, but accounts and lists are not built yet',
      },
      {
        sv: 'Assistenter och andra appar kan ansluta till Grotti, och du kan göra API-nycklar. Du väljer vad var och en får göra och på vilka listor',
        en: 'Assistants and other apps can connect to Grotti, and you can make API keys. You choose what each may do and on which lists',
      },
    ],
  },
]
