import { area } from './area.ts'

export const legal = area({
  sv: {
    privacy: 'Dina uppgifter',
    privacy_lead: 'Vad {server} på {host} sparar om dig, vad det används till och vem som ser det.',
    terms: 'Villkor',
    terms_lead: 'Det som gäller när du använder {server} på {host}.',
    legal_changed: 'Senast ändrad {date}.',
    run_by: 'Den som driver servern',
    run_by_text:
      'Ditt namn, eller namnet på er förening. Vem som helst kan läsa det på sidorna Dina uppgifter och Villkor.',
    contact_email: 'E-post för frågor',
    contact_email_text: 'Dit skriver den som undrar något om sina uppgifter. Den visas på samma sidor.',
    privacy_address: 'Adressen till sidan om uppgifter (privacy policy)',
    terms_address: 'Adressen till villkoren (terms of service)',

    legal_who: 'Vem som driver servern',
    legal_who_text:
      'Grotti är ett program för gemensamma inköpslistor och ett skafferi. Vem som helst kan köra det på en egen server. Den som driver servern bestämmer över det som sparas där.',
    legal_who_named: '{server} drivs av {who}.',
    legal_who_unnamed: 'Den som driver den här servern har inte skrivit sitt namn här än.',
    legal_questions: 'Skriv till {email} om du har frågor eller vill få något ändrat eller borttaget.',
    legal_no_email:
      'Någon e-postadress för frågor finns inte här än. Fråga den som bjöd in dig hur du når den som driver servern.',
    legal_makers: 'De som utvecklar Grotti får inga uppgifter från servern.',

    privacy_saved: 'Vad som sparas',
    privacy_saved_account:
      'Ditt konto: ditt namn, ditt språk, när kontot skapades, när du loggade in, när du senast var här och meddelanden till dig. Skapade du kontot med Google eller en annan inloggningstjänst sparas också e-postadressen därifrån.',
    privacy_saved_ways:
      'Hur du loggar in: för varje passkey en öppen nyckel, namnet du gav den och när den användes. Ditt fingeravtryck eller ansikte lämnar aldrig din enhet.',
    privacy_saved_written:
      'Det du skriver och gör: listor, varor, mängder, kommentarer och skafferiet, med ditt namn och tiden.',
    privacy_saved_bought: 'Vad som har köpts och när, så att Grotti kan föreslå det igen.',
    privacy_saved_invites:
      'Inbjudningar du gör, med mottagarens e-postadress om du skickar dem med e-post. Gäller inbjudan en enda person sparas också vem som använde den och när.',
    privacy_saved_apps:
      'Telefoner, appar och assistenter du ansluter: vad de heter, vad de får göra och när de användes, och vilken version Androidappen har. Skriver en app åt personer utan konto här sparas också namnen som appen ger dem.',
    privacy_saved_byggvir:
      'En Byggvir du ansluter: dess adress och en krypterad nyckel som låter Grotti läsa recepten.',
    privacy_saved_ica:
      'Loggar du in på ICA: en krypterad nyckel som låter Grotti läsa och ändra dina listor där. Ditt personnummer och ditt lösenord skickas till ICA när du loggar in och sparas inte. För varje lista du kopplar sparas vad listan hos ICA heter och vad som stod på den senast.',
    privacy_saved_log:
      'Serverns logg: tid, IP-adress och vilken adress på servern som hämtades, och vad felet var om något gick fel. Den används för att hitta fel och missbruk.',

    privacy_google: 'Om du loggar in med Google',
    privacy_google_gets:
      'Grotti ber Google om din e-postadress och din grundläggande profil. Av det sparas Googles id för ditt konto, din e-postadress och ditt namn. Resten, som adressen till din profilbild, sparas inte.',
    privacy_google_use:
      'Uppgifterna används bara för att släppa in dig, för att ge ett nytt konto ett namn om du inte har skrivit något själv, och för att visa vilken e-postadress som hör till kontot.',
    privacy_google_not:
      'Grotti kommer inte åt din e-post, dina kontakter, din kalender eller dina filer. Servern säljer inte uppgifterna och använder dem inte för reklam eller för att träna AI-modeller.',
    privacy_google_shared:
      'Din e-postadress från Google ser du själv, serverns admins, och appar och assistenter som de har låtit sköta servern. Namnet på ditt konto ser de du delar något med. I övrigt gäller det som står under ”Vem som ser det”.',
    privacy_google_stop:
      'Du kan ta bort Google på din kontosida när du har ett annat sätt att logga in. Då tas id, namn och e-postadress för inloggningen bort. Skapade du kontot med Google finns e-postadressen kvar på kontot tills kontot tas bort.',
    privacy_google_others: 'Har servern en annan inloggningstjänst gäller samma sak för den.',

    privacy_seen: 'Vem som ser det',
    privacy_seen_people:
      'De som är med i ditt hushåll, eller som ser en lista du är med på, ser ditt namn och vad du gör där, och när du har en lista öppen.',
    privacy_seen_invites:
      'Den som öppnar en inbjudan från dig ser ditt namn, namnet på hushållet eller listan och hur många varor listan har. Skickade du den med e-post ser också andra som sköter hushållet, listan eller servern adressen, och appar som de låter göra det.',
    privacy_seen_admins:
      'Serverns admins ser alla användares namn, e-postadress, sätt att logga in, hushållens namn och när var och en senast var här. Grotti visar dem inte dina listor. En superadmin ser också vilken version av Androidappen var och en har, och kan göra en länk som loggar in på ditt konto, till exempel om du har tappat bort din passkey. Då får du ett meddelande om det.',
    privacy_seen_runner:
      'Den som driver servern kan komma åt allt som är sparat på den, eftersom det är deras dator.',
    privacy_seen_apps:
      'Appar och assistenter som du ansluter ser det du låter dem se, tills du tar bort dem. Andra som ser samma listor eller skafferi kan också ansluta appar som får läsa dem. Vad en app gör med uppgifterna bestämmer den som gör appen.',
    privacy_seen_services:
      'En Byggvir du ansluter får dina sökningar bland recepten och ser vilka recept du öppnar, men får inget om dina listor. Inbjudningar med e-post går genom den mejlserver som servern använder.',
    privacy_seen_ica:
      'Är en lista kopplad till ICA skickas det som ska köpas dit, med mängd och om det är avbockat, också det som andra på listan har skrivit. ICA får inte veta vem som skrev vad, och får inga kommentarer. För ICA ser allt ut att komma från den som kopplade listan. Alla som ser listan ser vems konto kopplingen använder och vad listan hos ICA heter.',
    privacy_seen_sold: 'Inget säljs, och det finns ingen reklam och ingen spårning.',

    privacy_device: 'I din webbläsare och telefon',
    privacy_device_cookies:
      'Grotti använder bara kakor som behövs. En håller dig inloggad, i högst 90 dagar från att du senast var här. En annan finns i tio minuter medan du loggar in med Google eller en annan tjänst.',
    privacy_device_copy:
      'Webbläsaren och Androidappen har en kopia av dina listor och ditt skafferi, så att de fungerar utan anslutning. Den tas bort när du loggar ut.',
    privacy_device_others: 'Sidorna hämtar inget från andra webbplatser.',

    privacy_kept: 'Hur länge det sparas',
    privacy_kept_written:
      'Det du skriver finns kvar tills någon tar bort det, eller tills hushållet eller listan tas bort. En borttagen lista går att få tillbaka i 30 dagar och raderas sedan. En borttagen vara raderas från servern efter ungefär 30 dagar. Har en app bett om den kan den finnas kvar tills listan raderas. Spår av andra ändringar, som en borttagen kommentar, försvinner också efter ungefär 30 dagar. Det allra sista som ändrades på servern finns kvar tills något annat ändras.',
    privacy_kept_pantry:
      'Det som tas bort ur skafferiet finns kvar på servern, med anteckningar och kommentarer, tills hushållet tas bort.',
    privacy_kept_bought:
      'Vad som har köpts finns kvar också när listan är borta, tills hushållet tas bort. För listor utanför ett hushåll finns det kvar tills kontot för den som gjorde listan tas bort.',
    privacy_kept_invites: 'En inbjudan gäller i 7 dagar och tas bort 30 dagar senare.',
    privacy_kept_ica:
      'Nyckeln till ICA finns tills du loggar ut från ICA på din kontosida, eller tills ICA slutar godta den. När du loggar ut tas den bort här, Grotti ber ICA att göra den ogiltig, och dina kopplingar försvinner. Tar du bara bort en koppling raderas det som sparats om den. Det som redan har skickats finns kvar på listan hos ICA tills du tar bort det där.',
    privacy_kept_account:
      'Ditt konto finns tills det tas bort. Be den som driver servern, eller en admin, att göra det. Då försvinner dina sätt att logga in, din e-postadress, dina anslutna appar, nyckeln till ICA, listor som bara du ser och hushåll där ingen annan är med. Det du har gjort på delade listor och i delade hushåll finns kvar där, med ditt namn. Spår av dina senaste ändringar försvinner efter ungefär 30 dagar, men ditt namn finns kvar på servern också om du bara hade egna listor.',
    privacy_kept_log:
      'Den som driver servern bestämmer hur länge loggen och eventuella säkerhetskopior sparas. Det du har tagit bort kan finnas kvar i dem en tid.',

    privacy_safe: 'Hur det skyddas',
    privacy_safe_connection:
      'Passkeys och Androidappen fungerar bara när trafiken till servern är krypterad (https).',
    privacy_safe_secrets:
      'Det finns inga lösenord som kan läcka. Det som håller dig inloggad sparas på servern bara i en form som inte går att logga in med, och nycklar till andra tjänster sparas krypterade.',
    privacy_safe_asked: 'Servern kontrollerar varje gång att den som frågar efter något får se det.',

    privacy_rights: 'Dina rättigheter',
    privacy_rights_text:
      'På din kontosida kan du ändra ditt namn och ta bort sätt att logga in och anslutna appar. Du kan också be den som driver servern om en kopia av dina uppgifter, eller om att få dem rättade eller borttagna. I EU kan du klaga hos landets dataskyddsmyndighet. I Sverige är det Integritetsskyddsmyndigheten.',

    legal_changes: 'Ändringar',
    privacy_changes_text:
      'Börjar Grotti spara något nytt, eller använda något på ett nytt sätt, ändras den här sidan. Det står då också under ”Nyheter”.',

    terms_who_text:
      'Villkoren gäller mellan dig och den som driver servern. De som utvecklar Grotti är inte en del av dem.',
    terms_account: 'Ditt konto',
    terms_account_text:
      'Kontot är ditt och ska inte användas av någon annan. Var rädd om det du loggar in med, och säg till den som driver servern om någon annan har kommit in på kontot. Andra ser namnet du väljer.',
    terms_use: 'Vad du får göra',
    terms_use_text:
      'Använd Grotti till att planera, handla och hålla ordning hemma, själv eller med andra. Du får inte:',
    terms_use_law: 'göra något som är olagligt eller skadar någon annan',
    terms_use_break: 'försöka komma åt andras konton eller listor, eller störa servern',
    terms_use_others: 'skriva känsliga uppgifter om andra utan att de vet om det',
    terms_written: 'Det du skriver',
    terms_written_text:
      'Det du skriver är ditt. Du låter servern spara det och visa det för dem du delar det med. De som ser en lista kan också ändra den och ta bort det som står där.',
    terms_promises: 'Inga garantier',
    terms_promises_text:
      'Grotti tillhandahålls i befintligt skick. Servern kan ligga nere, ha fel eller förlora uppgifter. Lita inte på Grotti när ett fel kan bli farligt, till exempel vid allergier. Läs då alltid på förpackningen.',
    terms_promises_law:
      'Så långt lagen tillåter ansvarar varken den som driver servern eller de som utvecklar Grotti för skador av att Grotti används eller inte fungerar. Du behåller alla rättigheter som lagen ger dig.',
    terms_others: 'Andra tjänster',
    terms_others_text:
      'Loggar du in med Google, kopplar en lista till ICA eller ansluter en app eller en Byggvir gäller också deras egna villkor. Kopplingen till ICA är inte gjord eller godkänd av ICA, och den kan sluta fungera.',
    terms_end: 'Att sluta',
    terms_end_text:
      'Du kan sluta när du vill och be om att kontot tas bort. Den som driver servern kan pausa eller ta bort ett konto som bryter mot villkoren, och kan ändra eller stänga servern.',
    terms_privacy: 'Vad som sparas om dig står på sidan',
    terms_changes_text:
      'Ändras villkoren står de nya här, med ett nytt datum. Fortsätter du att använda Grotti gäller de nya.',
  },
  en: {
    privacy: 'Privacy',
    privacy_lead: 'What {server} at {host} saves about you, what it is used for and who sees it.',
    terms: 'Terms',
    terms_lead: 'What applies when you use {server} at {host}.',
    legal_changed: 'Last changed {date}.',
    run_by: 'Who runs the server',
    run_by_text: 'Your name, or the name of your group. Anyone can read it on the pages Privacy and Terms.',
    contact_email: 'Email for questions',
    contact_email_text:
      'Where people write when they wonder about their data. It is shown on the same pages.',
    privacy_address: 'Address of the privacy policy',
    terms_address: 'Address of the terms of service',

    legal_who: 'Who runs this server',
    legal_who_text:
      'Grotti is a program for shared shopping lists and a household pantry. Anyone can run it on a server of their own. Whoever runs the server decides what happens to what is saved there.',
    legal_who_named: '{server} is run by {who}.',
    legal_who_unnamed: 'Whoever runs this server has not written their name here yet.',
    legal_questions: 'Write to {email} if you have questions, or want something corrected or deleted.',
    legal_no_email:
      'There is no email address for questions here yet. Ask the person who invited you how to reach whoever runs the server.',
    legal_makers: 'The people who develop Grotti get no data from this server.',

    privacy_saved: 'What is saved',
    privacy_saved_account:
      'Your account: your name, your language, when the account was made, when you signed in, when you were last here and messages to you. If you made the account with Google or another sign-in service, the email address from there is saved too.',
    privacy_saved_ways:
      'How you sign in: for each passkey a public key, the name you gave it and when it was used. Your fingerprint or face never leaves your device.',
    privacy_saved_written:
      'What you write and do: lists, items, amounts, comments and the pantry, with your name and the time.',
    privacy_saved_bought: 'What has been bought and when, so that Grotti can suggest it again.',
    privacy_saved_invites:
      'Invitations you make, with the email address of whoever gets them if you send them by email. If an invitation is for one person only, who used it and when is saved too.',
    privacy_saved_apps:
      'Phones, apps and assistants you connect: what they are called, what they may do and when they were used, and which version the Android app has. If an app writes for people without an account here, the names it gives them are saved too.',
    privacy_saved_byggvir:
      'A Byggvir you connect: its address and an encrypted key that lets Grotti read the recipes.',
    privacy_saved_ica:
      'If you sign in to ICA: an encrypted key that lets Grotti read and change your lists there. Your personal identity number and your password are sent to ICA when you sign in, and are not saved. For each list you link, what the ICA list is called and what was last on it are saved.',
    privacy_saved_log:
      'The server’s log: the time, the IP address and which address on the server was asked for, and what the fault was if something went wrong. It is used to find faults and misuse.',

    privacy_google: 'If you sign in with Google',
    privacy_google_gets:
      'Grotti asks Google for your email address and your basic profile. Of that, it saves Google’s id for your account, your email address and your name. The rest, such as the address of your profile picture, is not saved.',
    privacy_google_use:
      'This is only used to let you in, to give a new account a name if you have not written one yourself, and to show which email address belongs to the account.',
    privacy_google_not:
      'Grotti has no access to your mail, contacts, calendar or files. The server does not sell what comes from Google, and does not use it for advertising or to train AI models.',
    privacy_google_shared:
      'Your email address from Google is seen by you, the server’s admins, and apps and assistants that they have let run the server. The people you share something with see the name of your account. Otherwise, what is written under “Who sees it” applies.',
    privacy_google_stop:
      'You can remove Google on your account page once you have another way to sign in. The id, the name and the email address for that way are then deleted. If you made the account with Google, the email address stays on the account until the account is deleted.',
    privacy_google_others: 'If the server has another sign-in service, the same applies to that.',

    privacy_seen: 'Who sees it',
    privacy_seen_people:
      'The people in your household, or who see a list that you are on, see your name and what you do there, and when you have a list open.',
    privacy_seen_invites:
      'Whoever opens an invitation from you sees your name, the name of the household or list and how many items the list has. If you sent it by email, others who run the household, the list or the server see the address too, and so do apps that they let do it.',
    privacy_seen_admins:
      'The server’s admins see everyone’s name, email address, ways to sign in, the names of their households and when they were last here. Grotti does not show them your lists. A superadmin also sees which version of the Android app each person has, and can make a link that signs in to your account, for example if you have lost your passkey. You then get a message about it.',
    privacy_seen_runner:
      'Whoever runs the server can reach everything that is saved on it, since it is their computer.',
    privacy_seen_apps:
      'Apps and assistants that you connect see what you let them see, until you remove them. Others who see the same lists or pantry can also connect apps that may read them. What an app does with the data is up to whoever makes the app.',
    privacy_seen_services:
      'A Byggvir you connect gets your searches among the recipes and sees which recipes you open, but gets nothing about your lists. Invitations by email go through the mail server that this server uses.',
    privacy_seen_ica:
      'If a list is linked to ICA, what is to be bought is sent there, with the amount and whether it is ticked off, also what others on the list have written. ICA is not told who wrote what, and gets no comments. To ICA everything seems to come from the person who linked the list. Everyone who sees the list sees whose account the link uses and what the ICA list is called.',
    privacy_seen_sold: 'Nothing is sold, and there is no advertising and no tracking.',

    privacy_device: 'In your browser and phone',
    privacy_device_cookies:
      'Grotti only uses cookies that it needs. One keeps you signed in, for at most 90 days after you were last here. Another lasts for ten minutes while you sign in with Google or another service.',
    privacy_device_copy:
      'The browser and the Android app keep a copy of your lists and pantry, so that they work without a connection. It is deleted when you sign out.',
    privacy_device_others: 'The pages fetch nothing from other sites.',

    privacy_kept: 'How long it is kept',
    privacy_kept_written:
      'What you write stays until someone removes it, or until the household or the list is deleted. A deleted list can be brought back for 30 days, and is then erased. A removed item is erased from the server after about 30 days. If an app has asked for it, it can stay until the list is erased. Traces of other changes, such as a deleted comment, also disappear after about 30 days. The very last change on the server stays until something else is changed.',
    privacy_kept_pantry:
      'What is removed from the pantry stays on the server, with its notes and comments, until the household is deleted.',
    privacy_kept_bought:
      'What has been bought stays also when the list is gone, until the household is deleted. For lists outside a household it stays until the account of whoever made the list is deleted.',
    privacy_kept_invites: 'An invitation works for 7 days and is deleted 30 days later.',
    privacy_kept_ica:
      'The key to ICA stays until you sign out of ICA on your account page, or until ICA stops accepting it. When you sign out it is deleted here, Grotti asks ICA to make it invalid, and your links are removed. If you only remove a link, what was saved about it is deleted. What has already been sent stays on the list in ICA until you remove it there.',
    privacy_kept_account:
      'Your account stays until it is deleted. Ask whoever runs the server, or an admin, to do that. Then your ways to sign in, your email address, your connected apps, the key to ICA, the lists that only you see and the households that nobody else is in are deleted. What you have done on shared lists and in shared households stays there, with your name. Traces of your latest changes disappear after about 30 days, but your name stays on the server even if you only had lists of your own.',
    privacy_kept_log:
      'Whoever runs the server decides how long the log and any backups are kept. What you have deleted can stay in them for some time.',

    privacy_safe: 'How it is protected',
    privacy_safe_connection:
      'Passkeys and the Android app only work when the traffic to the server is encrypted (https).',
    privacy_safe_secrets:
      'There are no passwords that can leak. What keeps you signed in is saved on the server only in a form that nobody can sign in with, and keys to other services are saved encrypted.',
    privacy_safe_asked: 'Each time someone asks for something, the server checks that they may see it.',

    privacy_rights: 'Your rights',
    privacy_rights_text:
      'On your account page you can change your name and remove ways to sign in and connected apps. You can also ask whoever runs the server for a copy of your data, or to have it corrected or deleted. In the EU you can complain to the data protection authority of your country.',

    legal_changes: 'Changes',
    privacy_changes_text:
      'If Grotti starts to save something new, or to use something in a new way, this page is changed. It is then also written under “What’s new”.',

    terms_who_text:
      'The terms are between you and whoever runs the server. The people who develop Grotti are not part of them.',
    terms_account: 'Your account',
    terms_account_text:
      'The account is yours and nobody else should use it. Take care of what you sign in with, and tell whoever runs the server if someone else has got into the account. Others see the name you choose.',
    terms_use: 'What you may do',
    terms_use_text:
      'Use Grotti to plan, shop and keep things in order at home, by yourself or with others. You may not:',
    terms_use_law: 'do anything that is against the law or harms someone else',
    terms_use_break: 'try to get into other people’s accounts or lists, or disturb the server',
    terms_use_others: 'write sensitive things about others without their knowledge',
    terms_written: 'What you write',
    terms_written_text:
      'What you write is yours. You let the server save it and show it to those you share it with. Those who see a list can also change it and remove what is on it.',
    terms_promises: 'No guarantees',
    terms_promises_text:
      'Grotti is provided as is. The server can be down, have faults or lose data. Do not rely on Grotti where a mistake can be dangerous, such as with allergies. Always read the package then.',
    terms_promises_law:
      'As far as the law allows, neither whoever runs the server nor the people who develop Grotti are liable for harm that comes from using Grotti or from it not working. You keep all the rights that the law gives you.',
    terms_others: 'Other services',
    terms_others_text:
      'If you sign in with Google, link a list to ICA, or connect an app or a Byggvir, their own terms apply too. The link to ICA is not made or approved by ICA, and it can stop working.',
    terms_end: 'Leaving',
    terms_end_text:
      'You can stop whenever you want and ask to have the account deleted. Whoever runs the server can pause or delete an account that breaks the terms, and can change or close the server.',
    terms_privacy: 'What is saved about you is on the page',
    terms_changes_text:
      'If the terms change, the new ones are here with a new date. They apply if you go on using Grotti.',
  },
})
