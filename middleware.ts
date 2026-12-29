import { NextRequest, NextResponse } from 'next/server'
import { isPromoLinkDisabled } from '@/lib/promo-links'
import { ADMIN_COOKIE, RECHECK_AFTER, STAFF_COOKIE, accessFor, cookieFor, cookieOptions, openSession, passwordMark, sealSession, type StaffSession } from '@/lib/staffSession'

// Promo links like /book?promo=DOUBLE11 (sent in announcements) remember the
// code in a cookie for the rest of the booking, including after the language
// redirect below or a language switch on the page. /api/appointments reads it
// and attaches the code to the new appointment so checkout pre-applies it.
const PROMO_COOKIE = 'kokoni_promo'

function withPromo(request: NextRequest, res: NextResponse) {
  const raw = request.nextUrl.searchParams.get('promo')
  if (!raw) return res
  const code = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 30)
  if (!code) return res
  // Link turned off (lib/promo-links.ts): don't remember it, and clear any old cookie for it.
  if (isPromoLinkDisabled(code)) {
    if (isPromoLinkDisabled(request.cookies.get(PROMO_COOKIE)?.value)) res.cookies.delete(PROMO_COOKIE)
    return res
  }
  res.cookies.set(PROMO_COOKIE, code, { path: '/', maxAge: 60 * 60 * 24 * 7, sameSite: 'lax', secure: true })
  return res
}

// Redirect to a Chinese booking page, keeping the query string (e.g. ?walkin=1).
function zhUrl(request: NextRequest, path: string) {
  const u = new URL(path, request.url)
  u.search = request.nextUrl.search
  return u
}

// Once an hour per session: ask the staff table if the account is still active with the same role and password.
// 'unknown' (database unreachable) keeps the current session so a hiccup never locks the salon out.
async function recheck(s: StaffSession): Promise<'ok' | 'gone' | 'unknown'> {
  try {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/staff?id=eq.${encodeURIComponent(s.id)}&select=is_active,role,password_hash`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store',
    })
    if (!res.ok) return 'unknown'
    const rows = await res.json() as { is_active: boolean | null; role: string; password_hash: string | null }[]
    const me = rows[0]
    return me && me.is_active !== false && me.role === s.role && (await passwordMark(me.password_hash)) === s.pw ? 'ok' : 'gone'
  } catch { return 'unknown' }
}

// Staff APIs: no valid login cookie → 401 before the route ever runs.
async function guardApi(request: NextRequest) {
  const access = accessFor(request.nextUrl.pathname, request.method)
  let who: StaffSession | null = null
  let renewed: string | null = null
  for (const name of [ADMIN_COOKIE, STAFF_COOKIE]) {
    const s = await openSession(request.cookies.get(name)?.value)
    if (!s || cookieFor(s.role) !== name) continue
    if (Date.now() / 1000 - s.iat > RECHECK_AFTER) {
      const state = await recheck(s)
      if (state === 'gone') continue
      if (state === 'ok') renewed = await sealSession({ id: s.id, name: s.name, role: s.role, pw: s.pw })
    }
    who = s
    break
  }
  if (access !== 'public' && !who) {
    return NextResponse.json({ error: 'Please sign in' }, { status: 401, headers: { 'x-kokoni-login': 'required', 'Cache-Control': 'no-store' } })
  }
  if (access === 'admin' && who?.role !== 'admin') {
    return NextResponse.json({ error: 'Admin account required' }, { status: 403, headers: { 'Cache-Control': 'no-store' } })
  }
  // Tell the route who is calling. Always overwritten here, so callers can't fake it.
  const headers = new Headers(request.headers)
  headers.set('x-staff-role', who?.role ?? '')
  headers.set('x-staff-name', encodeURIComponent(who?.name ?? ''))
  const res = NextResponse.next({ request: { headers } })
  if (renewed && who) res.cookies.set(cookieFor(who.role), renewed, cookieOptions())
  return res
}

export async function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl
  if (pathname.startsWith('/api/')) return guardApi(request)

  // Chinese booking pages: only remember a promo code if the link has one.
  if (pathname !== '/book') return withPromo(request, NextResponse.next())

  // If user explicitly chose English (via ?lang=en), let them through
  if (searchParams.get('lang') === 'en') return withPromo(request, NextResponse.next())

  // Kiosk walk-in: always start in English (customers can switch language on the page itself).
  if (searchParams.get('walkin') === '1') return withPromo(request, NextResponse.next())

  const acceptLanguage = request.headers.get('accept-language') || ''
  const lang = acceptLanguage.toLowerCase()

  // Traditional Chinese: zh-TW, zh-HK, zh-Hant
  if (lang.includes('zh-tw') || lang.includes('zh-hk') || lang.includes('zh-hant')) {
    return withPromo(request, NextResponse.redirect(zhUrl(request, '/book-zh-tw')))
  }

  // Simplified Chinese: zh-CN, zh-SG, zh-Hans, or generic zh
  if (lang.includes('zh-cn') || lang.includes('zh-sg') || lang.includes('zh-hans') || /\bzh\b/.test(lang)) {
    return withPromo(request, NextResponse.redirect(zhUrl(request, '/book-zh-cn')))
  }

  return withPromo(request, NextResponse.next())
}

export const config = {
  matcher: ['/book', '/book-zh-tw', '/book-zh-cn', '/api/admin/:path*', '/api/groomer/:path*', '/api/cashier/:path*', '/api/push/:path*'],
}
