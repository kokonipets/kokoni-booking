import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase'
import { TEAM_SCHEDULE_KEY, parseSchedule, cleanDays, cleanPeople, isMonday, emptyWeek } from '@/lib/team-schedule'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const revalidate = 0

async function load() {
  const sb = createSupabaseServer()
  const { data, error } = await sb.from('salon_settings').select('value').eq('key', TEAM_SCHEDULE_KEY).maybeSingle()
  if (error) throw new Error(error.message)
  return { sb, sched: parseSchedule(data?.value) }
}

// GET /api/admin/team-schedule → whole schedule (drafts + published)
export async function GET() {
  try {
    const { sched } = await load()
    return NextResponse.json({ schedule: sched })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

// POST /api/admin/team-schedule
//   { action: 'save',      week_start, days }   save draft
//   { action: 'publish',   week_start, days }   save draft and publish it to the staff page
//   { action: 'unpublish', week_start }         take the week off the staff page
//   { action: 'people',    people }             edit the team list / colors
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { sb, sched } = await load()
    const now = new Date().toISOString()

    if (body.action === 'people') {
      const people = cleanPeople(body.people)
      if (!people.length) return NextResponse.json({ error: 'Add at least one person' }, { status: 400 })
      sched.people = people
    } else {
      const ws = String(body.week_start || '')
      if (!isMonday(ws)) return NextResponse.json({ error: 'week_start must be a Monday (YYYY-MM-DD)' }, { status: 400 })
      const wk = sched.weeks[ws] || { draft: emptyWeek(), published: null, published_at: null, updated_at: null }
      if (body.action === 'save' || body.action === 'publish') {
        wk.draft = cleanDays(body.days, sched.people.map(p => p.name))
        wk.updated_at = now
        if (body.action === 'publish') { wk.published = wk.draft; wk.published_at = now }
      } else if (body.action === 'unpublish') {
        wk.published = null; wk.published_at = null
      } else {
        return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
      }
      sched.weeks[ws] = wk
    }

    // Drop weeks older than ~6 months so the value stays small.
    const cutoff = new Date(Date.now() - 183 * 864e5).toISOString().slice(0, 10)
    for (const k of Object.keys(sched.weeks)) if (k < cutoff) delete sched.weeks[k]

    const { error } = await sb.from('salon_settings').upsert({ key: TEAM_SCHEDULE_KEY, value: JSON.stringify(sched) }, { onConflict: 'key' })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, schedule: sched })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 })
  }
}
