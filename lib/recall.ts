// Come-back (回訪) rules: when should each dog return for a bath or a groom?
// One place for the maths so the Pet Parents card, the 回訪整理 list and (later) the
// automatic texts always agree.
//
// Rules set by the salon:
//  • A groom includes a bath, so a groom restarts BOTH clocks; a bath restarts only the bath clock.
//  • If a groom is due less than 2 weeks after a bath, that bath is skipped and the visit is the groom.
//  • Weeks: null = not set yet, 0 = not needed (不需要).

export const MERGE_DAYS = 14   // groom this close after a bath → one groom visit
export const SOON_DAYS = 7     // "due this week"
export const WINBACK_DAYS = 60 // staff contact these clients personally

export const BATH_OPTIONS = [2, 3, 4, 6]
export const GROOM_OPTIONS = [4, 6, 8, 10]

export type VisitKind = 'bath' | 'groom'
export type SmsLang = 'en' | 'zh-tw' | 'zh-cn'

export type RecallPet = {
  id: string
  name: string
  bath_weeks?: number | null
  groom_weeks?: number | null
  recall_paused?: boolean | null
}
export type RecallAppt = {
  id: string
  pet_id: string | null
  appointment_date: string
  service: string
  status: string
  assigned_groomer?: string | null
  payment_amount?: string | null
  tip_amount?: string | null
  payment_method?: string | null
  discount_amount?: string | null
  discount_label?: string | null
  notes_list?: { text?: string | null; price?: string | number | null; is_addon?: boolean }[] | null
}

export type PlannedVisit = { date: string; kind: VisitKind }
export type RecallStatus = 'unset' | 'none' | 'new' | 'paused' | 'booked' | 'ok' | 'soon' | 'overdue' | 'winback'

export type Visit = {
  id: string; date: string; service: string; groomer: string | null
  amount: number | null            // what was charged (after discount, before tip)
  tip: number; base: number | null // base = service price before add-ons and discount
  addons: { name: string; price: number }[]
  discount: number; discountLabel: string | null; method: string | null
}

export type RecallInfo = {
  status: RecallStatus
  daysLeft: number | null      // negative = overdue
  plan: PlannedVisit[]         // next visits, first one is the one to remind about
  booked: string | null        // date of an upcoming appointment, if any
  lastVisit: string | null
  lastBath: string | null
  lastGroom: string | null
  avgWeeks: number | null
  bathCycle: { visits: number; weeks: number | null }
  groomCycle: { visits: number; weeks: number | null }
  visits: Visit[]
  totalSpent: number
  paidVisits: number
}

const DAY = 86400000
const toMs = (ymd: string) => Date.parse(ymd.slice(0, 10) + 'T00:00:00Z')
export const addDays = (ymd: string, n: number) => new Date(toMs(ymd) + n * DAY).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY)

