export const isNarrow = (): boolean => matchMedia('(max-width: 1080px)').matches

export const isPhone = (): boolean => matchMedia('(max-width: 760px)').matches
