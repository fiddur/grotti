import { z } from 'zod'

const version = z.string().regex(/^\d+\.\d+\.\d+$/)

export const AndroidAppSchema = z.object({
  size: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
})

export const VersionInfoSchema = z.object({
  version,
  build: z.string(),
  oldest_app: version,
  android_app: AndroidAppSchema.nullable(),
  source_url: z.url(),
})

export const ReleaseSchema = z.object({
  version,
  date: z.iso.date(),
  notes: z.array(z.object({ sv: z.string().min(1), en: z.string().min(1) })).min(1),
})

export const ChangelogSchema = z.object({
  releases: z.array(ReleaseSchema),
})
