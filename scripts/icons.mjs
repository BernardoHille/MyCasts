import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
const original = await readFile('public/brand/mark.svg', 'utf8')
for (const size of [32, 180, 192, 512]) {
  const render = async (svg, name) =>
    sharp(Buffer.from(svg), { density: 900 })
      .resize(size, size)
      .png()
      .toFile('public/brand/' + name + '-' + size + '.png')
  await render(original, 'icon')
  if (size >= 192)
    await render(
      original
        .replace('rx="15"', 'rx="0"')
        .replace('<path', '<path transform="translate(8 8) scale(.75)"'),
      'maskable',
    )
}
