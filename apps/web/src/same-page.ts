export const pageOf = (path: string): string => {
  const [page, list, beside] = /^(\/lists\/[^/]+)\/([^/]+)$/.exec(path) ?? []

  return page === undefined || list === undefined || beside === 'put-away' ? path : list
}
