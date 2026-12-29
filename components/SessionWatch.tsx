'use client'

import { clearAuth } from '@/lib/authStorage'

// When the server says the staff login is missing or expired, go to the right sign-in screen
// instead of showing an empty page. Runs once, before any page starts loading data.
function toSignIn() {
  const { pathname, search } = window.location
  if (pathname.startsWith('/cashier')) { localStorage.removeItem('auth_cashier'); window.location.reload(); return }
  if (pathname.startsWith('/front-desk') || (pathname === '/admin/desk' && new URLSearchParams(search).get('mode') === 'book')) {
    sessionStorage.removeItem('fd_authed_user')
    if (pathname === '/front-desk') window.location.reload()
    else window.location.href = '/front-desk'
    return
  }
  if (pathname.startsWith('/groomer')) clearAuth('groomer')
  else if (pathname.startsWith('/admin')) clearAuth('admin')
  else if (!pathname.startsWith('/status')) return // customer pages never get sent to the staff login
  window.location.href = '/login?again=1'
}

if (typeof window !== 'undefined') {
  const w = window as unknown as { __kokoniWatch?: boolean }
  if (!w.__kokoniWatch) {
    w.__kokoniWatch = true
    const original = window.fetch.bind(window)
    let leaving = false
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const res = await original(...args)
      if (res.status === 401 && res.headers.get('x-kokoni-login') === 'required' && !leaving) { leaving = true; toSignIn() }
      return res
    }
  }
}

export default function SessionWatch() { return null }
