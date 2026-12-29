import { useWindow } from './use-window.ts'

export const usePhone = (): boolean => useWindow('(max-width: 760px)')
