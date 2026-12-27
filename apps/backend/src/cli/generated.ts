import { buildOpenApi, buildRoutes } from '@grotti/shared/openapi'
import path from 'node:path'

import { version } from '../version.ts'

const root = path.join(import.meta.dirname, '..', '..', '..', '..')

export const generated = (): { file: string; content: string }[] => [
  {
    file: path.join(root, 'openapi.json'),
    content: `${JSON.stringify(buildOpenApi(version), null, 2)}\n`,
  },
  {
    file: path.join(root, 'packages', 'shared', 'src', 'generated', 'routes.ts'),
    content: buildRoutes(),
  },
]
