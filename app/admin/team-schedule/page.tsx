'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAdminGuard } from '@/lib/useAdminGuard'
import { PALETTE, PERSON_TEXT, emptyWeek, type Loc, type Person, type SchedDay, type TeamSchedule } from '@/lib/team-schedule'

// Weekly team schedule for both stores (Kokoni + Unicorn). Wylie edits a week,
// then Publish puts it on https://www.kokonipets.com/staff/schedule.
// Display only: doesn't change anyone's work hours or online booking.

const STAFF_PAGE = 'https://www.kokonipets.com/staff/schedule'
const DAY_NAMES = ['Mon 一', 'Tue 二', 'Wed 三', 'Thu 四', 'Fri 五', 'Sat 六', 'Sun 日']
const LOCS: { key: Loc; label: string; on: string }[] = [
  { key: 'kokoni', label: 'Kokoni', on: 'bg-red-600 text-white border-red-600' },
  { key: 'unicorn', label: 'Unicorn', on: 'bg-purple-600 text-white border-purple-600' },
  { key: 'closed', label: 'Closed 休', on: 'bg-gray-600 text-white border-gray-600' },
]

function todayISO() { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }) }
function addDays(s: string, n: number) { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
function mondayOf(s: string) { const d = new Date(`${s}T00:00:00Z`); const w = d.getUTCDay(); return addDays(s, w === 0 ? -6 : 1 - w) }
function md(s: string) { const [, m, d] = s.split('-'); return `${+m}/${+d}` }
function when(iso: string | null) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('en-US', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export default function TeamSchedulePage() {
  const ready = useAdminGuard('team_schedule')
  const [sched, setSched] = useState<TeamSchedule | null>(null)
  const [week, setWeek] = useState(() => addDays(mondayOf(todayISO()), todayISO() >= addDays(mondayOf(todayISO()), 5) ? 7 : 0))
  const [days, setDays] = useState<SchedDay[]>(emptyWeek())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [newName, setNewName] = useState('')

  useEffect(() => {
    if (!ready) return
    fetch('/api/admin/team-schedule', { cache: 'no-store' }).then(r => r.json()).then(j => {
      if (j.error) setMsg({ ok: false, text: j.error }); else setSched(j.schedule)
    }).catch(() => setMsg({ ok: false, text: 'Could not load the schedule' }))
  }, [ready])

  const wk = sched?.weeks[week]
  useEffect(() => { setDays(structuredClone(wk?.draft || emptyWeek())) }, [week, sched]) // eslint-disable-line react-hooks/exhaustive-deps

  const people: Person[] = sched?.people || []
  const dirty = !same(days, wk?.draft || emptyWeek())
  const live = !!wk?.published
  const liveDiffers = live && !same(days, wk!.published)

  function flash(ok: boolean, text: string) { setMsg({ ok, text }); setTimeout(() => setMsg(null), 3500) }

  async function post(body: object, okText: string) {
    setBusy(true)
    try {
      const r = await fetch('/api/admin/team-schedule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json()
      if (!r.ok || j.error) throw new Error(j.error || 'Save failed')
      setSched(j.schedule); flash(true, okText)
    } catch (e: any) { flash(false, e.message) } finally { setBusy(false) }
  }

  function setLoc(i: number, loc: Loc) {
    setDays(ds => ds.map((d, j) => j !== i ? d : loc === 'closed' ? { loc, working: [], on_call: [] } : { ...d, loc: d.loc === loc ? '' : loc }))
  }
  // Tap cycles: off → working → on call → off
  function cycle(i: number, name: string) {
    setDays(ds => ds.map((d, j) => {
      if (j !== i) return d
      const w = d.working.filter(n => n !== name), c = d.on_call.filter(n => n !== name)
      if (d.working.includes(name)) return { ...d, working: w, on_call: [...c, name] }
      if (d.on_call.includes(name)) return { ...d, working: w, on_call: c }
      return { ...d, loc: d.loc === 'closed' ? '' : d.loc, working: [...w, name], on_call: c }
    }))
  }
  function copyLast() {
    const prev = sched?.weeks[addDays(week, -7)]
    const src = prev?.published || prev?.draft
    if (!src) return flash(false, 'Last week has no schedule to copy')
    setDays(structuredClone(src)); flash(true, 'Copied last week — check it, then Publish')
  }

  function savePeople(next: Person[]) { post({ action: 'people', people: next }, 'Team updated') }

  const status = useMemo(() => {
    if (!wk) return { cls: 'bg-gray-100 text-gray-600', text: 'Not started' }
    if (live && !liveDiffers) return { cls: 'bg-emerald-50 text-emerald-700', text: `Published ${when(wk.published_at)} · staff can see it` }
    if (live) return { cls: 'bg-amber-50 text-amber-700', text: 'Changes not published yet — staff still see the old version' }
    return { cls: 'bg-sky-50 text-sky-700', text: 'Draft · staff can’t see this week yet' }
  }, [wk, live, liveDiffers])

  if (!ready) return null

  return (
    <div className="min-h-screen bg-sky-50/40 pb-28">
      <div className="max-w-6xl mx-auto px-4 py-5">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <a href="/admin/desk" className="text-sm text-sky-700 hover:underline">← Admin</a>
          <h1 className="text-2xl font-bold text-gray-900 flex-1">Team Schedule 員工班表</h1>
          <a href={STAFF_PAGE} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-sky-700 border border-sky-200 bg-white rounded-lg px-3 py-2 hover:bg-sky-50">View staff page ↗</a>
        </div>
        <p className="text-sm text-gray-500 mb-4">One schedule for both stores. Tap a name to switch it: <b>off → working → on call</b>. Publish puts the week on the staff page. This doesn’t change online booking.</p>

        <div className="flex flex-wrap items-center gap-2 mb-3">
          <button onClick={() => setWeek(addDays(week, -7))} className="h-11 w-11 rounded-lg border bg-white text-lg" aria-label="Previous week">‹</button>
          <div className="text-lg font-bold text-gray-900 min-w-[150px] text-center">{md(week)} – {md(addDays(week, 6))}</div>
          <button onClick={() => setWeek(addDays(week, 7))} className="h-11 w-11 rounded-lg border bg-white text-lg" aria-label="Next week">›</button>
          <button onClick={() => setWeek(mondayOf(todayISO()))} className="h-11 px-3 rounded-lg border bg-white text-sm">This week</button>
          <span className={`text-xs font-semibold rounded-full px-3 py-1.5 ${status.cls}`}>{status.text}</span>
        </div>

        {!sched ? <p className="text-gray-500">Loading…</p> : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {days.map((d, i) => {
              const date = addDays(week, i)
              return (
                <div key={date} className={`rounded-xl border bg-white p-3 ${d.loc === 'closed' ? 'bg-gray-50' : ''}`}>
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="font-bold text-gray-900">{DAY_NAMES[i]}</span>
                    <span className="text-sm text-gray-500">{md(date)}</span>
                  </div>
                  <div className="flex flex-wrap gap-1 mb-3">
                    {LOCS.map(l => (
                      <button key={l.key} onClick={() => setLoc(i, l.key)}
                        className={`text-xs font-semibold rounded-md border px-2 py-1.5 ${d.loc === l.key ? l.on : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>{l.label}</button>
                    ))}
                  </div>
                  {d.loc === 'closed' ? <p className="text-sm text-gray-400">Closed</p> : (
                    <div className="flex flex-wrap gap-1.5">
                      {people.map(p => {
                        const isW = d.working.includes(p.name), isC = d.on_call.includes(p.name)
                        const txt = PERSON_TEXT[p.color] || '#333'
                        return (
                          <button key={p.name} onClick={() => cycle(i, p.name)}
                            style={isW ? { background: p.color, color: txt, borderColor: p.color } : isC ? { borderColor: txt, color: txt } : undefined}
                            className={`text-sm font-semibold rounded-full border-2 px-3 py-1.5 ${isW ? '' : isC ? 'border-dashed bg-white' : 'border-gray-200 text-gray-400 bg-white line-through decoration-gray-300'}`}>
                            {p.name}{isC && <span className="ml-1 text-[11px] font-medium">on call</span>}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {sched && (
          <div className="mt-8 rounded-xl border bg-white p-4">
            <h2 className="font-bold text-gray-900 mb-1">Team 員工</h2>
            <p className="text-sm text-gray-500 mb-3">Who can be scheduled, and their color on the staff page.</p>
            <div className="space-y-2">
              {people.map((p, idx) => (
                <div key={p.name} className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold rounded-full px-3 py-1 min-w-[80px] text-center" style={{ background: p.color, color: PERSON_TEXT[p.color] }}>{p.name}</span>
                  <div className="flex gap-1">
                    {PALETTE.map(c => (
                      <button key={c} onClick={() => savePeople(people.map((x, j) => j === idx ? { ...x, color: c } : x))} disabled={busy}
                        aria-label={`Color ${c}`} className={`w-7 h-7 rounded-full border-2 ${p.color === c ? 'border-gray-800' : 'border-white'}`} style={{ background: c }} />
                    ))}
                  </div>
                  <button onClick={() => { if (window.confirm(`Remove ${p.name} from the team list? Past weeks keep their names.`)) savePeople(people.filter((_, j) => j !== idx)) }}
                    disabled={busy || people.length <= 1} className="text-xs text-gray-400 hover:text-red-600 ml-1">Remove</button>
                </div>
              ))}
            </div>
            <form className="flex gap-2 mt-3" onSubmit={e => { e.preventDefault(); const n = newName.trim(); if (!n) return; if (people.some(p => p.name.toLowerCase() === n.toLowerCase())) return flash(false, `${n} is already on the team`); savePeople([...people, { name: n, color: PALETTE[people.length % PALETTE.length] }]); setNewName('') }}>
              <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="New name" className="border rounded-lg px-3 h-11 text-base w-48" />
              <button disabled={busy} className="h-11 px-4 rounded-lg border bg-white text-sm font-semibold">Add</button>
            </form>
          </div>
        )}
      </div>

      {sched && (
        <div className="fixed bottom-0 inset-x-0 bg-white border-t shadow-[0_-2px_8px_rgba(0,0,0,0.05)]">
          <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center gap-2">
            <button onClick={copyLast} disabled={busy} className="h-11 px-3 rounded-lg border text-sm">Copy last week</button>
            <button onClick={() => setDays(emptyWeek())} disabled={busy} className="h-11 px-3 rounded-lg border text-sm">Clear</button>
            {live && <button onClick={() => { if (window.confirm('Take this week off the staff page?')) post({ action: 'unpublish', week_start: week }, 'Week taken off the staff page') }} disabled={busy} className="h-11 px-3 rounded-lg text-sm text-gray-500 hover:text-red-600">Unpublish</button>}
            {msg && <span className={`text-sm font-medium ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</span>}
            <div className="flex-1" />
            <button onClick={() => post({ action: 'save', week_start: week, days }, 'Draft saved')} disabled={busy || !dirty} className="h-11 px-4 rounded-lg border text-sm font-semibold disabled:opacity-40">Save draft</button>
            <button onClick={() => post({ action: 'publish', week_start: week, days }, 'Published — staff can see it now')} disabled={busy || (live && !liveDiffers && !dirty)}
              className="h-11 px-5 rounded-lg bg-sky-600 text-white text-sm font-bold hover:bg-sky-700 disabled:opacity-40">{busy ? 'Saving…' : 'Publish 發布'}</button>
          </div>
        </div>
      )}
    </div>
  )
}
