import type { Changelog, VersionInfo } from '@grotti/shared'

const read = async <Answer>(path: string): Promise<Answer> => {
  const response = await fetch(path, { credentials: 'same-origin' })
  if (!response.ok) throw new Error(`GET ${path} answered ${response.status}`)

  return response.json()
}

export const api = {
  getVersion: () => read<VersionInfo>('/api/version'),
  getChangelog: () => read<Changelog>('/api/changelog'),
}
