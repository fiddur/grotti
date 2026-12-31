import { sectionsIn } from '@grotti/shared'
import { useMemo } from 'preact/hooks'

import type { InHousehold } from './page.tsx'

import { call } from '../api.ts'
import { NamedInOrder } from './named.tsx'

export const StoreOrder = (all: InHousehold) => {
  const { sections } = all.household
  const { lang } = all.here

  return (
    <NamedInOrder
      {...all}
      all={useMemo(() => sectionsIn(lang, sections), [lang, sections])}
      kind={{
        texts: {
          title: 'store_order',
          text: 'store_order_text',
          add: 'add_section',
          name: 'section_name',
          remove: 'remove_section',
          remove_text: 'remove_section_text',
        },
        longest: 200,
        has_emoji: false,
        read: (household) => household.sections,
        write: (household_id, { wanted, before }) =>
          call('set_store_order', { household_id, sections: wanted, before }),
      }}
    />
  )
}
