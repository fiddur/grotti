import type { Plugin } from 'vite'

import preact from '@preact/preset-vite'
import { createHash } from 'node:crypto'
import { globSync, readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import path from 'node:path'
import { defineConfig } from 'vite'

import { notPages } from '../../packages/shared/src/pages.ts'

const here = import.meta.dirname

const { version }: { version: string } = JSON.parse(
  readFileSync(path.join(here, '../../package.json'), 'utf8'),
)

const isKept = (file: string): boolean => !/\.(map|txt)$|^licences|^screenshots/.test(file)

const worker = (): Plugin => ({
  name: 'grotti-worker',
  apply: 'build',
  generateBundle(_, bundle) {
    const shown = globSync('**/*.*', { cwd: path.join(here, 'public') }).filter(isKept)
    const made = Object.keys(bundle).filter(isKept)
    const files = [...new Set([...made, 'index.html', ...shown])].toSorted().map((file) => `/${file}`)
    const hash = createHash('sha256').update(files.join('\n'))
    for (const file of shown) hash.update(readFileSync(path.join(here, 'public', file)))
    const page = bundle['index.html']
    if (page?.type === 'asset') hash.update(page.source)
    const source = [
      `const FILES = ${JSON.stringify(files)}`,
      `const CACHE = 'grotti-${hash.digest('hex').slice(0, 16)}'`,
      `const NOT_PAGES = ${String(notPages)}`,
      stripTypeScriptTypes(readFileSync(path.join(here, 'worker', 'worker.ts'), 'utf8')),
    ].join('\n')
    this.emitFile({ type: 'asset', fileName: 'sw.js', source })
  },
})

export default defineConfig({
  plugins: [preact(), worker()],
  define: { __GROTTI_VERSION__: JSON.stringify(version) },
  server: {
    proxy: Object.fromEntries(
      ['/api', '/mcp', '/oauth', '/.well-known'].map((prefix) => [
        prefix,
        { target: 'http://localhost:3000', changeOrigin: true },
      ]),
    ),
  },
  build: { sourcemap: true, assetsInlineLimit: 0 },
})
