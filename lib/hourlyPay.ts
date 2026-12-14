// Hourly staff pay rule (e.g. Amber): hours over 8 in a single day are paid at 1.5× the hourly rate.
// Used by the weekly Hourly Staff box, its PDF, and the main payroll report so they always agree.

export const OT_AFTER_MINUTES = 8 * 60
export const OT_MULTIPLIER = 1.5

const cents = (n: number) => Math.round(n * 100) / 100

export type HourlyDayPay = { regMinutes: number; otMinutes: number; regPay: number; otPay: number; pay: number }

export function hourlyDayPay(workMinutes: number, rate: number): HourlyDayPay {
  const m = Math.max(0, workMinutes || 0)
  const regMinutes = Math.min(m, OT_AFTER_MINUTES)
  const otMinutes = Math.max(0, m - OT_AFTER_MINUTES)
  const regPay = cents(regMinutes / 60 * rate)
  const otPay = cents(otMinutes / 60 * rate * OT_MULTIPLIER)
  return { regMinutes, otMinutes, regPay, otPay, pay: cents(regPay + otPay) }
}

// Dated hourly rates: the rate with the latest effective_from on or before the date applies.
// Dates before the first entry use the first entry. No history → the staff member's current rate.
export type HourlyRateRow = { effective_from: string; rate: number }
export function hourlyRateOn(current: number, history: HourlyRateRow[] | null | undefined, date: string): number {
  const h = (history || []).slice().sort((a, b) => a.effective_from.localeCompare(b.effective_from))
  if (!h.length) return Number(current) || 0
  let pick = h[0]
  for (const r of h) if (r.effective_from <= date) pick = r
  return Number(pick.rate) || 0
}

// rate: one rate for every day, or a function giving the rate for each day's date
export function hourlyPeriodPay(days: { date?: string; work_minutes?: number; minutes?: number }[], rate: number | ((date: string) => number)) {
  let regMinutes = 0, otMinutes = 0, regPay = 0, otPay = 0
  for (const d of days) {
    const r = typeof rate === 'function' ? rate(d.date || '') : rate
    const p = hourlyDayPay(d.work_minutes ?? d.minutes ?? 0, r)
    regMinutes += p.regMinutes; otMinutes += p.otMinutes; regPay += p.regPay; otPay += p.otPay
  }
  regPay = cents(regPay); otPay = cents(otPay)
  return { regMinutes, otMinutes, totalMinutes: regMinutes + otMinutes, regPay, otPay, pay: cents(regPay + otPay) }
}
