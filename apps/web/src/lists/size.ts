import { useWindow } from '../use-window.ts'

const NARROW = '(max-width: 1080px)'

export const isNarrow = (): boolean => matchMedia(NARROW).matches

export const useNarrow = (): boolean => useWindow(NARROW)

export const isPhone = (): boolean => matchMedia('(max-width: 760px)').matches
