export const webAddress = (written: string): string => {
  const address = written.trim()

  return address === '' || /^[a-z]+:\/\//i.test(address) ? address : `https://${address}`
}

export const shortAddress = (address: string): string => address.replace(/^https:\/\//, '')
