import { useEffect, useState } from 'preact/hooks'

export const useToken = (read: () => string): string => {
  const [token, setToken] = useState(read)

  useEffect(() => {
    const stop = new AbortController()
    globalThis.addEventListener('hashchange', () => setToken(read()), { signal: stop.signal })

    return () => stop.abort()
  }, [])

  return token
}
