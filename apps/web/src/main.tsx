import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/gabarito/wght.css'
import { render } from 'preact'
import { LocationProvider } from 'preact-iso'

import type { Live } from './copy/live.ts'

import './app.css'
import { App } from './app.tsx'
import { startLive } from './copy/start.ts'
import './lists/lists.css'
import { ignoreTapsOnMoved } from './moved.ts'
import './pantry/pantry.css'
import { keepNew, scrollBack } from './new-version.ts'
import './recipes.css'

const root = document.querySelector('#app')
if (root !== null) {
  const held: { live?: Live } = {}
  const live = await startLive(
    __GROTTI_VERSION__,
    keepNew(() => held.live?.isOnlyHere() ?? false),
  )
  held.live = live
  render(
    <LocationProvider>
      <App live={live} />
    </LocationProvider>,
    root,
  )
  ignoreTapsOnMoved(root)
  scrollBack()
}
