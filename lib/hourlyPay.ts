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

export function hourlyPeriodPay(days: { work_minutes?: number; minutes?: number }[], rate: number) {
  let regMinutes = 0, otMinutes = 0, regPay = 0, otPay = 0
  for (const d of days) {
    const p = hourlyDayPay(d.work_minutes ?? d.minutes ?? 0, rate)
    regMinutes += p.regMinutes; otMinutes += p.otMinutes; regPay += p.regPay; otPay += p.otPay
  }
  regPay = cents(regPay); otPay = cents(otPay)
  return { regMinutes, otMinutes, totalMinutes: regMinutes + otMinutes, regPay, otPay, pay: cents(regPay + otPay) }
}
