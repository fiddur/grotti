import { area } from './area.ts'

export const account = area({
  sv: {
    account_text: 'Ditt konto och vad det är kopplat till',
    sign_out: 'Logga ut',
    you: 'Du',
    name_text: 'Det är namnet som andra ser på det du gör.',
    language: 'Språk',
    ways: 'Sätt att logga in',
    ways_text: 'Det finns inga lösenord. Ha minst två sätt, så att en borttappad telefon inte låser dig ute.',
    ways_add_now: 'Lägg till ett nytt sätt att logga in nu, så att du kommer in nästa gång också.',
    passkey: 'Passkey',
    passkey_used: 'Passkey, använd {date}',
    passkey_made: 'Passkey, skapad {date}',
    way_stopped: 'Fungerar inte längre här',
    last_way: 'Det sista sättet att logga in går inte att ta bort. Lägg till ett annat först.',
    add_passkey: 'Lägg till en passkey här',
    passkey_name: 'Vad heter den här enheten?',
    passkey_name_text: 'Så att du känner igen den i listan, till exempel Min telefon.',
    connect_google: 'Koppla Google',
    connect_service: 'Koppla {service}',
    remove_way: 'Ta bort {name}?',
    remove_way_text:
      'Du kan inte logga in med den här längre. Andra webbläsare där du är inloggad loggas ut.',
    remove_passkey_text:
      'Du kan inte logga in med den här längre, och andra webbläsare där du är inloggad loggas ut. Själva passkeyn ligger kvar i din enhet tills du tar bort den där.',
    phone: 'Logga in i telefonen',
    phone_text:
      'Skanna koden i Grotti-appen. Den loggar in dig på den här servern, gäller en gång och i tio minuter.',
    phone_text_here:
      'Är appen i den här telefonen öppnar du den härifrån och loggar in. Koden är till för en annan telefon, och gäller en gång och i tio minuter.',
    show_code: 'Visa koden',
    new_code: 'Visa en ny kod',
    code_old: 'Koden har gått ut.',
    no_app_yet: 'Har du inte appen än?',
    open_on_phone: 'Öppna {address} i telefonen.',
  },
  en: {
    account_text: 'Your account and what it is connected to',
    sign_out: 'Sign out',
    you: 'You',
    name_text: 'This is the name others see on what you do.',
    language: 'Language',
    ways: 'Ways to sign in',
    ways_text: 'There are no passwords. Keep at least two ways, so that a lost phone doesn’t lock you out.',
    ways_add_now: 'Add a new way to sign in now, so that you get in the next time too.',
    passkey: 'Passkey',
    passkey_used: 'Passkey, used {date}',
    passkey_made: 'Passkey, made {date}',
    way_stopped: 'Does not work here any more',
    last_way: 'The last way to sign in cannot be removed. Add another one first.',
    add_passkey: 'Add a passkey here',
    passkey_name: 'What is this device called?',
    passkey_name_text: 'So that you know it in the list, such as My phone.',
    connect_google: 'Connect Google',
    connect_service: 'Connect {service}',
    remove_way: 'Remove {name}?',
    remove_way_text:
      'You can’t sign in with it here any more. Other browsers where you are signed in are signed out.',
    remove_passkey_text:
      'You can’t sign in with it here any more, and other browsers where you are signed in are signed out. The passkey itself stays on your device until you remove it there.',
    phone: 'Sign in on your phone',
    phone_text:
      'Scan this in the Grotti app. It signs you in on this server, works once and lasts 10 minutes.',
    phone_text_here:
      'If the app is in this phone, open it from here and sign in. The code is for another phone, and works once, for ten minutes.',
    show_code: 'Show the code',
    new_code: 'Show a new code',
    code_old: 'The code has run out.',
    no_app_yet: 'Don’t have the app yet?',
    open_on_phone: 'Open {address} on the phone.',
  },
})
