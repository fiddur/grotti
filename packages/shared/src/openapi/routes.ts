import { operationNamed, operationNames } from '../operations/index.ts'

export const buildRoutes = (): string =>
  [
    '// Made by pnpm generate from the operations. Change those instead.',
    'export const routes = {',
    ...operationNames.map((name) => {
      const { method, path } = operationNamed(name)

      return `  ${name}: ['${method}', '${path}'],`
    }),
    '} as const',
    '',
  ].join('\n')
