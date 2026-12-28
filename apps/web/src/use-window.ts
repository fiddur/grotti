import { useEffect, useState } from 'preact/hooks'

export const useWindow = (query: string): boolean => {
  const [fits, setFits] = useState(() => matchMedia(query).matches)

  useEffect(() => {
    const asked = matchMedia(query)
    const tell = () => setFits(asked.matches)
    tell()
    asked.addEventListener('change', tell)

    return () => asked.removeEventListener('change', tell)
  }, [query])

  return fits
}
