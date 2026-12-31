import type { Lang, ListLang } from './lang.ts'
import type { Item, Label } from './types.ts'

import { langOnList, usualNames } from './usual.ts'

export const usualLabels = ['label_needed_now', 'label_if_found'] as const

export const usualEmojis = { label_needed_now: '❗', label_if_found: '👀' } as const

export const { shownIn: labelsIn, named: labelWith } = usualNames(usualLabels)

export const labelsOn = (
  list: { lang?: ListLang | undefined },
  labels: readonly Label[],
  reader: Lang,
): Label[] => labelsIn(langOnList(list, reader), labels)

export const labelsOf = ({ label_ids = [] }: Pick<Item, 'label_ids'>, labels: readonly Label[]): Label[] =>
  labels.filter(({ id }) => label_ids.includes(id))
