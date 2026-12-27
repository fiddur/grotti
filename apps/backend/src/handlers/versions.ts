import { operations } from '@grotti/shared/operations'

import { handleOpen } from '../gateway/handler.ts'
import { getChangelog, getVersion } from '../services/versions.ts'

export const versions = {
  get_version: handleOpen(operations.get_version, ({ deps }) => getVersion(deps)),
  get_changelog: handleOpen(operations.get_changelog, () => getChangelog()),
}
