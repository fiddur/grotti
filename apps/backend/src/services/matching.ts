const NOT_IN_WORDS = /[^\p{L}\p{N}]+/u

export const howWell = (name_keys: readonly string[], wanted: string): number => {
  if (name_keys.some((name) => name.startsWith(wanted))) return 2

  return name_keys.some((name) => name.split(NOT_IN_WORDS).some((word) => word.startsWith(wanted))) ? 1 : 0
}
