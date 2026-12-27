import { area } from './area.ts'

export const signIn = area({
  sv: {
    mill_running: 'Kvarnen är igång. Vem ska sköta den?',
    setup_text:
      'Det första kontot sköter servern. Resten ställs in här i webbläsaren och inget mer behövs i Docker.',
    find_code: 'Koden står i containerns logg',
    setup_code: 'Startkod',
    your_name: 'Ditt namn',
    passkeys_stay_here:
      'Passkeys fungerar sedan bara på {host}. Ska servern ha en annan adress, öppna den adressen i stället.',
    create_and_start: 'Skapa en passkey och börja',
    setup_no_passwords:
      'Det finns inga lösenord. Datorn eller telefonen frågar efter fingeravtryck, ansikte eller skärmlås. Sedan kan du lägga till Google eller en egen inloggningstjänst.',
    open_address: 'Öppna {address}',
    needs_https:
      'Webbläsaren skapar bara passkeys på en säker adress som börjar med https. Öppna servern genom din proxy.',
    passkey_needs_name:
      'Passkeys fungerar bara på en adress med ett namn, som grotti.example.org, inte på ett IP-nummer. Öppna servern med dess namn.',
    recover: 'Kom in med en ny startkod',
    recover_text:
      'För den som är superadmin och inte kan logga in, eller som flyttar servern till en ny adress. Hämta en ny startkod med det här kommandot på datorn som kör servern. Den gäller en gång, i en timme.',
    use_code: 'Logga in med koden',
    use_code_and_move: 'Logga in och byt adress',
    moves_here:
      'Servern finns på {address}. Loggar du in med koden här byter den adress till {here}. Då måste alla skapa nya passkeys, du också.',
    moves_here_with_passkeys:
      'Servern finns på {address}. Loggar du in med koden här byter den adress till {here}. Passkeys fortsätter att fungera.',
    cannot_move_here: 'Servern finns på {address} och kan inte flyttas hit.',
    wrong_code: 'Det är inte rätt startkod.',
    set_up_already: 'Servern är redan igång. Ladda om sidan för att logga in.',
    sign_in: 'Logga in',
    sign_in_to: 'Logga in på {server}',
    sign_in_passkey: 'Logga in med passkey',
    sign_in_passkey_text:
      'Använd fingeravtryck, ansikte eller skärmlås. En passkey i telefonen fungerar också här.',
    continue_google: 'Fortsätt med Google',
    continue_with: 'Fortsätt med {service}',
    new_here:
      'Ny här? Öppna inbjudan du har fått. Kommer du inte in längre? Den som sköter servern kan göra en länk som släpper in dig en gång.',
    make_account: 'Skapa ett konto',
    make_account_text: 'Vem som helst kan skapa ett konto på den här servern.',
    have_account: 'Jag har redan ett konto här',
    create_passkey: 'Skapa konto med passkey',
    others_see_name: 'Andra ser det här namnet.',
    elsewhere: 'Servern har en annan adress. Passkeys fungerar bara där.',
    passkey_cancelled: 'Ingen passkey användes. Försök igen när du är redo.',
    passkey_unknown:
      'Servern känner inte igen den här passkeyn. Den kan vara borttagen här, eller gjord för en annan adress.',
    passkey_rejected: 'Passkeyn godtogs inte. Försök igen.',
    passkey_exists: 'Den här enheten har redan en passkey för ditt konto.',
    passkey_failed: 'Webbläsaren kunde inte använda en passkey. Prova en annan webbläsare eller enhet.',
    account_paused: 'Kontot är pausat. Prata med den som sköter servern.',
    service_failed: 'Inloggningstjänsten svarade inte som den ska. Försök igen om en stund.',
    problem_provider_off: 'Det sättet att logga in är avstängt.',
    problem_provider_failed: 'Inloggningen gick inte igenom. Försök igen.',
    problem_not_linked:
      'Den inloggningen hör inte till något konto här. Logga in på ett annat sätt och lägg till den på din kontosida, eller öppna inbjudan du har fått.',
    problem_taken: 'Den inloggningen hör redan till ett annat konto här.',
    problem_paused: 'Kontot är pausat. Prata med den som sköter servern.',
    problem_invite_gone: 'Inbjudan fungerar inte längre. Be om en ny.',
    problem_nobody_can_join: 'Servern tar inte emot nya konton.',
    problem_not_signed_in: 'Du har loggats ut. Logga in och försök igen.',
    link_hello: 'Hej {name}!',
    link_text:
      'Länken släpper in dig en gång. Lägg sedan till ett nytt sätt att logga in, så att du kommer in nästa gång också.',
    link_use: 'Kom in',
    link_gone: 'Länken fungerar inte längre',
    link_gone_text: 'Den gäller en gång och i tio minuter. Be om en ny av den som sköter servern.',
    to_sign_in: 'Till inloggningen',
  },
  en: {
    mill_running: 'The mill is running. Who looks after it?',
    setup_text:
      'The first account runs the server. After this, everything is set up here in the browser and nothing more is needed in Docker.',
    find_code: 'Find the code in the container’s log',
    setup_code: 'Setup code',
    your_name: 'Your name',
    passkeys_stay_here:
      'Passkeys will only work on {host}. If the server should have another address, open that one instead.',
    create_and_start: 'Create a passkey and start',
    setup_no_passwords:
      'There are no passwords. Your computer or phone asks for your fingerprint, face or screen lock. You can add Google or your own sign-in service afterwards.',
    open_address: 'Open {address}',
    needs_https:
      'The browser only makes passkeys on a secure address that starts with https. Open the server through your proxy.',
    passkey_needs_name:
      'Passkeys only work on an address with a name, such as grotti.example.org, not on an IP number. Open the server by its name.',
    recover: 'Get in with a new setup code',
    recover_text:
      'For a superadmin who can’t sign in, or who moves the server to a new address. Get a new setup code with this command on the machine that runs the server. It works once, within an hour.',
    use_code: 'Sign in with the code',
    use_code_and_move: 'Sign in and change address',
    moves_here:
      'The server is at {address}. If you sign in with the code here, its address changes to {here}. Then everyone has to make new passkeys, you too.',
    moves_here_with_passkeys:
      'The server is at {address}. If you sign in with the code here, its address changes to {here}. Passkeys keep working.',
    cannot_move_here: 'The server is at {address} and can’t be moved here.',
    wrong_code: 'That is not the setup code.',
    set_up_already: 'The server has been set up already. Load the page again to sign in.',
    sign_in: 'Sign in',
    sign_in_to: 'Sign in to {server}',
    sign_in_passkey: 'Sign in with a passkey',
    sign_in_passkey_text:
      'Use your fingerprint, face or screen lock. A passkey on your phone works here too.',
    continue_google: 'Continue with Google',
    continue_with: 'Continue with {service}',
    new_here:
      'New here? Open the invitation you got. No way in any more? The person who runs this server can make a link that lets you in once.',
    make_account: 'Make an account',
    make_account_text: 'Anyone can make an account on this server.',
    have_account: 'I already have an account here',
    create_passkey: 'Make an account with a passkey',
    others_see_name: 'Others see this name.',
    elsewhere: 'The server has another address. Passkeys only work there.',
    passkey_cancelled: 'No passkey was used. Try again when you are ready.',
    passkey_unknown:
      'The server does not know this passkey. It may have been removed here, or made for another address.',
    passkey_rejected: 'The passkey was not accepted. Try again.',
    passkey_exists: 'This device already has a passkey for your account.',
    passkey_failed: 'The browser could not use a passkey. Try another browser or device.',
    account_paused: 'The account is paused. Talk to the person who runs the server.',
    service_failed: 'The sign-in service did not answer as it should. Try again in a while.',
    problem_provider_off: 'That way to sign in is turned off.',
    problem_provider_failed: 'The sign-in did not go through. Try again.',
    problem_not_linked:
      'That login does not belong to an account here. Sign in another way and add it on your account page, or open the invitation you got.',
    problem_taken: 'That login already belongs to another account here.',
    problem_paused: 'The account is paused. Talk to the person who runs the server.',
    problem_invite_gone: 'The invitation does not work any more. Ask for a new one.',
    problem_nobody_can_join: 'The server takes no new accounts.',
    problem_not_signed_in: 'You have been signed out. Sign in and try again.',
    link_hello: 'Hello {name}!',
    link_text:
      'This link lets you in once. Then add a new way to sign in, so that you get in the next time too.',
    link_use: 'Let me in',
    link_gone: 'The link does not work any more',
    link_gone_text: 'It works once and for ten minutes. Ask the person who runs the server for a new one.',
    to_sign_in: 'To the sign-in page',
  },
})
