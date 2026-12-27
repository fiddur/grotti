import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/gabarito/wght.css'
import { render } from 'preact'
import { LocationProvider } from 'preact-iso'

import './app.css'
import { App } from './app.tsx'
import './recipes.css'

const root = document.querySelector('#app')
if (root !== null) {
  render(
    <LocationProvider>
      <App />
    </LocationProvider>,
    root,
  )
}
