// Weekly payroll statement PDF for hourly staff (e.g. Amber), in the same Kokoni style as the
// groomer payroll PDF. Shows regular hours, overtime (over 8h/day at 1.5×) and pay per day.
import { hourlyDayPay, hourlyPeriodPay, OT_MULTIPLIER } from './hourlyPay'
import { workSegments } from './punchSegments'

type Day = { date: string; work_minutes: number; break_minutes: number; sessions: { start: string; end: string | null; breaks?: { start: string; end: string | null }[] }[] }

const TZ = 'America/Los_Angeles'
const BLUE: [number, number, number] = [28, 79, 149]
const SKY: [number, number, number] = [70, 191, 191]
const LIGHT: [number, number, number] = [216, 235, 253]
const ORANGE: [number, number, number] = [242, 166, 90]
const INK: [number, number, number] = [44, 44, 44]
const GREY: [number, number, number] = [120, 120, 120]
const LINE: [number, number, number] = [223, 232, 242]

const money = (n: number) => '$' + (n || 0).toFixed(2)
const hrs = (min: number) => (min / 60).toFixed(2)
const fmtDate = (iso: string) => { const [y, m, d] = iso.split('-'); return `${m}/${d}/${y.slice(2)}` }
const fmtDay = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' })
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })

// rateFor: the rate in force on each date (when the rate changed); rate = the rate shown when it didn't
export type HourlyPdfOpts = { name: string; rate: number; rateFor?: (date: string) => number; weekStart: string; weekEnd: string; payDate: string; days: Day[] }

export const hourlyPdfFileName = (o: { name: string; weekStart: string; weekEnd: string }) =>
  `Payroll_${o.name.replace(/[^\w]+/g, '_')}_${o.weekStart}_to_${o.weekEnd}.pdf`

// Download the statement to this computer
export async function downloadHourlyPayrollPdf(opts: HourlyPdfOpts) {
  const doc = await buildHourlyPayrollPdf(opts)
  doc.save(hourlyPdfFileName(opts))
}

// The statement as a PDF file (for saving it with Confirm & Pay)
export async function hourlyPayrollPdfBlob(opts: HourlyPdfOpts): Promise<Blob> {
  const doc = await buildHourlyPayrollPdf(opts)
  return doc.output('blob') as Blob
}

