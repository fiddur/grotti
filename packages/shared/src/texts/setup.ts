import { area } from './area.ts'

export const setup = area({
  sv: {
    mill_running: 'Kvarnen är igång',
    mill_running_text: 'Servern fungerar. Konton och inköpslistor kommer i senare versioner.',
    setup_code: 'Startkoden',
    setup_code_text:
      'Det första kontot får sköta servern och behöver en startkod. Den står i containerns logg varje gång servern startar.',
  },
  en: {
    mill_running: 'The mill is running',
    mill_running_text: 'The server works. Accounts and shopping lists come in later versions.',
    setup_code: 'The setup code',
    setup_code_text:
      'The first account gets to run the server, and needs a setup code. It is in the container’s log each time the server starts.',
  },
})
