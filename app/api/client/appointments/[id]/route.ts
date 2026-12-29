import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase'
import { PATCH as staffPatch } from '@/app/api/admin/appointments/[id]/route'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const revalidate = 0

const digits = (p: unknown) => String(p ?? '').replace(/\D/g, '').slice(-10)

// PATCH /api/client/appointments/:id — customers (My Profile page) may only reschedule or cancel
// their OWN upcoming appointment. Everything else on an appointment is staff-only.
// body: { phone, action: 'reschedule' | 'cancel', appointment_date?, appointment_time? }
export async function PATCH(req: NextRequest, context: { params: { id: string } }) {
  const { phone, action, appointment_date, appointment_time } = await req.json()
  if (action !== 'reschedule' && action !== 'cancel') return NextResponse.json({ error: 'Not allowed' }, { status: 400 })

  const { data: appt } = await createSupabaseServer()
    .from('appointments').select('client_phone, status, appointment_date, checked_in_at').eq('id', context.params.id).maybeSingle()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const own = appt && digits(phone).length === 10 && digits(appt.client_phone) === digits(phone)
  if (!own) return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
  if (!['pending', 'confirmed'].includes(appt.status) || appt.appointment_date < today || appt.checked_in_at) {
    return NextResponse.json({ error: 'This appointment can no longer be changed online. Please text us at (626) 621-4646.' }, { status: 409 })
  }

  const body = action === 'cancel'
    ? { action: 'update-status', status: 'cancelled' }
    : { action: 'reschedule', appointment_date, appointment_time }
  return staffPatch(new NextRequest(req.url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), context)
}
