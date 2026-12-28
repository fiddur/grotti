import { z } from 'zod'

import { ChangelogSchema, VersionInfoSchema } from '../schemas/versions.ts'
import { area } from './define.ts'

export const versions = area({
  get_version: {
    method: 'GET',
    path: '/api/version',
    about: 'The version of the server, the oldest Android app it syncs with, and the Android app it carries.',
    needs: 'nothing',
    reads: true,
    input: z.object({}),
    output: VersionInfoSchema,
  },
  get_changelog: {
    method: 'GET',
    path: '/api/changelog',
    about: 'What is new in each version, in Swedish and English, newest first.',
    needs: 'nothing',
    reads: true,
    input: z.object({}),
    output: ChangelogSchema,
  },
})
