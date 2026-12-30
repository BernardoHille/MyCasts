import { owner, reject } from '@/server/auth'
import { readGrant, configured } from '@/server/google'
export async function GET(req: Request) {
  try {
    const { user } = await owner(req)
    const grant = await readGrant(user.id)
    return Response.json({
      id: user.id,
      email: user.email || '',
      name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'Minha conta',
      drive: !!grant,
      broad: !!grant?.broad,
      driveReady: configured(),
    })
  } catch (e) {
    return reject(e)
  }
}
