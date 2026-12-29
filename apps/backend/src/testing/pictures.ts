const START = '89504e470d0a1a0a0000000d49484452'

export const pngOf = (width: number, height = width, more = ''): Buffer => {
  const size = Buffer.alloc(8)
  size.writeUInt32BE(width, 0)
  size.writeUInt32BE(height, 4)

  return Buffer.concat([Buffer.from(START, 'hex'), size, Buffer.from(more)])
}

export const jpegOf = (width: number, height = width): Buffer => {
  const size = Buffer.alloc(4)
  size.writeUInt16BE(height, 0)
  size.writeUInt16BE(width, 2)

  return Buffer.concat([
    Buffer.from('ffd8ffe000104a46494600010100000100010000ffffdb00040101ffc400040101ffc2001108', 'hex'),
    size,
    Buffer.from('0301', 'hex'),
  ])
}
