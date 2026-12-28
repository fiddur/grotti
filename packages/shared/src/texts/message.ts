interface Written {
  text: string
}

interface Hole {
  name: string
}

export interface Plural {
  count: string
  forms: ReadonlyMap<string, readonly Part[]>
}

export type Part = Written | Hole | Plural

interface Read<What> {
  what: What
  rest: string
}

const PLAIN = /^[^{}#]+/
const HOLE = /^\{(\w+)\}/
const PLURAL = /^\{\s*(\w+)\s*,\s*plural\s*,\s*/
const FORM = /^(zero|one|two|few|many|other)\s*\{/

const readForms = (from: string, count: string): Read<Plural> | undefined => {
  const forms = new Map<string, readonly Part[]>()
  let rest = from

  while (!rest.startsWith('}')) {
    const [start, category] = FORM.exec(rest) ?? []
    if (start === undefined || category === undefined || forms.has(category)) return undefined
    const form = readParts(rest.slice(start.length), count)
    if (!form?.rest.startsWith('}')) return undefined
    forms.set(category, form.what)
    rest = form.rest.slice(1).trimStart()
  }

  return forms.has('other') ? { what: { count, forms }, rest: rest.slice(1) } : undefined
}

const readPart = (from: string, count: string | undefined): Read<Part> | undefined => {
  const plain = PLAIN.exec(from)?.[0]
  if (plain !== undefined) return { what: { text: plain }, rest: from.slice(plain.length) }

  if (from.startsWith('#')) {
    return { what: count === undefined ? { text: '#' } : { name: count }, rest: from.slice(1) }
  }

  const [hole, name] = HOLE.exec(from) ?? []
  if (hole !== undefined && name !== undefined) return { what: { name }, rest: from.slice(hole.length) }

  const [plural, counted] = PLURAL.exec(from) ?? []
  if (plural === undefined || counted === undefined || count !== undefined) return undefined

  return readForms(from.slice(plural.length), counted)
}

const readParts = (from: string, count?: string): Read<readonly Part[]> | undefined => {
  const parts: Part[] = []
  let rest = from

  while (rest !== '' && !rest.startsWith('}')) {
    const part = readPart(rest, count)
    if (part === undefined) return undefined
    parts.push(part.what)
    rest = part.rest
  }

  return { what: parts, rest }
}

export const readMessage = (text: string): readonly Part[] | undefined => {
  const read = readParts(text)

  return read?.rest === '' ? read.what : undefined
}

export type Values = Readonly<Record<string, string | number>>

const write = (parts: readonly Part[], values: Values, categoryOf: (count: number) => string): string =>
  parts
    .map((part) => {
      if ('text' in part) return part.text
      if ('name' in part) return String(values[part.name] ?? `{${part.name}}`)
      const { count, forms } = part

      return write(
        forms.get(categoryOf(Number(values[count]))) ?? forms.get('other') ?? [],
        values,
        categoryOf,
      )
    })
    .join('')

export const writeMessage = (text: string, values: Values, categoryOf: (count: number) => string): string =>
  text.includes('{') ? write(readMessage(text) ?? [{ text }], values, categoryOf) : text

export const formsOf = (text: string): string[] => {
  const [first] = readMessage(text) ?? []

  return first !== undefined && 'forms' in first
    ? [...first.forms.values()].map((form) => write(form, {}, () => 'other'))
    : [text]
}

export const wordsOf = (text: string | undefined): string[] =>
  (text ?? '')
    .split(',')
    .map((word) => word.trim())
    .filter((word) => word !== '')

export interface Names {
  shown: readonly string[]
  counted: readonly string[]
}

const namesOf = (parts: readonly Part[]): Names =>
  parts.reduce<Names>(
    ({ shown, counted }, part) => {
      if ('text' in part) return { shown, counted }
      if ('name' in part) return { shown: [...shown, part.name], counted }
      const within = [...part.forms.values()].map(namesOf)

      return {
        shown: [...shown, ...within.flatMap((names) => names.shown)],
        counted: [...counted, part.count],
      }
    },
    { shown: [], counted: [] },
  )

export const namesIn = (text: string): Names => {
  const { shown, counted } = namesOf(readMessage(text) ?? [])

  return { shown: [...new Set(shown)], counted }
}

export const shownBy = (text: string, category: string): string[] =>
  (readMessage(text) ?? []).flatMap((part) => {
    if ('text' in part) return []
    if ('name' in part) return [part.name]

    return namesOf(part.forms.get(category) ?? []).shown
  })

export const categoriesIn = (text: string): string[] =>
  (readMessage(text) ?? []).flatMap((part) => ('forms' in part ? [...part.forms.keys()] : []))
