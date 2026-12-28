import { z } from 'zod'

import { named } from './named.ts'

const version = z.string().regex(/^\d+\.\d+\.\d+$/)

export const AndroidAppSchema = named(
  'AndroidApp',
  'The Android app that this server carries, at /app/grotti.apk',
  z.object({
    size: z.int().positive(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
)

export const VersionInfoSchema = named(
  'VersionInfo',
  'The version of the server, and the oldest Android app it syncs with',
  z.object({
    version,
    build: z.string(),
    oldest_app: version,
    android_app: AndroidAppSchema.nullable(),
    source_url: z.url(),
  }),
)

export const ReleaseNoteSchema = named(
  'ReleaseNote',
  'One piece of news, in each language',
  z.object({ sv: z.string().min(1), en: z.string().min(1) }),
)

export const ReleaseSchema = named(
  'Release',
  'What is new in one version',
  z.object({ version, date: z.iso.date(), notes: z.array(ReleaseNoteSchema).min(1) }),
)

export const ChangelogSchema = named(
  'Changelog',
  'All releases, newest first',
  z.object({ releases: z.array(ReleaseSchema) }),
)
