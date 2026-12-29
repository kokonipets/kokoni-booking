import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_COOKIE, STAFF_COOKIE, cookieOptions } from '@/lib/staffSession'

export const dynamic = 'force-dynamic'

// POST /api/auth/logout?scope=admin|groomer|all — end the login on this device.
export async function POST(req: NextRequest) {
  const scope = req.nextUrl.searchParams.get('scope') ?? 'all'
  const res = NextResponse.json({ success: true })
  if (scope !== 'groomer') res.cookies.set(ADMIN_COOKIE, '', cookieOptions(0))
  if (scope !== 'admin') res.cookies.set(STAFF_COOKIE, '', cookieOptions(0))
  return res
}
