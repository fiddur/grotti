import type { Lang } from '../lang.ts'

export const area = <Key extends string>(texts: Record<Lang, Record<Key, string>>) => texts