async function buildHourlyPayrollPdf(opts: HourlyPdfOpts) {
  const { jsPDF } = await import('jspdf')
  const { patchCjkText } = await import('./pdfCjk')
  const { name, rate, weekStart, weekEnd, payDate } = opts
  const days = opts.days.filter(d => d.work_minutes > 0 || d.sessions.length)
  const rateOf = opts.rateFor ?? (() => rate)
  const tot = hourlyPeriodPay(days, rateOf)
  // Rate changed during this week → show each rate and the day it started
  const dayRates = days.filter(d => d.work_minutes > 0).map(d => ({ date: d.date, r: rateOf(d.date) }))
  const distinct = Array.from(new Set(dayRates.map(x => x.r)))
  const mixed = distinct.length > 1
  const rateText = mixed
    ? dayRates.filter((x, i) => i === 0 || x.r !== dayRates[i - 1].r).map((x, i) => i === 0 ? `${money(x.r)}/hr` : `${money(x.r)}/hr from ${fmtDay(x.date)}`).join(' → ')
    : `${money(distinct[0] ?? rate)}/hr`

  const doc = patchCjkText(new jsPDF({ unit: 'pt', format: 'letter' }))
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const M = 48
  const tableW = W - M * 2

  // Header band
  doc.setFillColor(...BLUE); doc.rect(0, 0, W, 96, 'F')
  doc.setFillColor(...SKY); doc.rect(0, 96, W, 6, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold'); doc.setFontSize(24); doc.text('KOKONI', M, 50)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text('Pet Grooming Salon', M, 68)
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('Weekly Payroll Statement', W - M, 50, { align: 'right' })
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...LIGHT)
  doc.text(`${fmtDate(weekStart)} – ${fmtDate(weekEnd)}`, W - M, 64, { align: 'right' })
  doc.setFontSize(9); doc.text(`Pay date: ${fmtDate(payDate)}`, W - M, 80, { align: 'right' })

  // Name + total chip
  let y = 132
  doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.text(name, M, y)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...GREY)
  doc.text(`Work week (Sun–Sat): ${weekStart} to ${weekEnd}   ·   Pay date: ${payDate}`, M, y + 16)
  doc.text(mixed ? `Hourly rate: ${rateText}   ·   Overtime: hours over 8 in a day × ${OT_MULTIPLIER}` : `Hourly rate: ${rateText}   ·   Overtime: hours over 8 in a day × ${OT_MULTIPLIER} (${money((distinct[0] ?? rate) * OT_MULTIPLIER)}/hr)`, M, y + 30)
  const chipW = 170, chipH = 56, chipX = W - M - chipW, chipY = y - 18
  doc.setFillColor(...LIGHT); doc.roundedRect(chipX, chipY, chipW, chipH, 8, 8, 'F')
  doc.setTextColor(...BLUE); doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
  doc.text('GROSS PAY THIS WEEK', chipX + chipW / 2, chipY + 20, { align: 'center' })
  doc.setFont('helvetica', 'bold'); doc.setFontSize(22); doc.text(money(tot.pay), chipX + chipW / 2, chipY + 44, { align: 'center' })

  // Pay summary
  y = 204
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK); doc.text('Pay Summary', M, y)
  y += 12
  const rowH = 24
  const rows: [string, string, string][] = [
    ['Regular hours (up to 8h per day)', mixed ? `${hrs(tot.regMinutes)} h (see daily rates)` : `${hrs(tot.regMinutes)} h × ${money(distinct[0] ?? rate)}`, money(tot.regPay)],
    [`Overtime hours (over 8h per day, ${OT_MULTIPLIER}×)`, mixed ? `${hrs(tot.otMinutes)} h (see daily rates)` : `${hrs(tot.otMinutes)} h × ${money((distinct[0] ?? rate) * OT_MULTIPLIER)}`, money(tot.otPay)],
  ]
  rows.forEach((r, i) => {
    const ry = y + i * rowH
    if (i % 2 === 0) { doc.setFillColor(247, 250, 254); doc.rect(M, ry, tableW, rowH, 'F') }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...(i === 1 && tot.otMinutes > 0 ? ORANGE : INK))
    doc.text(r[0], M + 12, ry + 16)
    doc.setTextColor(...GREY); doc.text(r[1], W - M - 140, ry + 16, { align: 'right' })
    doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.text(r[2], W - M - 12, ry + 16, { align: 'right' })
  })
  let dy = y + rows.length * rowH
  doc.setFillColor(...BLUE); doc.rect(M, dy, tableW, rowH + 4, 'F')
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11)
  doc.text(`GROSS PAY  ·  ${hrs(tot.totalMinutes)} h total`, M + 12, dy + 17); doc.text(money(tot.pay), W - M - 12, dy + 17, { align: 'right' })

  // Daily detail
  dy += rowH + 36
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK); doc.text('Daily Hours', M, dy)
  dy += 14
  const cols = { day: M + 8, inout: M + 96, hours: W - M - 215, reg: W - M - 150, ot: W - M - 85, pay: W - M - 8 }
  const header = (hy: number) => {
    doc.setFillColor(...SKY); doc.rect(M, hy, tableW, 22, 'F')
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9)
    doc.text('Day', cols.day, hy + 15); doc.text('In – Out', cols.inout, hy + 15)
    doc.text('Hours', cols.hours, hy + 15, { align: 'right' })
    doc.text('Regular', cols.reg, hy + 15, { align: 'right' }); doc.text('OT 1.5×', cols.ot, hy + 15, { align: 'right' })
    doc.text('Pay', cols.pay, hy + 15, { align: 'right' })
    return hy + 22
  }
  dy = header(dy)
  days.forEach((d, i) => {
    const p = hourlyDayPay(d.work_minutes, rateOf(d.date))
    const lines = d.sessions.length ? d.sessions.flatMap(s => workSegments(s)).map(s => `${fmtTime(s.start)} – ${s.end ? fmtTime(s.end) : 'not clocked out'}`) : ['—']
    const h = Math.max(mixed ? 32 : 22, 8 + lines.length * 13)
    if (dy + h > H - 70) { doc.addPage(); dy = header(M) }
    if (i % 2 === 1) { doc.setFillColor(247, 250, 254); doc.rect(M, dy, tableW, h, 'F') }
    doc.setTextColor(...INK); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5)
    doc.text(fmtDay(d.date), cols.day, dy + 15)
    lines.forEach((l, j) => doc.text(l, cols.inout, dy + 15 + j * 13))
    doc.text(hrs(d.work_minutes), cols.hours, dy + 15, { align: 'right' })
    doc.text(hrs(p.regMinutes), cols.reg, dy + 15, { align: 'right' })
    if (p.otMinutes > 0) { doc.setTextColor(...ORANGE); doc.setFont('helvetica', 'bold') }
    doc.text(p.otMinutes > 0 ? hrs(p.otMinutes) : '—', cols.ot, dy + 15, { align: 'right' })
    doc.setTextColor(...INK); doc.setFont('helvetica', 'bold')
    doc.text(money(p.pay), cols.pay, dy + 15, { align: 'right' })
    if (mixed) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...GREY); doc.text(`@ ${money(rateOf(d.date))}/hr`, cols.pay, dy + 26, { align: 'right' }) }
    dy += h
  })
  if (days.length === 0) { doc.setTextColor(...GREY); doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.text('No clocked hours this week.', M + 8, dy + 14) }
  else {
    doc.setDrawColor(...LINE); doc.setLineWidth(0.8); doc.line(M, dy, W - M, dy)
    doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5)
    doc.text('Total', cols.day, dy + 15)
    doc.text(hrs(tot.totalMinutes), cols.hours, dy + 15, { align: 'right' })
    doc.text(hrs(tot.regMinutes), cols.reg, dy + 15, { align: 'right' })
    doc.text(tot.otMinutes > 0 ? hrs(tot.otMinutes) : '—', cols.ot, dy + 15, { align: 'right' })
    doc.text(money(tot.pay), cols.pay, dy + 15, { align: 'right' })
  }

  const pageCount = doc.getNumberOfPages()
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p)
    doc.setDrawColor(...LINE); doc.setLineWidth(0.5); doc.line(M, H - 42, W - M, H - 42)
    doc.setTextColor(...GREY); doc.setFont('helvetica', 'normal'); doc.setFontSize(8)
    doc.text('Kokoni Pet Grooming Salon  ·  Every cut, made with care.', M, H - 28)
    doc.text(`Generated ${new Date().toLocaleDateString()}  ·  Page ${p} of ${pageCount}`, W - M, H - 28, { align: 'right' })
  }
  return doc
}
