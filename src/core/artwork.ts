import { UserError } from './format'
// Decode only raster input. Thumbnails contain no EXIF or original file metadata.
export async function resizeArtwork(file: Blob, max = 720) {
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type) || file.size > 15 * 1024 ** 2)
    throw new UserError('Escolha uma imagem JPG, PNG ou WebP de até 15 MB.')
  let image: ImageBitmap | HTMLImageElement
  try {
    if (typeof createImageBitmap === 'function') image = await createImageBitmap(file)
    else {
      const url = URL.createObjectURL(file)
      try {
        image = new Image()
        image.src = url
        await image.decode()
      } finally {
        URL.revokeObjectURL(url)
      }
    }
  } catch {
    throw new UserError('Não foi possível ler a capa. Escolha outra imagem.')
  }
  try {
    const dim = Math.min(image.width, image.height)
    if (!dim || image.width * image.height > 80000000)
      throw new UserError('A resolução desta imagem não é compatível.')
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new UserError('O navegador não permite gerar a miniatura.')
    for (const width of [max, 480, 320, 200]) {
      canvas.width = canvas.height = Math.min(dim, width, max)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(
        image,
        (image.width - dim) / 2,
        (image.height - dim) / 2,
        dim,
        dim,
        0,
        0,
        canvas.width,
        canvas.height,
      )
      const result = canvas.toDataURL('image/webp', 0.84)
      if (result.length < 165000) return result
    }
    throw new UserError('A capa excede o tamanho máximo. Escolha outra imagem.')
  } finally {
    if ('close' in image) image.close()
  }
}
