import { area } from './area.ts'

export const sections = area({
  sv: {
    section_fruit: 'Frukt och grönt',
    section_bread: 'Bröd',
    section_dairy: 'Mejeri och ägg',
    section_meat: 'Kött, fisk och chark',
    section_dry: 'Skafferivaror',
    section_frozen: 'Fryst',
    section_drinks: 'Dryck',
    section_cleaning: 'Städ och papper',
  },
  en: {
    section_fruit: 'Fruit and vegetables',
    section_bread: 'Bread',
    section_dairy: 'Dairy and eggs',
    section_meat: 'Meat and fish',
    section_dry: 'Dry goods',
    section_frozen: 'Frozen',
    section_drinks: 'Drinks',
    section_cleaning: 'Cleaning and paper',
  },
})
