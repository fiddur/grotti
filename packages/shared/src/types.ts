import type { z } from 'zod'

import type { AndroidAppSchema, ChangelogSchema, ReleaseSchema, VersionInfoSchema } from './schemas/index.ts'

export type AndroidApp = z.infer<typeof AndroidAppSchema>
export type VersionInfo = z.infer<typeof VersionInfoSchema>
export type Release = z.infer<typeof ReleaseSchema>
export type Changelog = z.infer<typeof ChangelogSchema>