// Today in the salon's time zone, YYYY-MM-DD.
export function todaySalon(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

// Which clock does a service restart? Nail trims and other add-ons restart neither.
export function visitKind(serviceId: string, serviceName?: string | null): VisitKind | null {
  if (serviceId === 'bath_brush') return 'bath'
  if (serviceId === 'simply_cute' || serviceId === 'asian_fusion') return 'groom'
  const s = `${serviceId} ${serviceName ?? ''}`
  if (/cute|fusion|groom|haircut|造型|美容|剪毛/i.test(s)) return 'groom'
  if (/bath|洗澡/i.test(s)) return 'bath'
  return null
}

const num = (v?: string | null) => { const n = parseFloat(v ?? ''); return Number.isFinite(n) ? n : null }

// Average weeks between visits (needs at least two different days).
function averageWeeks(dates: string[]): number | null {
  const d = Array.from(new Set(dates)).sort()
  if (d.length < 2) return null
  return Math.max(1, Math.round(daysBetween(d[0], d[d.length - 1]) / (d.length - 1) / 7))
}

export function planVisits(o: {
  lastClean: string | null; groomFrom: string | null
  bathWeeks: number | null | undefined; groomWeeks: number | null | undefined
  today: string; count?: number
}): PlannedVisit[] {
  const plan: PlannedVisit[] = []
  let clean = o.lastClean, cut = o.groomFrom
  for (let i = 0; i < (o.count ?? 3); i++) {
    const bath = clean && o.bathWeeks ? addDays(clean, o.bathWeeks * 7) : null
    const groom = cut && o.groomWeeks ? addDays(cut, o.groomWeeks * 7) : null
    let date: string, kind: VisitKind
    if (bath && groom && daysBetween(bath, groom) >= MERGE_DAYS) {
      date = bath
      // The bath is late and by now the groom is (nearly) due too → do the groom.
      const from = bath < o.today ? o.today : bath
      kind = daysBetween(from, groom) < MERGE_DAYS ? 'groom' : 'bath'
    } else if (groom) { date = groom; kind = 'groom' }
    else if (bath) { date = bath; kind = 'bath' }
    else break
    plan.push({ date, kind })
    // Later visits count from when the dog can really come: not from a date already past.
    const came = date < o.today ? o.today : date
    clean = came
    if (kind === 'groom') cut = came
  }
  return plan
}

export function recallInfo(pet: RecallPet, appts: RecallAppt[], serviceName: (id: string) => string, today = todaySalon()): RecallInfo {
  const done = appts.filter(a => a.status === 'completed').sort((a, b) => b.appointment_date.localeCompare(a.appointment_date))
  const dated = done.map(a => ({ date: a.appointment_date.slice(0, 10), kind: visitKind(a.service, serviceName(a.service)) }))
  const baths = dated.filter(v => v.kind === 'bath').map(v => v.date)
  const grooms = dated.filter(v => v.kind === 'groom').map(v => v.date)
  const both = dated.filter(v => v.kind).map(v => v.date)
  const lastClean = both[0] ?? null
  const upcoming = appts
    .filter(a => a.appointment_date.slice(0, 10) >= today && !['completed', 'cancelled', 'no_show'].includes((a.status || '').toLowerCase()))
    .map(a => a.appointment_date.slice(0, 10)).sort()[0] ?? null

  const plan = planVisits({
    lastClean,
    groomFrom: grooms[0] ?? both[both.length - 1] ?? null, // never groomed here → count from the first visit
    bathWeeks: pet.bath_weeks, groomWeeks: pet.groom_weeks, today,
  })
  const daysLeft = plan[0] ? daysBetween(today, plan[0].date) : null

  const unset = pet.bath_weeks == null || pet.groom_weeks == null
  let status: RecallStatus
  if (pet.recall_paused) status = 'paused'
  else if (!lastClean) status = 'new'
  else if (unset) status = 'unset'
  else if (!pet.bath_weeks && !pet.groom_weeks) status = 'none'
  else if (upcoming) status = 'booked'
  else if (daysLeft === null) status = 'none'
  else if (daysLeft <= -WINBACK_DAYS) status = 'winback'
  else if (daysLeft < 0) status = 'overdue'
  else if (daysLeft <= SOON_DAYS) status = 'soon'
  else status = 'ok'

  const visits: Visit[] = done.map(a => {
    const amount = num(a.payment_amount), discount = num(a.discount_amount) ?? 0
    const addons = (a.notes_list ?? []).filter(n => n?.is_addon).map(n => ({ name: (n.text ?? '').trim() || '加購', price: num(String(n.price ?? '')) ?? 0 }))
    // Same way the payment popup rebuilds it: charged + discount − add-ons
    const base = amount === null ? null : Math.round((amount + discount - addons.reduce((t, x) => t + x.price, 0)) * 100) / 100
    return {
      id: a.id, date: a.appointment_date.slice(0, 10), service: serviceName(a.service), groomer: a.assigned_groomer ?? null,
      amount, tip: num(a.tip_amount) ?? 0, base: base !== null && base > 0 ? base : null,
      addons, discount, discountLabel: a.discount_label ?? null, method: a.payment_method ?? null,
    }
  })
  const paid = visits.filter(v => v.amount !== null)

  return {
    status, daysLeft, plan, booked: upcoming,
    lastVisit: visits[0]?.date ?? null, lastBath: baths[0] ?? null, lastGroom: grooms[0] ?? null,
    avgWeeks: averageWeeks(both),
    bathCycle: { visits: new Set(baths).size, weeks: averageWeeks(baths) },
    groomCycle: { visits: new Set(grooms).size, weeks: averageWeeks(grooms) },
    visits, totalSpent: Math.round(paid.reduce((s, v) => s + (v.amount ?? 0), 0) * 100) / 100, paidVisits: paid.length,
  }
}

export function recallMessage(o: { lang: SmsLang; clientName: string; petName: string; kind: VisitKind; link: string }): string {
  const raw = (o.clientName || '').trim()
  const first = /\d{4,}/.test(raw) ? '' : raw.split(/\s+/)[0] || ''
  const bath = o.kind === 'bath'
  if (o.lang === 'zh-tw') return `${first ? first + ' ' : ''}您好！🐾 ${o.petName} 下週該${bath ? '洗澡' : '美容'}囉，點這裡預約：${o.link}\nKokoni 寵物美容。回覆 STOP 退訂。`
  if (o.lang === 'zh-cn') return `${first ? first + ' ' : ''}您好！🐾 ${o.petName} 下周该${bath ? '洗澡' : '美容'}啰，点这里预约：${o.link}\nKokoni 宠物美容。回复 STOP 退订。`
  return `Hi ${first || 'there'}! 🐾 ${o.petName} is due for a ${bath ? 'bath' : 'groom'} next week. Book here: ${o.link}\nKokoni Pet Grooming. Reply STOP to opt out.`
}

export const bookingLink = (lang: SmsLang) =>
  lang === 'zh-tw' ? 'https://book.kokonipets.com/book-zh-tw' : lang === 'zh-cn' ? 'https://book.kokonipets.com/book-zh-cn' : 'https://book.kokonipets.com/book?lang=en'

export const RECALL_STATUS: Record<RecallStatus, { label: string; cls: string }> = {
  unset:   { label: '待整理',   cls: 'bg-violet-100 text-violet-800' },
  new:     { label: '還沒來過', cls: 'bg-gray-100 text-gray-600' },
  none:    { label: '不需提醒', cls: 'bg-gray-100 text-gray-600' },
  paused:  { label: '已暫停',   cls: 'bg-gray-200 text-gray-700' },
  booked:  { label: '已預約',   cls: 'bg-sky-100 text-sky-800' },
  ok:      { label: '正常',     cls: 'bg-green-100 text-green-800' },
  soon:    { label: '快到期',   cls: 'bg-amber-100 text-amber-800' },
  overdue: { label: '已逾期',   cls: 'bg-red-100 text-red-800' },
  winback: { label: '挽回名單', cls: 'bg-rose-200 text-rose-900' },
}

export const fmtMD = (ymd: string) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`
export const fmtMDY = (ymd: string) => `${fmtMD(ymd)}/${ymd.slice(0, 4)}`
export const fmtMoney = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`
export const cycleText = (c: { visits: number; weeks: number | null }) =>
  c.visits === 0 ? '沒有紀錄' : c.weeks === null ? '只來過 1 次' : `約 ${c.weeks} 週`

// The same dog sometimes has two profiles under one owner; count both histories together.
export function apptsForPet<A extends { pet_id: string | null }>(pet: { id: string; name: string }, pets: { id: string; name: string }[], appts: A[]): A[] {
  const key = pet.name.trim().toLowerCase()
  const ids = new Set(pets.filter(p => p.id === pet.id || (key && p.name.trim().toLowerCase() === key)).map(p => p.id))
  return appts.filter(a => a.pet_id !== null && ids.has(a.pet_id))
}
