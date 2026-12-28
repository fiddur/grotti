import { area } from './area.ts'

export const mails = area({
  sv: {
    mail_invited_to_server: '{who} vill ha med dig i {server}',
    mail_invited_to_household: '{who} vill ha med dig i hushållet {name}',
    mail_invited_to_list: '{who} vill dela listan {name} med dig',
    mail_invited:
      'Hej!\n\n{what}. {server} är delade inköpslistor och ett gemensamt skafferi.\n\nÖppna länken för att gå med:\n{url}\n\nLänken fungerar för en person och i sju dagar. Om du inte känner {who} kan du strunta i det här mejlet.',
    mail_test_subject: 'Mejlen från {server} fungerar',
    mail_test: 'Hej!\n\nDet här är ett provmejl från {server}. Mejlen fungerar.',
  },
  en: {
    mail_invited_to_server: '{who} wants you to join {server}',
    mail_invited_to_household: '{who} wants you in the household {name}',
    mail_invited_to_list: '{who} wants to share the list {name} with you',
    mail_invited:
      'Hello!\n\n{what}. {server} is shared shopping lists and a household pantry.\n\nOpen the link to join:\n{url}\n\nThe link works for one person and for seven days. If you do not know {who}, you can ignore this email.',
    mail_test_subject: 'Email from {server} works',
    mail_test: 'Hello!\n\nThis is a test email from {server}. Email works.',
  },
})
