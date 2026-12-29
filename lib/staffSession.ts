// Staff login sessions, checked on the SERVER (middleware.ts) before any staff data is returned.
// The login routes set an httpOnly signed cookie; pages can't read or change it.
// Works in both the edge middleware and Node routes (Web Crypto only).
//   ks_admin = signed in with an admin account · ks_staff = any other staff account
//   (two cookies so a groomer signing in on the same browser doesn't sign the admin out)

export const ADMIN_COOKIE = 'ks_admin'
export const STAFF_COOKIE = 'ks_staff'
export const MAX_AGE = 60 * 60 * 24 * 30        // signed out after 30 days without use
export const RECHECK_AFTER = 60 * 60            // every hour: is the account still active, same role and password?

export type StaffSession = { id: string; name: string; role: string; pw: string; iat: number }

const enc = new TextEncoder()
const b64 = (bytes: Uint8Array) => { let s = ''; bytes.forEach(b => { s += String.fromCharCode(b) }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

async function hmac(text: string): Promise<Uint8Array> {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) throw new Error('SUPABASE_SERVICE_ROLE_KEY missing')
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode('kokoni-staff-session:' + text)))
}

// Short fingerprint of the stored password, so changing a password signs out old sessions.
export const passwordMark = async (hash: string | null | undefined) => b64((await hmac('pw:' + (hash ?? ''))).slice(0, 9))

export async function sealSession(s: Omit<StaffSession, 'iat'>, now = Date.now()): Promise<string> {
  const body = b64(enc.encode(JSON.stringify({ ...s, iat: Math.floor(now / 1000) })))
  return `${body}.${b64(await hmac(body))}`
}

export async function openSession(token: string | undefined | null, now = Date.now()): Promise<StaffSession | null> {
  if (!token) return null
  try {
    const [body, sig, extra] = token.split('.')
    if (!body || !sig || extra !== undefined) return null
    const want = await hmac(body), got = unb64(sig)
    if (got.length !== want.length) return null
    let diff = 0
    for (let i = 0; i < want.length; i++) diff |= want[i] ^ got[i]
    if (diff !== 0) return null
    const s = JSON.parse(new TextDecoder().decode(unb64(body))) as StaffSession
    const age = now / 1000 - s.iat
    if (!s.id || !s.role || !(age > -60 && age < MAX_AGE)) return null
    return s
  } catch { return null }
}

export const cookieFor = (role: string) => role === 'admin' ? ADMIN_COOKIE : STAFF_COOKIE
export const cookieOptions = (maxAge = MAX_AGE) => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', maxAge })

// Who may call what. 'public' = customers' pages and the kiosk need it without a login.
export type Access = 'public' | 'staff' | 'admin'
const ADMIN_ONLY = /^\/api\/admin\/(payroll-statements|timesheet|broadcast|sms-log|deleted-clients|reviews)(\/|$)/
export function accessFor(path: string, method: string): Access {
  const p = path.replace(/\/+$/, '')
  if (p === '/api/admin/settings' && method === 'GET') return 'public'            // hours, services and prices (booking, kiosk, TV)
  if (p === '/api/admin/auth') return 'public'
  if (p === '/api/admin/reviews/webhook' && method === 'POST') return 'public'    // Twilio
  if (p === '/api/cashier/login') return method === 'POST' ? 'public' : 'admin'
  if (p === '/api/push/send') return 'admin'
  if (p === '/api/admin/staff' && method !== 'GET') return 'admin'
  if (/^\/api\/admin\/staff\/[^/]+$/.test(p) && method === 'DELETE') return 'admin'
  if (ADMIN_ONLY.test(p)) return 'admin'
  return 'staff'
}
