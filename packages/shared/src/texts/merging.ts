import { area } from './area.ts'

export const merging = area({
  sv: {
    merge: 'Slå ihop med en annan',
    merge_title: 'Slå ihop {name}',
    merge_which: 'Vilken är samma sak?',
    merge_search: 'Sök',
    merge_none: 'Hittar inget annat som heter så.',
    merge_alone: 'Det finns inget annat att slå ihop med.',
    merge_which_name: 'Vilket namn ska stå kvar?',
    merge_becomes: 'Det blir {name}, {amount}.',
    merge_becomes_plain: 'Det blir {name}.',
    merge_remember: 'Kom ihåg att de är samma sak',
    merge_remember_text:
      'De blir en sak i skafferiet också, med båda namnen, så att nästa {name} hamnar rätt.',
    merge_no_undo: 'Det går inte att ångra.',
    merge_do: 'Slå ihop',
    merge_back: 'Välj en annan',
    merge_gone: 'En av dem finns inte längre. Stäng och försök igen.',
  },
  en: {
    merge: 'Merge with another',
    merge_title: 'Merge {name}',
    merge_which: 'Which is the same thing?',
    merge_search: 'Search',
    merge_none: 'Nothing else has that name.',
    merge_alone: 'There is nothing else to merge it with.',
    merge_which_name: 'Which name stays?',
    merge_becomes: 'It becomes {name}, {amount}.',
    merge_becomes_plain: 'It becomes {name}.',
    merge_remember: 'Remember that they are the same',
    merge_remember_text:
      'They become one thing in the pantry too, with both names, so that the next {name} ends up here.',
    merge_no_undo: 'This cannot be undone.',
    merge_do: 'Merge',
    merge_back: 'Choose another',
    merge_gone: 'One of them is no longer there. Close this and try again.',
  },
})
