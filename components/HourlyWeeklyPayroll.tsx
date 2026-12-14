'use client'

import { useCallback, useEffect, useState } from 'react'
import { hourlyDayPay, hourlyPeriodPay, hourlyRateOn, OT_MULTIPLIER, type HourlyRateRow } from '@/lib/hourlyPay'
import { downloadHourlyPayrollPdf, hourlyPayrollPdfBlob } from '@/lib/hourlyPayrollPdf'
import { workSegments } from '@/lib/punchSegments'

// What a saved ("paid") weekly statement looks like to this box
export type HourlySavedStatement = { total: number; sent_at?: string | null; sent_by?: string | null }
export type HourlySummary = { kind: 'hourly'; hours: number; regHours: number; otHours: number; hourlyRate: number; hourlyPay: number }
export type HourlyConfirmArgs = { name: string; staffId: string; weekStart: string; weekEnd: string; payDate: string; total: number; summary: HourlySummary; pdf: Blob }
type Props = {
  // Each store saves statements its own way; the admin page passes these in.
  findSaved?: (name: string, weekStart: string, weekEnd: string) => HourlySavedStatement | null
  onConfirmPay?: (args: HourlyConfirmArgs) => Promise<void>
}

// Weekly payroll for HOURLY staff (pay type "hourly" with an hourly rate, e.g. Amber).
// Separate from the groomers' bi-weekly commission payroll below it.
//   Work week: Sunday → Saturday (same as the groomers).
//   Pay date: the Friday after the week ends (Thursday if that Friday is a holiday).
// Pay = regular hours × rate + overtime (hours over 8 in a day) × rate × 1.5 — see lib/hourlyPay.ts.

const TZ = 'America/Los_Angeles'

type Day = { date: string; work_minutes: number; break_minutes: number; sessions: { start: string; end: string | null; breaks?: { start: string; end: string | null }[] }[] }
type Row = { staff_id: string; name: string; role: string; hourly_rate: number | null; hourly_rate_history?: HourlyRateRow[]; pay_type: string | null; days: Day[] }

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (s: string, n: number) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d) }
const todayLA = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const sundayOf = (s: string) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() - d.getDay()); return ymd(d) }

function periodFor(day: string): { start: string; end: string } {
  const sun = sundayOf(day)
  return { start: sun, end: addDays(sun, 6) }
}

const HOLIDAYS_MMDD = ['01-01', '07-04', '11-11', '12-25']
function payDateFor(weekEnd: string) {
  let pay = addDays(weekEnd, 1)
  while (new Date(pay + 'T12:00:00').getDay() !== 5) pay = addDays(pay, 1) // first Friday after the week ends
  while (HOLIDAYS_MMDD.includes(pay.slice(5))) pay = addDays(pay, -1)
  return pay
}

