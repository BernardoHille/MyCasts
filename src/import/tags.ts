import { parseBlob } from 'music-metadata'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import type { Tags } from '@/core/metadata'
export async function checksum(blob: Blob) {
  const hash = sha256.create()
  const stride = 2 * 1024 ** 2
  for (let n = 0; n < blob.size; n += stride)
    hash.update(new Uint8Array(await blob.slice(n, n + stride).arrayBuffer()))
  return 'sha256:' + bytesToHex(hash.digest())
}
const round = (value?: number) =>
  value && Number.isFinite(value) && value > 0 && value <= 8640000000000000
    ? Math.round(value)
    : undefined
// Keep the file intact. Only the searchable copy of its tags is normalized.
export function tagText(value?: string, limit = 2000) {
  return (
    value
      ?.replaceAll('\u0000', '')
      .trim()
      .slice(0, limit)
      .replace(/[\uD800-\uDFFF]/gu, '') || undefined
  )
}
const str = (n?: number) => (n !== undefined && n >= 0 ? String(n) : undefined)
export async function readTags(blob: Blob, partial = false): Promise<Tags> {
  const tags: Tags = {}
  try {
    const meta = await parseBlob(
      blob,
      partial ? { skipPostHeaders: true } : { duration: true, estimateDuration: true },
    )
    const c = meta.common,
      format = meta.format
    const picture = c.picture?.find(
      (p) =>
        p.data.length > 0 &&
        p.data.length < 15 * 1024 ** 2 &&
        /^image\/(?:jpeg|png|webp)$/i.test(p.format),
    )
    tags.title = tagText(c.title, 600)
    tags.artist = tagText(c.albumArtist || c.getArtist() || c.artist)
    tags.album = tagText(c.album)
    tags.show = tagText(c.tvShow || c.album, 300)
    tags.date = c.originalDate || c.releaseDate || c.date || c.recordingDate
    tags.year = c.originalYear || c.year
    tags.number = str(c.tvEpisode ?? c.trackNumber)
    tags.season = str(c.tvSeason ?? c.discNumber)
    tags.genre = tagText(c.categories?.[0] || c.genres?.[0])
    tags.description = tagText(
      c.longDescription || c.description?.join('\n') || c.comments?.find((v) => v.text)?.text,
      50000,
    )
    tags.duration = !partial && format.duration ? round(format.duration * 1000) : undefined
    tags.bitrate = round(format.bitrate)
    tags.sampleRate = round(format.sampleRate)
    // A short initial bitrate estimate can be far off for raw variable-bitrate AAC.
    if (!partial && format.container?.startsWith('ADTS') && tags.sampleRate)
      tags.adtsSamples = round(format.numberOfSamples)
    tags.codec = tagText(format.codec || format.container, 400)
    if (picture) tags.cover = new Blob([Uint8Array.from(picture.data)], { type: picture.format })
    if (!tags.codec && !partial) tags.warning = 'Formato de áudio não reconhecido.'
  } catch {
    tags.warning = partial
      ? 'Tags incompletas. Confira os campos.'
      : 'Não foi possível ler as tags. Confira o formato e o título.'
  }
  if (!partial) tags.checksum = await checksum(blob)
  return tags
}
