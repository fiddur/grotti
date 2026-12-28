import { buildOpenApi, buildRoutes } from '@grotti/shared/openapi'
import path from 'node:path'

import { packageVersion } from '../version.ts'
import { androidArguments } from './arguments.ts'
import { langsThere, languagesFile, root } from './languages.ts'

export const generated = (): { file: string; content: string }[] => [
  languagesFile(langsThere()),
  {
    file: path.join(root, 'openapi.json'),
    content: `${JSON.stringify(buildOpenApi(packageVersion), null, 2)}\n`,
  },
  {
    file: path.join(root, 'packages', 'shared', 'src', 'generated', 'routes.ts'),
    content: buildRoutes(),
  },
  androidArguments(),
]
