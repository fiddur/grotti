import { area } from './area.ts'

export const navigation = area({
  sv: {
    main_menu: 'Huvudmeny',
    lists: 'Listor',
    pantry: 'Skafferi',
    recipes: 'Recept',
    household: 'Hushåll',
    server: 'Server',
    account: 'Ditt konto',
    source: 'Källkod',
    not_built: 'Den här delen är inte byggd än. Den kommer i en senare version.',
    not_found: 'Sidan finns inte',
    not_found_text: 'Adressen kan vara felskriven.',
    to_start: 'Till startsidan',
  },
  en: {
    main_menu: 'Main',
    lists: 'Lists',
    pantry: 'Pantry',
    recipes: 'Recipes',
    household: 'Household',
    server: 'Server',
    account: 'Your account',
    source: 'Source code',
    not_built: 'This part is not built yet. It comes in a later version.',
    not_found: 'There is no such page',
    not_found_text: 'The address may be misspelled.',
    to_start: 'To the start page',
  },
})
