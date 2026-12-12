// Shared weekly team schedule for Kokoni + Unicorn (staff move between both stores).
// Stored as one JSON value in salon_settings (key TEAM_SCHEDULE_KEY), so no table/migration.
// Wylie edits it at /admin/team-schedule; staff read the published weeks at
// https://www.kokonipets.com/staff/schedule via GET /api/team-schedule.
// This is display only — it does NOT change staff work_hours/days_off or online booking.

export const TEAM_SCHEDULE_KEY = 'team_schedule'

export type Loc = 'kokoni' | 'unicorn' | 'closed' | ''
export type SchedDay = { loc: Loc; working: string[]; on_call: string[] }
export type SchedWeek = { draft: SchedDay[]; published: SchedDay[] | null; published_at: string | null; updated_at: string | null }
export type Person = { name: string; color: string }
export type TeamSchedule = { people: Person[]; weeks: Record<string, SchedWeek> }

// Macaron pastel palette (Semira's pick). Text on these uses PERSON_TEXT.
export const PALETTE = ['#AFEAE0', '#B9DDA8', '#FBC2A3', '#F8A4AF', '#FCEEBE', '#CFE2F8', '#E3D4F5']
export const PERSON_TEXT: Record<string, string> = {
  '#AFEAE0': '#1f6b66', '#B9DDA8': '#3d5f2c', '#FBC2A3': '#8a3a14', '#F8A4AF': '#8f2030',
  '#FCEEBE': '#6b520a', '#CFE2F8': '#1c4f95', '#E3D4F5': '#5a2e8a',
}

const d = (loc: Loc, working: string[], on_call: string[] = []): SchedDay => ({ loc, working, on_call })
const empty = (): SchedDay => d('', [])
export const emptyWeek = (): SchedDay[] => Array.from({ length: 7 }, empty)

// Starting data (used only until the first save) — the 12/14 and 12/21 weeks Semira sent.
export const DEFAULT_SCHEDULE: TeamSchedule = {
  people: [
    { name: 'Wylie', color: '#AFEAE0' },
    { name: 'Ivan', color: '#B9DDA8' },
    { name: 'Amber', color: '#FBC2A3' },
    { name: 'Alina', color: '#F8A4AF' },
  ],
  weeks: {
    '2026-12-14': (() => {
      const days = [
        d('kokoni', ['Wylie', 'Amber']),
        d('unicorn', ['Wylie', 'Alina', 'Ivan']),
        d('kokoni', ['Wylie', 'Amber'], ['Ivan']),
        d('unicorn', ['Wylie', 'Ivan', 'Amber']),
        d('unicorn', ['Wylie', 'Ivan', 'Amber']),
        d('unicorn', ['Wylie', 'Ivan', 'Amber']),
        d('kokoni', ['Wylie', 'Ivan', 'Amber']),
      ]
      return { draft: days, published: days, published_at: '2026-12-12T18:00:00Z', updated_at: '2026-12-12T18:00:00Z' }
    })(),
    '2026-12-21': {
      draft: [
        d('unicorn', ['Wylie', 'Ivan']),
        d('unicorn', ['Wylie', 'Amber', 'Alina'], ['Ivan']),
        d('kokoni', ['Wylie', 'Amber', 'Ivan']),
        d('kokoni', ['Wylie', 'Ivan']),
        d('closed', []),
        d('unicorn', ['Wylie', 'Amber'], ['Ivan']),
        empty(),
      ],
      published: null, published_at: null, updated_at: '2026-12-12T18:00:00Z',
    },
  },
}

export function parseSchedule(raw: unknown): TeamSchedule {
  let v: any = raw
  if (typeof v === 'string') { try { v = JSON.parse(v) } catch { v = null } }
  if (!v || typeof v !== 'object' || !Array.isArray(v.people) || typeof v.weeks !== 'object') return structuredClone(DEFAULT_SCHEDULE)
  return v as TeamSchedule
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
export function isMonday(s: string) { return ISO.test(s) && new Date(`${s}T00:00:00Z`).getUTCDay() === 1 }

// Keep only valid shapes and known names; trims anything odd a client sends.
export function cleanDays(days: unknown, names: string[]): SchedDay[] {
  const set = new Set(names)
  const arr = Array.isArray(days) ? days : []
  return Array.from({ length: 7 }, (_, i) => {
    const x: any = arr[i] || {}
    const loc: Loc = ['kokoni', 'unicorn', 'closed'].includes(x.loc) ? x.loc : ''
    const working = Array.isArray(x.working) ? Array.from(new Set(x.working.filter((n: any) => typeof n === 'string' && set.has(n)))) as string[] : []
    const on_call = Array.isArray(x.on_call) ? Array.from(new Set(x.on_call.filter((n: any) => typeof n === 'string' && set.has(n) && !working.includes(n)))) as string[] : []
    return loc === 'closed' ? { loc, working: [], on_call: [] } : { loc, working, on_call }
  })
}

export function cleanPeople(people: unknown): Person[] {
  const out: Person[] = []
  const seen = new Set<string>()
  for (const p of Array.isArray(people) ? people : []) {
    const name = typeof p?.name === 'string' ? p.name.trim().slice(0, 30) : ''
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    out.push({ name, color: PALETTE.includes(p?.color) ? p.color : PALETTE[out.length % PALETTE.length] })
  }
  return out.slice(0, 20)
}