const fmt$ = (n: number) => `$${n.toFixed(2)}`
const fmtH = (min: number) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m`
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
const fmtDay = (s: string) => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' })

export default function HourlyWeeklyPayroll({ findSaved, onConfirmPay }: Props = {}) {
  const lastWeekStart = periodFor(addDays(periodFor(todayLA()).start, -1)).start // most recently finished week
  const [weekStart, setWeekStart] = useState(lastWeekStart)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null) // staff_id being confirmed
  const weekEnd = periodFor(weekStart).end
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
          <button onClick={() => setWeekStart(periodFor(addDays(weekStart, -1)).start)} className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-lg">‹ Prev 上週</button>
          <button onClick={() => setWeekStart(lastWeekStart)} className="px-3 py-1.5 bg-sky-100 hover:bg-sky-200 text-sky-700 text-xs font-semibold rounded-lg">This Pay 本次發薪</button>
          <button onClick={() => setWeekStart(periodFor(addDays(weekEnd, 1)).start)} className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-lg">Next 下週 ›</button>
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
        const days = r.days
        // Each day is paid at the rate in force that day (a raise mid-week only applies from its start date)
        const rateOf = (date: string) => hourlyRateOn(Number(r.hourly_rate) || 0, r.hourly_rate_history, date)
        const rate = rateOf(weekEnd)
        const weekRates = Array.from(new Set(days.filter(d => d.work_minutes > 0).map(d => rateOf(d.date))))
        const mixedRates = weekRates.length > 1
        const rateLabel = mixedRates ? weekRates.map(x => fmt$(x)).join(' → ') : fmt$(weekRates[0] ?? rate)
        const tot = hourlyPeriodPay(days, rateOf)
        const totMin = tot.totalMinutes
        const total = tot.pay
        const stillIn = days.some(d => d.sessions.some(s => !s.end))
        const payDate = payDateFor(weekEnd)
        const saved = findSaved?.(r.name, weekStart, weekEnd) ?? null
        const changed = !!saved && Math.abs(Number(saved.total) - total) > 0.005
        const canPay = !!onConfirmPay && !inProgress && !stillIn && totMin > 0
        const confirmPay = async () => {
          if (!onConfirmPay || busy) return
          if (saved && !confirm(`${r.name} was already paid for this week (${fmt$(Number(saved.total))}). Save again and replace the statement?`)) return
          setBusy(r.staff_id)
          try {
            const pdf = await hourlyPayrollPdfBlob({ name: r.name, rate, rateFor: rateOf, weekStart, weekEnd, payDate, days })
            await onConfirmPay({
              name: r.name, staffId: r.staff_id, weekStart, weekEnd, payDate, total, pdf,
              summary: { kind: 'hourly', hours: Math.round(totMin / 60 * 100) / 100, regHours: Math.round(tot.regMinutes / 60 * 100) / 100, otHours: Math.round(tot.otMinutes / 60 * 100) / 100, hourlyRate: rate, hourlyPay: total },
            })
          } catch (e) { alert(`Could not save: ${(e as Error).message}`) }
          finally { setBusy(null) }
        }
        return (
          <div key={r.staff_id} className="mt-4 border border-gray-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-amber-50">
              <div className="font-semibold text-gray-800">{r.name} <span className="text-xs text-gray-500">{rateLabel}/hr</span></div>
              <div className="flex items-center gap-3">
                <button onClick={() => downloadHourlyPayrollPdf({ name: r.name, rate, rateFor: rateOf, weekStart, weekEnd, payDate: payDateFor(weekEnd), days })}
                  className="px-3 py-1.5 bg-white border border-amber-300 hover:bg-amber-100 text-amber-800 text-xs font-semibold rounded-lg">📄 PDF</button>
                {onConfirmPay && (
                  <div className="text-right">
                    <button onClick={confirmPay} disabled={!canPay || busy === r.staff_id}
                      title={inProgress ? 'This week is not over yet 這週還沒結束' : stillIn ? 'Still clocked in 還沒打下班卡' : totMin === 0 ? 'No hours 沒有時數' : 'Save this statement as paid 存檔並標示已付'}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-40 ${saved ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-purple-600 text-white hover:bg-purple-700'}`}>
                      {busy === r.staff_id ? '⏳ Saving…' : saved ? '✓ Paid · Resend' : '✓ Confirm & Pay'}
                    </button>
                    {saved?.sent_at && <div className="text-[11px] text-gray-400 mt-0.5">Paid {new Date(saved.sent_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{saved.sent_by ? ` by ${saved.sent_by}` : ''}</div>}
                    {changed && <div className="text-[11px] font-semibold text-rose-600" title="Hours changed after this was saved. Resend to save the corrected statement.">⚠️ Changed since paid (saved {fmt$(Number(saved!.total))}) — Resend</div>}
                  </div>
                )}
                <div className="text-right">
                  <div className="text-xs text-gray-500">Gross pay 稅前薪資</div>
                  <div className="text-xl font-bold text-gray-900">{fmt$(total)}</div>
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-gray-400 text-xs border-b">
                <th className="text-left px-4 py-2">Day 日期</th><th className="text-left px-2">In–Out 上下班</th>
                <th className="text-right px-2">Hours 時數</th>
                <th className="text-right px-2">Regular 正常</th><th className="text-right px-2">OT 1.5× 加班</th><th className="text-right px-4">Pay 薪資</th>
              </tr></thead>
              <tbody>
                {days.filter(d => d.work_minutes > 0 || d.sessions.length).map(d => {
                  const p = hourlyDayPay(d.work_minutes, rateOf(d.date))
                  return (
                    <tr key={d.date} className="border-b border-gray-100 align-top">
                      <td className="px-4 py-2">{fmtDay(d.date)}</td>
                      <td className="px-2 py-2">
                        {d.sessions.flatMap(s => workSegments(s)).map((s, i) => <div key={i}>{fmtTime(s.start)} – {s.end ? fmtTime(s.end) : <span className="text-rose-600 font-semibold">not clocked out 未打下班卡</span>}</div>)}
                      </td>
                      <td className="text-right px-2 py-2 tabular-nums">{fmtH(d.work_minutes)}</td>
                      <td className="text-right px-2 py-2 tabular-nums">{fmtH(p.regMinutes)}</td>
                      <td className={`text-right px-2 py-2 tabular-nums ${p.otMinutes > 0 ? 'text-orange-600 font-semibold' : 'text-gray-300'}`}>{p.otMinutes > 0 ? fmtH(p.otMinutes) : '—'}</td>
                      <td className="text-right px-4 py-2 tabular-nums font-semibold">{fmt$(p.pay)}{mixedRates && <div className="text-[10px] font-normal text-gray-400">@ {fmt$(rateOf(d.date))}/hr</div>}</td>
                    </tr>
                  )
                })}
                {totMin === 0 && <tr><td colSpan={6} className="px-4 py-3 text-gray-400">No hours this week. 這週沒有打卡紀錄。</td></tr>}
              </tbody>
            </table>
            </div>
            <div className="px-4 py-3 bg-gray-50 text-sm space-y-0.5">
              <div>Regular 正常時數: <b>{(tot.regMinutes / 60).toFixed(2)} h</b>{mixedRates ? ` (rate changed this week 本週時薪有調整: ${rateLabel})` : ` × ${fmt$(rate)}`} = <b>{fmt$(tot.regPay)}</b></div>
              <div className={tot.otMinutes > 0 ? 'text-orange-700' : 'text-gray-400'}>Overtime 加班 (over 8h/day 每天超過8小時, {OT_MULTIPLIER}×): <b>{(tot.otMinutes / 60).toFixed(2)} h</b>{mixedRates ? '' : ` × ${fmt$(rate * OT_MULTIPLIER)}`} = <b>{fmt$(tot.otPay)}</b></div>
              <div className="pt-1 border-t border-gray-200 mt-1">Total 合計: <b>{fmtH(totMin)}</b> ({(totMin / 60).toFixed(2)} h) → Gross pay 稅前薪資 <b>{fmt$(total)}</b></div>
            </div>
            {stillIn && <p className="px-4 pb-3 text-xs text-rose-600">⚠️ Still clocked in — total will change. 還沒打下班卡，總額會變動。</p>}
          </div>
        )
      })}
      <p className="mt-3 text-xs text-gray-400">Kokoni time clock only — hours worked at Unicorn are not included. 只包含 Kokoni 的打卡時數，不含 Unicorn。</p>
    </div>
  )
}
