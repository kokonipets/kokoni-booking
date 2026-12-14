// Dated hourly pay rates for hourly staff (e.g. Ivan $25 → new rate from a start date).
// Kept in salon_settings (key: hourly_rate_history) as { [staffId]: [{ effective_from, rate }] }, so
// no database change is needed. Payroll pays each day at the rate in force that day (see
// hourlyRateOn in lib/hourlyPay.ts), so changing a rate never changes pay for earlier days.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any
import { hourlyRateOn, type HourlyRateRow } from './hourlyPay'

const KEY = 'hourly_rate_history'

export async function loadHourlyRateHistory(sb: SB): Promise<Record<string, HourlyRateRow[]>> {
  try {
    const { data } = await sb.from('salon_settings').select('value').eq('key', KEY).maybeSingle()
    const v = data?.value ? JSON.parse(data.value) : {}
    return v && typeof v === 'object' ? v : {}
  } catch { return {} }
}

async function save(sb: SB, all: Record<string, HourlyRateRow[]>) {
  const { error } = await sb.from('salon_settings').upsert({ key: KEY, value: JSON.stringify(all) }, { onConflict: 'key' })
  if (error) throw new Error(error.message)
}

// Record a change from oldRate to newRate starting effectiveFrom (YYYY-MM-DD). The first change
// also stores the old rate as a baseline covering every earlier date. Returns the rate in force today.
export async function recordHourlyRateChange(sb: SB, staffId: string, oldRate: number | null, newRate: number, effectiveFrom: string, today: string): Promise<number> {
  const all = await loadHourlyRateHistory(sb)
  let rows = (all[staffId] || []).slice()
  if (rows.length === 0 && oldRate != null && oldRate > 0) rows.push({ effective_from: '2000-01-01', rate: oldRate })
  rows = rows.filter(r => r.effective_from !== effectiveFrom)
  rows.push({ effective_from: effectiveFrom, rate: newRate })
  rows.sort((a, b) => a.effective_from.localeCompare(b.effective_from))
  all[staffId] = rows
  await save(sb, all)
  return hourlyRateOn(newRate, rows, today)
}

// Remove one dated rate (not the baseline). Returns the rate in force today, or null if unchanged.
export async function deleteHourlyRate(sb: SB, staffId: string, effectiveFrom: string, today: string): Promise<number | null> {
  const all = await loadHourlyRateHistory(sb)
  const rows = (all[staffId] || []).filter(r => r.effective_from !== effectiveFrom)
  all[staffId] = rows
  await save(sb, all)
  return rows.length ? hourlyRateOn(rows[0].rate, rows, today) : null
}
