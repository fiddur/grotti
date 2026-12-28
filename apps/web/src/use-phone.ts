import { useEffect, useState } from 'preact/hooks'

const phone = () => matchMedia('(max-width: 760px)')

export const usePhone = (): boolean => {
  const [is_phone, setPhone] = useState(() => phone().matches)

  useEffect(() => {
    const asked = phone()
    const tell = () => setPhone(asked.matches)
    tell()
    asked.addEventListener('change', tell)

    return () => asked.removeEventListener('change', tell)
  }, [])

  return is_phone
}
