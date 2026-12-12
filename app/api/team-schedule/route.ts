import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase'
import { TEAM_SCHEDULE_KEY, parseSchedule, PERSON_TEXT } from '@/lib/team-schedule'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const revalidate = 0

// Public, read-only: the PUBLISHED team schedule for the staff page on kokonipets.com.
// Only published weeks from the current week on; drafts are never returned.
const ALLOWED = ['https://www.kokonipets.com', 'https://kokonipets.com']

function cors(req: NextRequest) {
  const o = req.headers.get('origin') || ''
  return {
    'Access-Control-Allow-Origin': ALLOWED.includes(o) ? o : ALLOWED[0],
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    Vary: 'Origin',
    'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
  }
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: cors(req) })
}

export async function GET(req: NextRequest) {
  const sb = createSupabaseServer()
  const { data, error } = await sb.from('salon_settings').select('value').eq('key', TEAM_SCHEDULE_KEY).maybeSingle()
  if (error) return NextResponse.json({ error: 'Unavailable' }, { status: 500, headers: cors(req) })
  const sched = parseSchedule(data?.value)

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
  const t = new Date(`${today}T00:00:00Z`)
  const dow = t.getUTCDay()
  t.setUTCDate(t.getUTCDate() + (dow === 0 ? -6 : 1 - dow))
  const thisMonday = t.toISOString().slice(0, 10)

  const weeks = Object.entries(sched.weeks)
    .filter(([ws, w]) => ws >= thisMonday && w.published)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([week_start, w]) => ({ week_start, days: w.published, published_at: w.published_at }))

  const people = sched.people.map(p => ({ name: p.name, color: p.color, text: PERSON_TEXT[p.color] || '#333' }))
  return NextResponse.json({ today, people, weeks }, { headers: cors(req) })
}
