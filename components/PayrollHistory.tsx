'use client'

import { useMemo, useState } from 'react'

// 📅 Pay Dates — every payroll statement that was confirmed & paid (groomers' commission
// statements and hourly staff's weekly statements), with search, filters, per-person yearly
// totals and Excel export. Shared by Kokoni and Unicorn; each admin page maps its own saved
// records into PayrollHistoryRow and passes the View / Un-send actions in.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Summary = Record<string, any> | null | undefined

export type PayrollHistoryRow = {
  key: string
  name: string
  period_start: string
  period_end: string
  pay_date: string | null
  total: number
  summary?: Summary
  sent_by?: string | null
  sent_at?: string | null
}

type Props = {
  rows: PayrollHistoryRow[]
  onView: (row: PayrollHistoryRow) => void
  onUnsend: (row: PayrollHistoryRow) => void
  fmtPayDate: (iso: string) => string
  storeName: string // used in the Excel file name
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const money = (n: number) => `$${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fd = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
// The date a payment counts toward (pay date; else the period end for old records without one)
const payDay = (r: PayrollHistoryRow) => r.pay_date || r.period_end
const isHourly = (s: Summary) => !!s && (s.kind === 'hourly' || (Number(s.hourlyPay || 0) > 0 && !Number(s.appts || 0)))

function detailLine(s: Summary) {
  if (!s) return null
  if (isHourly(s)) {
    const ot = Number(s.otHours || 0)
    return `Hourly ${Number(s.hours || 0).toFixed(2)} h${ot > 0 ? ` (OT ${ot.toFixed(2)} h)` : ''} × ${money(Number(s.hourlyRate || 0))}/hr`
  }
  let t = `${s.appts ?? 0} appts · Commission ${money(Number(s.commission || 0))} · Tip share ${money(Number(s.tipShare || 0))}`
  if (Number(s.hourlyPay || 0) > 0) t += ` · Hourly ${money(Number(s.hourlyPay))}`
  if (Number(s.assistOut || 0) > 0) t += ` · Assist −${money(Number(s.assistOut))}`
  if (Number(s.assistIn || 0) > 0) t += ` · Assist +${money(Number(s.assistIn))}`
  return t
}

export default function PayrollHistory({ rows, onView, onUnsend, fmtPayDate, storeName }: Props) {
  const [person, setPerson] = useState('')
  const [year, setYear] = useState('')
  const [month, setMonth] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})

  const people = useMemo(() => Array.from(new Set(rows.map(r => r.name))).sort((a, b) => a.localeCompare(b)), [rows])
  const years = useMemo(() => Array.from(new Set(rows.map(r => payDay(r).slice(0, 4)))).sort().reverse(), [rows])
  const filtering = !!(person || year || month || from || to)

  const filtered = useMemo(() => rows.filter(r => {
    const d = payDay(r)
    if (person && r.name !== person) return false
    if (year && d.slice(0, 4) !== year) return false
    if (month && d.slice(5, 7) !== month) return false
    if (from && d < from) return false
    if (to && d > to) return false
    return true
  }).sort((a, b) => payDay(b).localeCompare(payDay(a)) || (b.sent_at || '').localeCompare(a.sent_at || '')), [rows, person, year, month, from, to])

  // Grouped by pay date (newest first), like before
  const groups = useMemo(() => {
    const out: { key: string; payDate: string | null; rows: PayrollHistoryRow[] }[] = []
    for (const r of filtered) {
      const key = r.pay_date || `period-${r.period_end}`
      let g = out.find(x => x.key === key)
      if (!g) { g = { key, payDate: r.pay_date, rows: [] }; out.push(g) }
      g.rows.push(r)
    }
    return out
  }, [filtered])

  // Per-person totals by year (of what's currently filtered)
  const totals = useMemo(() => {
    const ys = Array.from(new Set(filtered.map(r => payDay(r).slice(0, 4)))).sort().reverse()
    const byPerson = new Map<string, { count: number; total: number; byYear: Record<string, number> }>()
    for (const r of filtered) {
      const y = payDay(r).slice(0, 4)
      const p = byPerson.get(r.name) || { count: 0, total: 0, byYear: {} }
      p.count++; p.total += Number(r.total) || 0; p.byYear[y] = (p.byYear[y] || 0) + (Number(r.total) || 0)
      byPerson.set(r.name, p)
    }
    const list = Array.from(byPerson.entries()).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.total - a.total)
    return { years: ys, list, grand: list.reduce((t, p) => t + p.total, 0) }
  }, [filtered])

  const clear = () => { setPerson(''); setYear(''); setMonth(''); setFrom(''); setTo('') }

  const exportExcel = async () => {
    const XLSX = await import('xlsx')
    const r2 = (n: unknown) => Math.round((Number(n) || 0) * 100) / 100
    const detail = filtered.map(r => {
      const s = r.summary || {}
      return {
        'Pay date': payDay(r), 'Name': r.name, 'Type': isHourly(s) ? 'Hourly' : 'Commission',
        'Period start': r.period_start, 'Period end': r.period_end, 'Total pay ($)': r2(r.total),
        'Appointments': isHourly(s) ? '' : (s.appts ?? ''), 'Commission ($)': isHourly(s) ? '' : r2(s.commission), 'Tip share ($)': isHourly(s) ? '' : r2(s.tipShare),
        'Hours': s.hours != null ? r2(s.hours) : '', 'Overtime hours': s.otHours != null ? r2(s.otHours) : '', 'Hourly rate ($)': s.hourlyRate != null ? r2(s.hourlyRate) : '',
        'Paid by': r.sent_by || '', 'Paid at': r.sent_at ? new Date(r.sent_at).toLocaleString('en-US') : '',
      }
    })
    const sum = totals.list.map(p => {
      const row: Record<string, string | number> = { 'Name': p.name, 'Payments': p.count }
      for (const y of totals.years) row[`${y} ($)`] = r2(p.byYear[y] || 0)
      row['Total ($)'] = r2(p.total)
      return row
    })
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail.length ? detail : [{ 'Pay date': 'No records' }]), 'Payments')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sum.length ? sum : [{ 'Name': 'No records' }]), 'Totals by person')
    const tag = [person, year, month && MONTHS[Number(month) - 1], from && `from-${from}`, to && `to-${to}`].filter(Boolean).join('_') || 'all'
    XLSX.writeFile(wb, `${storeName}_payroll_history_${tag.replace(/[^\w-]+/g, '-')}.xlsx`)
  }

  const sel = 'border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm bg-white'
  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-6">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
        <h2 className="text-lg font-bold text-gray-800">📅 Pay Dates 發薪紀錄</h2>
        <button onClick={exportExcel} disabled={filtered.length === 0}
          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg">⬇️ Excel{filtering ? ' (filtered 篩選結果)' : ''}</button>
      </div>
      <p className="text-xs text-gray-400 mb-4">Every statement you've confirmed &amp; paid — groomers and hourly staff. Groomers see theirs in their dashboard. 所有已確認並付款的薪資單。</p>

      {rows.length === 0 ? (
        <p className="text-sm text-gray-400">Nothing confirmed yet. Generate a report above, then press “Confirm &amp; Pay”.</p>
      ) : (<>
        {/* Filters */}
        <div className="flex flex-wrap items-end gap-2 mb-4">
          <label className="text-xs text-gray-500">Person 人員<br />
            <select value={person} onChange={e => setPerson(e.target.value)} className={sel}>
              <option value="">All 全部</option>{people.map(p => <option key={p} value={p}>{p}</option>)}
            </select></label>
          <label className="text-xs text-gray-500">Year 年<br />
            <select value={year} onChange={e => setYear(e.target.value)} className={sel}>
              <option value="">All 全部</option>{years.map(y => <option key={y} value={y}>{y}</option>)}
            </select></label>
          <label className="text-xs text-gray-500">Month 月<br />
            <select value={month} onChange={e => setMonth(e.target.value)} className={sel}>
              <option value="">All 全部</option>{MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
            </select></label>
          <label className="text-xs text-gray-500">Pay date from 發薪日從<br /><input type="date" value={from} onChange={e => setFrom(e.target.value)} className={sel} /></label>
          <label className="text-xs text-gray-500">to 到<br /><input type="date" value={to} onChange={e => setTo(e.target.value)} className={sel} /></label>
          {filtering && <button onClick={clear} className="px-3 py-1.5 text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg">✕ Clear 清除</button>}
        </div>

        {/* Totals by person */}
        <div className="mb-5 border border-purple-100 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="bg-purple-50 text-purple-800 text-xs">
              <th className="text-left px-4 py-2">Totals by person 每人合計{filtering ? ' (filtered 篩選結果)' : ''}</th>
              <th className="text-right px-2 py-2">Payments 次數</th>
              {totals.years.map(y => <th key={y} className="text-right px-2 py-2">{y}</th>)}
              <th className="text-right px-4 py-2">Total 總計</th>
            </tr></thead>
            <tbody className="divide-y divide-gray-100">
              {totals.list.map(p => (
                <tr key={p.name}>
                  <td className="px-4 py-1.5 font-semibold text-gray-800">{p.name}</td>
                  <td className="text-right px-2 py-1.5 text-gray-500">{p.count}</td>
                  {totals.years.map(y => <td key={y} className="text-right px-2 py-1.5 tabular-nums">{p.byYear[y] ? money(p.byYear[y]) : '—'}</td>)}
                  <td className="text-right px-4 py-1.5 font-bold text-purple-700 tabular-nums">{money(p.total)}</td>
                </tr>
              ))}
              {totals.list.length === 0 && <tr><td colSpan={3 + totals.years.length} className="px-4 py-3 text-gray-400">No matching records. 沒有符合的紀錄。</td></tr>}
              {totals.list.length > 1 && (
                <tr className="bg-gray-50 font-bold"><td className="px-4 py-1.5">All 全部</td><td className="text-right px-2 py-1.5">{filtered.length}</td>
                  {totals.years.map(y => <td key={y} className="text-right px-2 py-1.5 tabular-nums">{money(totals.list.reduce((t, p) => t + (p.byYear[y] || 0), 0))}</td>)}
                  <td className="text-right px-4 py-1.5 text-purple-700 tabular-nums">{money(totals.grand)}</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Statements, grouped by pay date */}
        <div className="space-y-3">
          {groups.map(grp => {
            const isOpen = open[grp.key] ?? filtering
            return (
              <div key={grp.key} className="border border-gray-200 rounded-xl overflow-hidden">
                <button onClick={() => setOpen(o => ({ ...o, [grp.key]: !isOpen }))} className="w-full bg-gray-50 px-4 py-3 flex items-center justify-between text-left gap-3">
                  <div>
                    <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide">Pay date</p>
                    <p className="font-bold text-gray-800 text-base">{grp.payDate ? fmtPayDate(grp.payDate) : `Period ending ${fd(grp.rows[0].period_end)}`}</p>
                    <p className="text-xs text-gray-400">{Array.from(new Set(grp.rows.map(r => `${fd(r.period_start)} – ${fd(r.period_end)}`))).join(' · ')}</p>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <span className="text-xs text-gray-500">{grp.rows.length} paid</span>
                    <span className="font-bold text-purple-700">{money(grp.rows.reduce((t, r) => t + (Number(r.total) || 0), 0))}</span>
                    <span className="text-gray-400 text-sm">{isOpen ? '▲' : '▼'}</span>
                  </div>
                </button>
                {isOpen && <div className="divide-y divide-gray-100">
                  {grp.rows.map(r => (
                    <div key={r.key} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800">{r.name}{isHourly(r.summary) && <span className="ml-2 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">Hourly 時薪</span>}</p>
                        <p className="text-xs text-gray-400">
                          {fd(r.period_start)} – {fd(r.period_end)}{r.sent_at ? ` · Paid ${new Date(r.sent_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}{r.sent_by ? ` by ${r.sent_by}` : ''}
                        </p>
                        {detailLine(r.summary) && <p className="text-xs text-gray-500 mt-0.5">{detailLine(r.summary)}</p>}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-base font-bold text-purple-700">{money(r.total)}</span>
                        <button onClick={() => onView(r)} className="text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-lg">📄 View PDF</button>
                        <button onClick={() => onUnsend(r)} className="text-xs font-semibold text-red-500 border border-red-200 px-2.5 py-1 rounded-lg">Un-send</button>
                      </div>
                    </div>
                  ))}
                </div>}
              </div>
            )
          })}
        </div>
      </>)}
    </div>
  )
}
