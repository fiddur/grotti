import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/gabarito/wght.css'
import { render } from 'preact'
import { LocationProvider } from 'preact-iso'

import './app.css'
import { App } from './app.tsx'
import { startLive } from './copy/start.ts'
import './lists/lists.css'
import { keepNew, scrollBack } from './new-version.ts'

const root = document.querySelector('#app')
if (root !== null) {
  const live = await startLive(__GROTTI_VERSION__, keepNew())
  render(
    <LocationProvider>
      <App live={live} />
    </LocationProvider>,
    root,
  )
  scrollBack()
}
