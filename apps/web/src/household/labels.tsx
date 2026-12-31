import { labelsIn } from '@grotti/shared'
import { useMemo } from 'preact/hooks'

import type { InHousehold } from './page.tsx'

import { call } from '../api.ts'
import { NamedInOrder } from './named.tsx'

export const Labels = (all: InHousehold) => {
  const { labels } = all.household
  const { lang } = all.here

  return (
    <NamedInOrder
      {...all}
      all={useMemo(() => labelsIn(lang, labels ?? []), [lang, labels])}
      kind={{
        texts: {
          title: 'labels',
          text: 'labels_text',
          add: 'add_label',
          name: 'label_name',
          remove: 'remove_label',
          remove_text: 'remove_label_text',
        },
        longest: 40,
        read: (household) => household.labels ?? [],
        write: (household_id, { wanted, before }) =>
          call('set_labels', { household_id, labels: wanted, before }),
      }}
    />
  )
}
