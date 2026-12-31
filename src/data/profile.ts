import { UserError } from '@/core/format'
import { defaultDevice, DEMO, uuid, type Account, type Device } from '@/core/model'
import { cacheBudget } from '@/media/cache'
import { access, type LibraryDB } from './db'

const accessRequired = () => new UserError('Conecte-se à internet para entrar neste aparelho.')

// Only the active account can authorize offline entry. A stale preference saved in
// another tab or an older version of the library must never grant that permission.
export async function activateProfile(
  db: LibraryDB,
  account: Account,
  offline: boolean,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  if (db.owner !== account.id) throw accessRequired()
  const saved = await db.read('device')
  if (!saved) {
    const cacheMB = Math.floor(
      (await cacheBudget(matchMedia('(max-width: 760px)').matches ? 1024 : 5120)) / 1024 ** 2,
    )
    signal.throwIfAborted()
    await db.transaction('rw', db.meta, async () => {
      if (!(await db.read('device')))
        await db.meta.put({ id: 'device', value: { ...defaultDevice, cacheMB } })
    })
  }
  await access.transaction('rw', access.active, async () => {
    const current = await access.active.get('active')
    const previous = current?.account.id === account.id ? current : undefined
    signal.throwIfAborted()
    if (offline) {
      if (!previous?.trusted) throw accessRequired()
      return
    }
    await access.active.put({
      id: 'active',
      account,
      nonce: previous?.nonce ?? uuid(),
      trusted: DEMO || previous?.trusted === true,
      lastVerified: Date.now(),
    })
  })
  const device = await readProfile(db)
  if (offline && !device.trusted) throw accessRequired()
  return device
}

export async function readProfile(db: LibraryDB): Promise<Device> {
  const [stored, session] = await Promise.all([db.read('device'), access.active.get('active')])
  if (!session || session.account.id !== db.owner) throw accessRequired()
  return { ...defaultDevice, ...stored, trusted: session.trusted }
}

export async function saveProfile(db: LibraryDB, changes: Partial<Device>, signal: AbortSignal) {
  const { trusted, ...patch } = changes
  signal.throwIfAborted()
  if (trusted !== undefined)
    await access.transaction('rw', access.active, async () => {
      const session = await access.active.get('active')
      signal.throwIfAborted()
      if (!session || session.account.id !== db.owner) throw accessRequired()
      await access.active.update('active', { trusted })
    })
  // Serialize read-modify-write across tabs. Only merge fields the user edited.
  if (Object.keys(patch).length)
    await db.transaction('rw', db.meta, async () => {
      const stored = await db.read('device')
      signal.throwIfAborted()
      await db.meta.put({
        id: 'device',
        value: { ...defaultDevice, ...stored, ...patch, trusted: false },
      })
    })
  return readProfile(db)
}
