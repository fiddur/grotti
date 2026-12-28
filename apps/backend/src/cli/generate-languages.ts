import { writeFileSync } from 'node:fs'

import { langsThere, languagesFile } from './languages.ts'

const { file, content } = languagesFile(langsThere())

writeFileSync(file, content)
