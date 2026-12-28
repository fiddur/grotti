import { area } from './area.ts'

export const merging = area({
  sv: {
    merge: 'Slå ihop med en annan',
    merge_title: 'Slå ihop {name}',
    merge_which: 'Vilken är samma sak?',
    merge_search: 'Sök',
    merge_more: 'Sök för att se fler. Det finns {count} till.',
    merge_none: 'Hittar inget annat som heter så.',
    merge_alone: 'Det finns inget annat att slå ihop med.',
    merge_which_name: 'Vilket namn ska stå kvar?',
    merge_becomes: 'Blir {name}, {amount}',
    merge_becomes_plain: 'Blir {name}',
    merge_remember: 'Kom ihåg att de är samma sak',
    merge_remember_text:
      'De blir en sak i skafferiet också, med båda namnen, så att nästa {name} hamnar rätt.',
    merge_no_undo: 'Det går inte att ångra.',
    merge_do: 'Slå ihop',
    merge_gone: 'En av dem finns inte längre. Stäng och försök igen.',
  },
  en: {
    merge: 'Merge with another',
    merge_title: 'Merge {name}',
    merge_which: 'Which is the same thing?',
    merge_search: 'Search',
    merge_more: 'Search to see more. There are {count} others.',
    merge_none: 'Nothing else has that name.',
    merge_alone: 'There is nothing else to merge it with.',
    merge_which_name: 'Which name stays?',
    merge_becomes: 'Becomes {name}, {amount}',
    merge_becomes_plain: 'Becomes {name}',
    merge_remember: 'Remember that they are the same',
    merge_remember_text:
      'They become one thing in the pantry too, with both names, so that the next {name} ends up here.',
    merge_no_undo: 'This cannot be undone.',
    merge_do: 'Merge',
    merge_gone: 'One of them is no longer there. Close this and try again.',
  },
})
