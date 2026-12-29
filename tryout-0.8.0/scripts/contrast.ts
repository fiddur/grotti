import type { Page } from 'playwright-core'

export const weak = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    type C = [number, number, number, number]
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const seen_colors = new Map<string, C>()
    const read = (text: string): C => {
      const had = seen_colors.get(text)
      if (had) return had
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = 'rgba(0,0,0,0)'
      ctx.fillStyle = text
      ctx.fillRect(0, 0, 1, 1)
      const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data
      const made: C = [r, g, b, a / 255]
      seen_colors.set(text, made)
      return made
    }
    const over = (top: C, under: C): C => [0, 1, 2].map((i) => top[i]! * top[3] + under[i]! * (1 - top[3])).concat(1) as C
    const lum = (c: C) => {
      const [r, g, b] = c.slice(0, 3).map((v) => { const s = v! / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }) as [number, number, number]
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a: C, b: C) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
    const root = read(getComputedStyle(document.body).backgroundColor)
    const base: C = root[3] === 0 ? over(read(getComputedStyle(document.documentElement).backgroundColor), [255, 255, 255, 1]) : over(root, [255, 255, 255, 1])
    const under = (one: Element | null): C => {
      if (one === null) return base
      const style = getComputedStyle(one)
      const own = read(style.backgroundColor)
      if (one.tagName === 'DIALOG' || own[3] === 1) return over(own, base)
      const below = under(one.parentElement)
      const mixed = own[3] === 0 ? below : over(own, below)
      return mixed
    }
    const opacity = (one: Element | null): number => one === null ? 1 : Number(getComputedStyle(one).opacity) * opacity(one.parentElement)
    const hex = (c: C) => '#' + c.slice(0, 3).map((v) => Math.round(v!).toString(16).padStart(2, '0')).join('')
    const shown = (one: Element) => one.checkVisibility({ opacityProperty: true, visibilityProperty: true } as never)
    const path = (one: Element) => { const named = (e: Element | null) => e === null ? '' : `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().replaceAll(/\s+/g, '.') : ''}`; return `${named(one.parentElement)} > ${named(one)}` }
    const out = new Set<string>()
    const top = document.querySelector('dialog[open]') ?? document.body
    const judge = (one: Element, color: string, need: number, what: string) => {
      const back = under(one)
      const c = read(color)
      const seen = over([c[0], c[1], c[2], c[3] * opacity(one)], back)
      const got = ratio(seen, back)
      if (got < need) out.add(`${got.toFixed(2)} ${hex(seen)} on ${hex(back)} ${what} | ${path(one)}${one.closest('[disabled],[aria-disabled=true]') ? ' OFF' : ''}`)
    }
    const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim() ?? ''
      const one = walker.currentNode.parentElement
      if (text === '' || one === null || !shown(one) || ['SCRIPT', 'STYLE', 'OPTION'].includes(one.tagName)) continue
      const range = document.createRange(); range.selectNodeContents(walker.currentNode)
      const box = range.getBoundingClientRect()
      if (box.width < 2 || box.height < 2) continue
      const style = getComputedStyle(one)
      const size = parseFloat(style.fontSize)
      judge(one, style.color, size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5, `"${text.slice(0, 40)}"`)
    }
    for (const field of top.querySelectorAll<HTMLInputElement>('input,textarea,select')) {
      if (!shown(field) || field.getBoundingClientRect().width < 5) continue
      if (field.value !== '') judge(field, getComputedStyle(field).color, 4.5, `field "${field.value.slice(0, 20)}"`)
      else if (field.placeholder) judge(field, getComputedStyle(field, '::placeholder').color, 4.5, `placeholder "${field.placeholder}"`)
    }
    for (const icon of top.querySelectorAll('svg')) if (shown(icon) && icon.getBoundingClientRect().width > 4) judge(icon, getComputedStyle(icon).color, 3, 'icon')
    const sideways = document.documentElement.scrollWidth - document.documentElement.clientWidth
    if (sideways > 0) out.add(`SIDEWAYS ${sideways}`)
    for (const one of top.querySelectorAll<HTMLElement>('button, a, h1, h2, h3, label, span, p')) {
      if (!shown(one)) continue
      const style = getComputedStyle(one)
      if (style.overflowX === 'hidden' && one.scrollWidth > one.clientWidth + 1 && one.clientWidth > 8) out.add(`CUT "${one.textContent?.trim().slice(0, 50)}" ${one.scrollWidth}>${one.clientWidth} | ${path(one)}`)
      const box = one.getBoundingClientRect()
      if (box.width > 2 && box.right > innerWidth + 1 && !one.closest('.rooms, [class*=chips], pre, table')) out.add(`OUTSIDE "${one.textContent?.trim().slice(0, 40)}" ${Math.round(box.right)} | ${path(one)}`)
    }
    return [...out]
  })
