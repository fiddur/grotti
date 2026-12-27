export const notPages = /^\/(api|assets|mcp|oauth|\.well-known)(\/|$)|\.[^/]+$/

export const isPage = (path: string): boolean => !notPages.test(path)
