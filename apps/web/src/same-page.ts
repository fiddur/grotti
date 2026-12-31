export const pageOf = (path: string): string => {
  const [, list] = /^(\/lists\/[^/]+)\/(?!put-away(?:\?|$))[^/]+$/.exec(path) ?? []

  return list ?? path
}
