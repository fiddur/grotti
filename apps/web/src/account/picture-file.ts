const ACROSS = 256

const QUALITY = 0.85

export const squareIn = ({ width, height }: { width: number; height: number }) => {
  const side = Math.min(width, height)

  return { x: (width - side) / 2, y: (height - side) / 2, side }
}

export const pictureFrom = async (file: Blob): Promise<string> => {
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = ACROSS
  canvas.height = ACROSS
  const paper = canvas.getContext('2d')
  if (paper === null) throw new Error('This browser cannot draw')

  const { x, y, side } = squareIn(image)
  paper.fillStyle = 'white'
  paper.fillRect(0, 0, ACROSS, ACROSS)
  paper.imageSmoothingQuality = 'high'
  paper.drawImage(image, x, y, side, side, 0, 0, ACROSS, ACROSS)
  image.close()

  return canvas.toDataURL('image/jpeg', QUALITY).replace(/^.*,/, '')
}
