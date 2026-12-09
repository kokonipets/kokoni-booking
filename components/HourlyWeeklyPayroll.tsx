'use client'

import { useCallback, useEffect, useState } from 'react'

// Weekly payroll for HOURLY staff (pay type "hourly" with an hourly rate, e.g. Amber).
// Separate from the groomers' bi-weekly commission payroll below it.
//   Work week: Monday → Sunday.  Pay date: the Friday after (Thursday if that Friday is a holiday).
// Pay = hours clocked × hourly rate (no overtime math). Days over 8h are marked for reference.

const TZ = 'America/Los_Angeles'

type Day = { date: string; work_minutes: number; break_minutes: number; sessions: { start: string; end: string | null }[] }
type Row = { staff_id: string; name: string; role: string; hourly_rate: number | null; pay_type: string | null; days: Day[] }

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (s: string, n: number) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d) }
const todayLA = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const mondayOf = (s: string) => { const d = new Date(s + 'T12:00:00'); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return ymd(d) }

const HOLIDAYS_MMDD = ['01-01', '07-04', '11-11', '12-25']
function payDateFor(weekEnd: string) {
  let pay = addDays(weekEnd, 5) // Sunday + 5 = Friday
  while (HOLIDAYS_MMDD.includes(pay.slice(5))) pay = addDays(pay, -1)
  return pay
}

const fmt$ = (n: number) => `$${n.toFixed(2)}`
const fmtH = (min: number) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m`
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
const fmtDay = (s: string) => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' })

export default function HourlyWeeklyPayroll() {
  const lastWeekStart = addDays(mondayOf(todayLA()), -7)
  const [weekStart, setWeekStart] = useState(lastWeekStart)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const weekEnd = addDays(weekStart, 6)
  const inProgress = weekEnd >= todayLA()

  const load = useCallback(async () => {
    setRows(null); setError('')
    try {
      const r = await fetch(`/api/admin/timesheet?from=${weekStart}&to=${weekEnd}&_=${Date.now()}`, { cache: 'no-store' })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || `Error ${r.status}`)
      setRows((d.report || []).filter((x: Row) => x.pay_type === 'hourly' && Number(x.hourly_rate) > 0))
    } catch (e) { setError((e as Error).message) }
  }, [weekStart, weekEnd])
  useEffect(() => { load() }, [load])

  return (
    <div className="bg-white rounded-2xl border border-amber-200 p-6">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
        <h2 className="text-lg font-bold text-gray-800">⏱ Hourly Staff 時薪員工 <span className="text-sm font-semibold text-amber-600">Weekly 每週發薪</span></h2>
        <div className="flex items-center gap-2">
          <button onClick={() => setWeekStart(addDays(weekStart, -7))} className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-lg">‹ Prev 上週</button>
          <button onClick={() => setWeekStart(lastWeekStart)} className="px-3 py-1.5 bg-sky-100 hover:bg-sky-200 text-sky-700 text-xs font-semibold rounded-lg">This Pay 本次發薪</button>
          <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-lg">Next 下週 ›</button>
        </div>
      </div>
      <p className="text-sm text-gray-600">
        Work week 工作週: <b>{fmtDay(weekStart)} – {fmtDay(weekEnd)}</b> · Pay date 發薪日: <b>{fmtDay(payDateFor(weekEnd))}</b>
        {inProgress && <span className="ml-2 px-2 py-0.5 rounded bg-amber-100 text-amber-700 text-xs font-semibold">In progress 進行中</span>}
      </p>

      {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      {!rows && !error && <p className="mt-3 text-sm text-gray-400">Loading… 載入中…</p>}
      {rows && rows.length === 0 && <p className="mt-3 text-sm text-gray-400">No hourly staff. 沒有時薪員工。</p>}

      {rows?.map(r => {
        const rate = Number(r.hourly_rate)
        const days = r.days
        const totMin = days.reduce((a, d) => a + d.work_minutes, 0)
        const total = Math.round(totMin / 60 * rate * 100) / 100
        const stillIn = days.some(d => d.sessions.some(s => !s.end))
        return (
          <div key={r.staff_id} className="mt-4 border border-gray-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-amber-50">
              <div className="font-semibold text-gray-800">{r.name} <span className="text-xs text-gray-500">{fmt$(rate)}/hr</span></div>
              <div className="text-right">
                <div className="text-xs text-gray-500">Gross pay 稅前薪資</div>
                <div className="text-xl font-bold text-gray-900">{fmt$(total)}</div>
              </div>
            </div>
            <table className="w-full text-sm">
              <thead><tr className="text-gray-400 text-xs border-b">
                <th className="text-left px-4 py-2">Day 日期</th><th className="text-left px-2">In–Out 上下班</th>
                <th className="text-right px-2">Break 休息</th><th className="text-right px-4">Hours 時數</th>
              </tr></thead>
              <tbody>
                {days.filter(d => d.work_minutes > 0 || d.sessions.length).map(d => {
                  return (
                    <tr key={d.date} className="border-b border-gray-100 align-top">
                      <td className="px-4 py-2">{fmtDay(d.date)}</td>
                      <td className="px-2 py-2">
                        {d.sessions.map((s, i) => <div key={i}>{fmtTime(s.start)} – {s.end ? fmtTime(s.end) : <span className="text-rose-600 font-semibold">not clocked out 未打下班卡</span>}</div>)}
                      </td>
                      <td className="text-right px-2 py-2 tabular-nums">{d.break_minutes ? `${d.break_minutes}m` : '—'}</td>
                      <td className="text-right px-4 py-2 tabular-nums">{fmtH(d.work_minutes)}{d.work_minutes > 480 && <div className="text-xs text-gray-400">over 8h 超過8小時</div>}</td>
                    </tr>
                  )
                })}
                {totMin === 0 && <tr><td colSpan={4} className="px-4 py-3 text-gray-400">No hours this week. 這週沒有打卡紀錄。</td></tr>}
              </tbody>
            </table>
            <div className="px-4 py-3 bg-gray-50 text-sm">
              Total 合計: <b>{fmtH(totMin)}</b> ({(totMin / 60).toFixed(2)} h) × {fmt$(rate)} = <b>{fmt$(total)}</b>
            </div>
            {stillIn && <p className="px-4 pb-3 text-xs text-rose-600">⚠️ Still clocked in — total will change. 還沒打下班卡，總額會變動。</p>}
          </div>
        )
      })}
      <p className="mt-3 text-xs text-gray-400">Kokoni time clock only — hours worked at Unicorn are not included. 只包含 Kokoni 的打卡時數，不含 Unicorn。</p>
    </div>
  )
}
