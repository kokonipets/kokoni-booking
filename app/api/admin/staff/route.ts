import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { loadRateHistory, ratesOn } from '@/lib/commission'
import { loadHourlyRateHistory } from '@/lib/hourlyRateHistory'
import { hourlyRateOn } from '@/lib/hourlyPay'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const revalidate = 0

function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

// Non-admin staff (front desk, groomers) need names, schedules and rates — never logins, PINs or contact details.
function withoutPrivate<T extends Record<string, unknown>>(row: T): T {
  const copy: Record<string, unknown> = { ...row }
  for (const k of ['password_hash', 'clock_pin', 'address', 'phone', 'email']) delete copy[k]
  return copy as T
}

export async function GET(req: NextRequest) {
  const isAdmin = req.headers.get('x-staff-role') === 'admin'
  const supabase = getAdminClient()
  const { data, error } = await supabase
    .from('staff')
    .select('*')
    .order('created_at', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  // Attach each person's effective-dated rate history (payroll uses the rate in force on each date)
  const hist = await loadRateHistory(supabase)
  const hourlyHist = await loadHourlyRateHistory(supabase) // dated hourly rates
  // staff.commission_percent / tip_percent only change when someone saves the staff form, so a raise scheduled for a future
  // date would keep showing the old rate after that date arrives. Report the rate actually in force today instead.
  const todayLA = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
  return NextResponse.json({
    staff: (data ?? []).map(row => isAdmin ? row : withoutPrivate(row)).map((m0: { id: string; commission_percent?: number | null; tip_percent?: number | null; hourly_rate?: number | null }) => {
      // Hourly rate actually in force today, plus its dated history (payroll pays each day at that day's rate)
      const hh = hourlyHist[m0.id] ?? []
      const m = hh.length ? { ...m0, hourly_rate: hourlyRateOn(Number(m0.hourly_rate) || 0, hh, todayLA), hourly_rate_history: hh } : { ...m0, hourly_rate_history: hh }
      const h = hist[m.id] ?? []
      if (!h.length) return { ...m, rate_history: h }
      const r = ratesOn({ commission_percent: m.commission_percent, tip_percent: m.tip_percent, rate_history: h }, todayLA)
      return { ...m, commission_percent: r.commission, tip_percent: r.tip, rate_history: h }
    }),
  })
}

export async function POST(req: NextRequest) {
  const supabase = getAdminClient()
  const { first_name, last_name, name, role, username, email, phone, address, password, pay_type, hourly_rate, commission_percent, tip_percent, work_hours, days_off, special_hours, permissions } = await req.json()

  if (!first_name?.trim()) return NextResponse.json({ error: 'First name is required' }, { status: 400 })
  if (!username?.trim()) return NextResponse.json({ error: 'Username is required' }, { status: 400 })
  if (!password?.trim()) return NextResponse.json({ error: 'Password is required' }, { status: 400 })

  const passwordHash = Buffer.from(password).toString('base64')

  const baseInsert = {
    first_name: first_name?.trim() || null,
    last_name: last_name?.trim() || null,
    name: name?.trim() || `${first_name || ''} ${last_name || ''}`.trim(),
    role: role || 'groomer',
    username: username.trim(),
    email: email?.trim() || null,
    password_hash: passwordHash,
    phone: phone || null,
    address: address || null,
    pay_type: pay_type || 'hourly',
    hourly_rate: hourly_rate ?? null,
    commission_percent: commission_percent || 0,
    tip_percent: tip_percent || 0,
    work_hours: work_hours || {},
    days_off: days_off || [],
    special_hours: special_hours || {},
    permissions: permissions || {}
  }

  let { data: staffData, error: staffError } = await supabase.from('staff').insert(baseInsert).select().single()

  // If DB is missing pay_type/hourly_rate columns, retry without them
  if (staffError?.message?.includes('hourly_rate') || staffError?.message?.includes('pay_type')) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { pay_type: _pt, hourly_rate: _hr, ...safeInsert } = baseInsert
    const retry = await supabase.from('staff').insert(safeInsert).select().single()
    if (retry.error) return NextResponse.json({ error: retry.error.message }, { status: 500 })
    staffData = retry.data
    staffError = null
  }

  if (staffError) return NextResponse.json({ error: staffError.message }, { status: 500 })
  return NextResponse.json({ staff: staffData })
}
