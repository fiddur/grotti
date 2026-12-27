import { area } from './area.ts'

export const versions = area({
  sv: {
    whats_new: 'Nyheter',
    new_in: 'Nytt i',
    changelog_failed: 'Det gick inte att hämta nyheterna. Försök igen om en stund.',
  },
  en: {
    whats_new: 'What’s new',
    new_in: 'New in',
    changelog_failed: 'Could not get the news. Try again in a while.',
  },
})
