import { area } from './area.ts'

export const navigation = area({
  sv: {
    main_menu: 'Huvudmeny',
    lists: 'Listor',
    household: 'Hushåll',
    server: 'Server',
    source: 'Källkod',
    not_found: 'Sidan finns inte',
    not_found_text: 'Adressen kan vara felskriven.',
    to_start: 'Till startsidan',
  },
  en: {
    main_menu: 'Main',
    lists: 'Lists',
    household: 'Household',
    server: 'Server',
    source: 'Source code',
    not_found: 'There is no such page',
    not_found_text: 'The address may be misspelled.',
    to_start: 'To the start page',
  },
})
