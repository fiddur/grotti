export type PictureType = 'image/jpeg' | 'image/png'

export interface PictureKind {
  type: PictureType
  width: number
  height: number
}

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const pngKind = (content: Buffer): PictureKind | undefined =>
  content.length >= 24 && content.toString('latin1', 12, 16) === 'IHDR'
    ? { type: 'image/png', width: content.readUInt32BE(16), height: content.readUInt32BE(20) }
    : undefined

const NOT_FRAMES = [0xc4, 0xc8, 0xcc]

const isFrame = (marker: number): boolean => marker >= 0xc0 && marker <= 0xcf && !NOT_FRAMES.includes(marker)

const START_OF_DATA = 0xda

const jpegKind = (content: Buffer): PictureKind | undefined => {
  let at = 2
  while (at + 9 <= content.length && content[at] === 0xff) {
    const marker = content.readUInt8(at + 1)
    const length = marker === 0xff ? 1 : 2 + content.readUInt16BE(at + 2)
    if (isFrame(marker)) {
      return { type: 'image/jpeg', height: content.readUInt16BE(at + 5), width: content.readUInt16BE(at + 7) }
    }
    if (marker === START_OF_DATA) return undefined
    at += length
  }

  return undefined
}

export const pictureKind = (content: Buffer): PictureKind | undefined => {
  if (content.subarray(0, PNG_START.length).equals(PNG_START)) return pngKind(content)

  return content[0] === 0xff && content[1] === 0xd8 ? jpegKind(content) : undefined
}
