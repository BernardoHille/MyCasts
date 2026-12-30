function files(entry: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = entry.createReader()
  const all: FileSystemEntry[] = []
  return new Promise((resolve, reject) => {
    const step = () =>
      reader.readEntries((chunk) => {
        if (!chunk.length) {
          resolve(all)
          return
        }
        all.push(...chunk)
        step()
      }, reject)
    step()
  })
}
export async function readDrop(transfer: DataTransfer) {
  const fallback = Array.from(transfer.files)
  const entries = Array.from(transfer.items)
    .map((item) => item.webkitGetAsEntry?.())
    .filter((v): v is FileSystemEntry => !!v)
  if (!entries.some((x) => x.isDirectory)) return fallback
  const results: File[] = []
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    if (entry.isDirectory) {
      const children = await files(entry as FileSystemDirectoryEntry)
      for (const child of children) entries.push(child)
    } else if (entry.isFile) {
      const file = await new Promise<File>((ok, fail) => (entry as FileSystemFileEntry).file(ok, fail))
      try {
        Object.defineProperty(file, 'webkitRelativePath', { value: entry.fullPath.replace(/^\//, '') })
      } catch {}
      results.push(file)
    }
  }
  return results
}
