'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { tagClasses, type Tag } from '@/lib/tags'
import { readAuthRaw, saveAuth } from '@/lib/authStorage'
import { DISCOUNT_BEARER_OPTIONS, type DiscountBearer } from '@/lib/commission'
import { parseDateServiceRules, type DateServiceRule, type DateServiceEntry } from '@/lib/bookable-date'

type StaffMember = {
  id: string
  name: string
  first_name?: string
  last_name?: string
  role: string
  email?: string
  username?: string
  phone?: string
  address?: string
  pay_type: 'hourly' | 'salary' | 'commission' | 'both'
  hourly_rate?: number
  commission_percent: number
  tip_percent: number
  rate_history?: { effective_from: string; commission_percent: number; tip_percent: number }[]
  hourly_rate_history?: { effective_from: string; rate: number }[] // dated hourly rates (earlier days keep the old rate)
  clock_pin?: string
  work_hours: Record<string, { start: string; end: string }>
  days_off: string[]
  special_hours?: Record<string, { start: string; end: string }>
  // Most keys are plain booleans (e.g. view_revenue). One key, `allowed_tabs`,
  // is instead a string[] restricting an admin account to specific dashboard
  // tabs (see DASHBOARD_TABS below); absent = full access to every tab. Kept
  // as `Record<string, boolean>` here (with `any`-casts at the two read/write
  // sites for allowed_tabs) rather than widening this type, since it's read
  // as a boolean via `[perm.key]` all over this file already.
  permissions: Record<string, boolean>
  username?: string
  email?: string
  password_hash?: string
  is_active: boolean
  created_at: string
}

type PriceTier = { label: string; price: string; duration: string }
type ServiceDef = { id: string; name: string; desc: string; price?: string; duration?: string; tiers: PriceTier[]; visible?: boolean; usesSizeCategories?: boolean; category?: 'main' | 'addon'; skipCapacity?: boolean }

// Older saved services predate the category field. Infer it so existing data
// keeps working: base styles have "Starting from $" baked into their name
// (or are one of the three original built-in ids); everything else is an add-on.
function inferServiceCategory(s: { id: string; name?: string; category?: 'main' | 'addon' }): 'main' | 'addon' {
  if (s.category === 'main' || s.category === 'addon') return s.category
  if (s.id === 'simply_cute' || s.id === 'bath_brush' || s.id === 'asian_fusion') return 'main'
  if (/starting from/i.test(s.name ?? '')) return 'main'
  return 'addon'
}

const DEFAULT_TIERS: PriceTier[] = [
  { label: 'Small (under 15 lbs)', price: '45', duration: '1.5h' },
  { label: 'Medium (11-25 lbs)', price: '55', duration: '1.5h' },
  { label: 'Large (25-45 lbs)', price: '65', duration: '2h' },
  { label: 'XLarge (46-65 lbs)', price: '75', duration: '1.5h' },
]

const PERMISSION_OPTIONS = [
  { key: 'view_appointments', label: 'View Appointments' },
  { key: 'edit_appointments', label: 'Edit Appointments' },
  { key: 'view_revenue', label: 'View Revenue & Reports' },
  { key: 'manage_staff', label: 'Manage Staff' },
  { key: 'manage_services', label: 'Manage Services' },
  { key: 'view_clients', label: 'View Client Info' },
  { key: 'manage_schedule', label: 'Manage Schedule' },
]

// Every tab available in the desktop admin dashboard (app/admin/desk/page.tsx NAV).
// Used to let an "Admin" account be restricted to only certain tabs (e.g. an
// accountant who should only see Payroll / Cashier / Reports).
const DASHBOARD_TABS = [
  { key: 'requests',   label: 'Pending Request' },
  { key: 'calendar',   label: 'Calendar' },
  { key: 'today',      label: 'Today' },
  { key: 'grooming',   label: 'Grooming Board' },
  { key: 'clients',    label: 'Pet Parents' },
  { key: 'recall',     label: 'Come-Back List 回訪整理' },
  { key: 'vaccines',   label: 'Vaccine Records' },
  { key: 'payroll',    label: 'Payroll' },
  { key: 'intake',     label: 'New Client Intake' },
  { key: 'waitlist',   label: 'Waitlist' },
  { key: 'cashier',    label: 'Cashier' },
  { key: 'reviews',    label: 'SMS Reviews' },
  { key: 'reports',    label: 'Reports' },
  { key: 'settings',   label: 'Settings' },
  { key: 'timesheet',  label: 'Timesheet' },
  { key: 'team_schedule', label: 'Team Schedule' },
  { key: 'cashier_logins', label: 'Cashier Sign-Ins' },
  { key: 'daily_close', label: 'Daily Close' },
]

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const CALENDAR_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

// Helper to generate calendar dates for a month
const getCalendarDates = (year: number, month: number) => {
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)
  const startDate = new Date(firstDay)
  startDate.setDate(startDate.getDate() - firstDay.getDay())

  const dates = []
  let current = new Date(startDate)

  while (current <= lastDay || current.getDay() !== 0) {
    dates.push(new Date(current))
    current.setDate(current.getDate() + 1)
  }

  return dates
}

// Pay type shown in the staff form: Hourly or Commission. Rows saved before this (pay_type 'hourly' but with a
// commission / tip %) show as Commission until the user explicitly picks a type.
const effPayType = (m: { pay_type?: string | null; commission_percent?: number | null; tip_percent?: number | null; payTypeChosen?: boolean }): 'hourly' | 'commission' => {
  if (m.pay_type === 'commission' || m.pay_type === 'both') return 'commission'
  if (m.payTypeChosen) return 'hourly'
  return ((m.commission_percent ?? 0) > 0 || (m.tip_percent ?? 0) > 0) ? 'commission' : 'hourly'
}

export default function SettingsPage() {
  const router = useRouter()
  const [authChecked, setAuthChecked] = useState(false)
  const [staff, setStaff] = useState<StaffMember[]>([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [expandedStaffId, setExpandedStaffId] = useState<string | null>(null)
  const [showPasswordFor, setShowPasswordFor] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'staff' | 'business' | 'tags' | 'account' | 'coupons' | 'announcements'>('staff')
  const [accountForm, setAccountForm] = useState({ username: '', currentPassword: '', newPassword: '', confirmPassword: '' })
  const [accountMsg, setAccountMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [savingAccount, setSavingAccount] = useState(false)
  const [tags, setTags] = useState<Tag[]>([])
  const [newTagName, setNewTagName] = useState('')
  const [newTagColor, setNewTagColor] = useState('sky')
  const [savingTag, setSavingTag] = useState(false)
  const [formData, setFormData] = useState<Partial<StaffMember> & { password?: string; payTypeChosen?: boolean }>({})
  // Date a changed Commission % / Tip % starts to apply (earlier payroll keeps the old rate). Blank = today.
  const [ratesEffectiveFrom, setRatesEffectiveFrom] = useState('')
  // Date a changed hourly rate starts (earlier days keep the old rate). Blank = today.
  const [hourlyEffectiveFrom, setHourlyEffectiveFrom] = useState('')
  const deleteHourlyRate = async (effectiveFrom: string) => {
    if (!editingId) return
    if (!confirm(`刪除這筆時薪（${effectiveFrom} 起）？Delete the hourly rate starting ${effectiveFrom}? Earlier rates stay.`)) return
    try {
      const res = await fetch(`/api/admin/staff/${editingId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ delete_hourly_rate_effective_from: effectiveFrom }) })
      const out = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(out.error || 'Failed')
      const r2 = await fetch('/api/admin/staff', { cache: 'no-store' }).then(r => r.json()).catch(() => ({}))
      const fresh = (r2.staff || []).find((x: StaffMember) => x.id === editingId)
      if (fresh) { setStaff(r2.staff); setFormData(prev => ({ ...prev, hourly_rate: fresh.hourly_rate, hourly_rate_history: fresh.hourly_rate_history })) }
      setSavingMessage({ type: 'success', text: '✅ Hourly rate removed' })
    } catch (e) { setSavingMessage({ type: 'error', text: `Could not remove: ${e instanceof Error ? e.message : 'error'}` }) }
  }
  // "Create a new pay rate" mini-form (applies from its start date forward; old rates stay in the history)
  const [newRateC, setNewRateC] = useState('')
  const [newRateT, setNewRateT] = useState('')
  const [newRateDate, setNewRateDate] = useState('')
  const [savingNewRate, setSavingNewRate] = useState(false)
  const deleteRate = async (effectiveFrom: string) => {
    if (!editingId) return
    if (!confirm(`刪除這筆費率（${effectiveFrom} 起）？Delete the rate starting ${effectiveFrom}? Earlier rates stay.`)) return
    try {
      const res = await fetch(`/api/admin/staff/${editingId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delete_rate_effective_from: effectiveFrom }),
      })
      const out = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(out.error || 'Failed')
      if (out.commission_percent !== undefined) setFormData(prev => ({ ...prev, commission_percent: out.commission_percent, tip_percent: out.tip_percent }))
      await loadStaff()
      setSavingMessage({ type: 'success', text: '✅ Rate removed' })
    } catch (e) {
      setSavingMessage({ type: 'error', text: `Could not remove: ${e instanceof Error ? e.message : 'error'}` })
    }
  }
  const createNewRate = async () => {
    if (!editingId) return
    const c = parseFloat(newRateC), t = parseFloat(newRateT)
    if (isNaN(c) || isNaN(t) || c < 0 || t < 0 || c > 100 || t > 100) { setSavingMessage({ type: 'error', text: 'Enter both Commission % and Tip % (0–100) for the new rate.' }); return }
    const start = newRateDate || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
    setSavingNewRate(true)
    try {
      const res = await fetch(`/api/admin/staff/${editingId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commission_percent: c, tip_percent: t, rates_effective_from: start }),
      })
      const out = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(out.error || 'Failed')
      setFormData(prev => ({ ...prev, commission_percent: out.commission_percent ?? c, tip_percent: out.tip_percent ?? t }))
      setNewRateC(''); setNewRateT(''); setNewRateDate('')
      await loadStaff()
      setSavingMessage({ type: 'success', text: `✅ New pay rate created — starts ${start}` })
    } catch (e) {
      setSavingMessage({ type: 'error', text: `Could not create rate: ${e instanceof Error ? e.message : 'error'}` })
    } finally { setSavingNewRate(false) }
  }
  const [showForm, setShowForm] = useState(false)
  const [calendarMonth, setCalendarMonth] = useState(new Date().getMonth())
  const [calendarYear, setCalendarYear] = useState(new Date().getFullYear())
  const [selectedSpecialHourDate, setSelectedSpecialHourDate] = useState<string | null>(null)
  const [businessSettings, setBusinessSettings] = useState<Record<string, string>>({})
  const [storeHoursForm, setStoreHoursForm] = useState<Record<string, { open: string; close: string }>>({})
  const [savingMessage, setSavingMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [services, setServices] = useState<ServiceDef[]>([])
  // "Only when <groomer> is in" gate (reads that groomer's schedule). settings.staff_gate — saved by its own button
  const [staffGate, setStaffGate] = useState<{ staff: string; services: string[] }>({ staff: '', services: [] })
  const [savingStaffGate, setSavingStaffGate] = useState(false)
  // Date Booking Rules: per-date list of services that can be booked, and by whom
  const [dateRules, setDateRules] = useState<DateServiceRule[]>([])
  const [newDateRuleDate, setNewDateRuleDate] = useState('')
  const [savingDateRules, setSavingDateRules] = useState(false)
  const [dateRulesSaved, setDateRulesSaved] = useState(false)
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null)
  const [serviceFormData, setServiceFormData] = useState<ServiceDef>({ id: '', name: '', desc: '', tiers: DEFAULT_TIERS.map(t => ({...t})) })
  const [savingButton, setSavingButton] = useState<string | null>(null)
  // One-off text blast to every SMS-opted-in client (e.g. a promo announcement) —
  // separate from the per-appointment texts (confirmations/reminders/etc.) above.
  const [broadcastMessage, setBroadcastMessage] = useState('')
  const [broadcastRecipientCount, setBroadcastRecipientCount] = useState<number | null>(null)
  const [broadcastCountLoading, setBroadcastCountLoading] = useState(false)
  const [broadcastSending, setBroadcastSending] = useState(false)
  const [broadcastResult, setBroadcastResult] = useState<{ sent: number; failed: number; total: number } | null>(null)
  const [testPhone, setTestPhone] = useState('')
  const [testSending, setTestSending] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [announceTags, setAnnounceTags] = useState<{ id: string; name: string; color: string }[]>([])
  const [selectedTagId, setSelectedTagId] = useState('')
  // Optional "hasn't been in for N+ days" audience filter (0 = any), plus the
  // recipient list it resolves to, so the admin can see exactly who gets it.
  const [minDaysSinceVisit, setMinDaysSinceVisit] = useState(0)
  const [broadcastRecipients, setBroadcastRecipients] = useState<{ name: string; firstName: string; pets: string; phone: string; lastVisit: string | null; daysSinceVisit: number | null }[]>([])
  const [showBroadcastRecipients, setShowBroadcastRecipients] = useState(false)
  const [broadcastHistory, setBroadcastHistory] = useState<{ id: string; message: string; tag_name: string | null; sent_count: number; failed_count: number; total_count: number; sent_at: string; recipients?: { phone: string; name: string; pets: string; ok: boolean }[] | null }[]>([])
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null)
  const [historyLoaded, setHistoryLoaded] = useState(false)
  const [closedDays, setClosedDays] = useState<Set<string>>(new Set())
  const [blockedHours, setBlockedHours] = useState<{ start: string; end: string }[]>([])
  // One-off dates the salon opens even though that weekday is normally closed
  // (e.g. a single Saturday) — does NOT change the regular weekly schedule.
  const [specialOpenDates, setSpecialOpenDates] = useState<string[]>([])
  // Closed dates (holidays / days off) — saved immediately via /api/admin/blocked-dates
  const [closedDates, setClosedDates] = useState<{ date: string; reason: string | null }[]>([])
  const [newClosedDate, setNewClosedDate] = useState('')
  const [newClosedReason, setNewClosedReason] = useState('')
  const loadClosedDates = async () => {
    try {
      const r = await fetch('/api/admin/blocked-dates', { cache: 'no-store' })
      const d = await r.json()
      setClosedDates(Array.isArray(d.blocked_dates) ? d.blocked_dates : [])
    } catch { /* ignore */ }
  }
  useEffect(() => { loadClosedDates() }, [])
  const [newSpecialOpenDate, setNewSpecialOpenDate] = useState('')
  const [savingSpecialOpenDates, setSavingSpecialOpenDates] = useState(false)
  // Which groomers to schedule (and what hours) for the special open date being added —
  // lets Semira set both in one step instead of separately visiting Recent Confirmed.
  const [newSpecialOpenGroomerIds, setNewSpecialOpenGroomerIds] = useState<string[]>([])
  const [newSpecialOpenStart, setNewSpecialOpenStart] = useState('09:00')
  const [newSpecialOpenEnd, setNewSpecialOpenEnd] = useState('17:00')
  const [selectedServiceTier, setSelectedServiceTier] = useState<Record<string, number>>({})
  const [slotInterval, setSlotInterval] = useState<15 | 30 | 45>(30)

  // ── Coupons state ─────────────────────────────────────────────────────────
  type Coupon = { id: string; name: string; code: string | null; discount_type: 'percent' | 'fixed'; discount_value: number; active: boolean; first_visit_only?: boolean; discount_bearer?: DiscountBearer; created_at: string }
  const [coupons, setCoupons] = useState<Coupon[]>([])
  const [couponForm, setCouponForm] = useState<{ name: string; code: string; discount_type: 'percent' | 'fixed'; discount_value: string; first_visit_only: boolean; discount_bearer: DiscountBearer }>({ name: '', code: '', discount_type: 'percent', discount_value: '', first_visit_only: false, discount_bearer: 'store' })
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null)
  const [savingCoupon, setSavingCoupon] = useState(false)
  const [couponMsg, setCouponMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const loadCoupons = async () => {
    try {
      const res = await fetch('/api/admin/coupons')
      const data = await res.json()
      setCoupons(data.coupons || [])
    } catch {}
  }

  // Auth gate: must be logged in as admin, and (if restricted) must have
  // 'settings' in their allowed dashboard tabs. Re-checks against the live
  // staff record rather than trusting the (possibly stale) login-time snapshot,
  // so a permission change takes effect on next page load, not next login.
  useEffect(() => {
    (async () => {
      let auth: { role?: string; username?: string } | null = null
      try { auth = JSON.parse(readAuthRaw('admin') || 'null') } catch { auth = null }
      if (auth?.role !== 'admin') { router.push('/login'); return }
      try {
        const res = await fetch('/api/admin/staff', { cache: 'no-store' })
        const data = await res.json()
        const me = (data.staff || []).find((s: StaffMember) => s.username?.toLowerCase() === auth!.username?.toLowerCase())
        const allowed = (me?.permissions as any)?.allowed_tabs
        if (Array.isArray(allowed) && !allowed.includes('settings')) { router.push('/admin/desk'); return }
      } catch { /* if the check fails, fail open rather than locking the owner out */ }
      setAuthChecked(true)
    })()
  }, [router])

  useEffect(() => {
    loadStaff()
    loadBusinessSettings()
    loadTags()
    loadCoupons()
    // Pre-fill account form with current user's username
    try {
      const auth = JSON.parse(readAuthRaw('admin') || '{}')
      if (auth?.username) setAccountForm(prev => ({ ...prev, username: auth.username }))
    } catch {}
  }, [])

  const loadTags = async () => {
    try {
      const res = await fetch('/api/admin/tags')
      const data = await res.json()
      setTags(data.tags || [])
    } catch {}
  }

  // When businessSettings loads and form is open for new staff, update work_hours
  useEffect(() => {
    if (showForm && !editingId && businessSettings && Object.keys(businessSettings).length > 0) {
      // Update work hours if this is a new staff form
      const defaultHours = getDefaultWorkHours()
      if (Object.keys(defaultHours).length > 0) {
        setFormData(prev => ({
          ...prev,
          work_hours: defaultHours
        }))
      }
    }
  }, [businessSettings, showForm, editingId])

  // Load the SMS-opted-in recipient count for whichever audience is selected
  // (all clients, or clients with a specific tag) — refetches whenever the
  // announcements tab is open and whenever the audience selection changes.
  useEffect(() => {
    if (activeTab !== 'announcements') return
    setBroadcastCountLoading(true)
    const params = new URLSearchParams({ preview: '1' })
    if (selectedTagId) params.set('tagId', selectedTagId)
    if (minDaysSinceVisit > 0) params.set('minDaysSinceVisit', String(minDaysSinceVisit))
    fetch(`/api/admin/broadcast?${params}`)
      .then(r => r.json())
      .then(data => {
        if (typeof data.count === 'number') setBroadcastRecipientCount(data.count)
        setBroadcastRecipients(Array.isArray(data.recipients) ? data.recipients : [])
      })
      .catch(() => {})
      .finally(() => setBroadcastCountLoading(false))
  }, [activeTab, selectedTagId, minDaysSinceVisit])

  // Load the available tags (for the audience picker) and the send history,
  // once, the first time the announcements tab is opened.
  useEffect(() => {
    if (activeTab !== 'announcements' || historyLoaded) return
    setHistoryLoaded(true)
    fetch('/api/admin/tags')
      .then(r => r.json())
      .then(data => { if (Array.isArray(data.tags)) setAnnounceTags(data.tags) })
      .catch(() => {})
    fetch('/api/admin/broadcast/history')
      .then(r => r.json())
      .then(data => { if (Array.isArray(data.history)) setBroadcastHistory(data.history) })
      .catch(() => {})
  }, [activeTab, historyLoaded])

  const loadBusinessSettings = async () => {
    try {
      const res = await fetch('/api/admin/settings')
      const data = await res.json()
      const settings = data.settings || {}

      // Load services
      if (settings.services) {
        try {
          const parsed = JSON.parse(settings.services)
          if (Array.isArray(parsed)) {
            // A service's real tier prices sometimes live only in the separate legacy
            // service_pricing map instead of on the service itself. The admin desk
            // appointment panel already falls back to that map when a service has no
            // tiers of its own — mirror that here, or this page can show different
            // (stale) numbers than what's actually used to price real bookings.
            let pricingMap: Record<string, PriceTier[]> = {}
            if (settings.service_pricing) {
              try { pricingMap = JSON.parse(settings.service_pricing as string) } catch {}
            }
            setServices((parsed as ServiceDef[]).map(s => ({
              ...s,
              tiers: (s.tiers && s.tiers.length ? s.tiers : pricingMap[s.id]) ?? DEFAULT_TIERS.map(t => ({...t})),
              category: inferServiceCategory(s),
            })))
          }
        } catch (e) {
          // Try to parse as simple text format and convert
          const lines = (settings.services as string).split('\n').filter((l: string) => l.trim())
          const converted = lines.map((line: string, idx: number) => ({
            id: `service_${idx}`,
            name: line.split('-')[0]?.trim() || 'Service',
            desc: '',
            tiers: DEFAULT_TIERS.map(t => ({...t}))
          }))
          setServices(converted)
        }
      }

      // Load closed days
      if (settings.closed_days) {
        const closedArray = (settings.closed_days as string).split(',').filter((d: string) => d.trim())
        setClosedDays(new Set(closedArray))
      }

      if (settings.staff_gate) {
        try {
          const g = JSON.parse(settings.staff_gate)
          setStaffGate({ staff: typeof g?.staff === 'string' ? g.staff : '', services: Array.isArray(g?.services) ? g.services.filter((x: unknown) => typeof x === 'string') : [] })
        } catch { setStaffGate({ staff: '', services: [] }) }
      }

      setDateRules(parseDateServiceRules(settings.date_service_rules))

      // Load special open dates (one-off exceptions to the weekly schedule)
      if (settings.special_open_dates) {
        try {
          const parsed = JSON.parse(settings.special_open_dates)
          if (Array.isArray(parsed)) setSpecialOpenDates(parsed)
        } catch { setSpecialOpenDates([]) }
      }

      // Load slot interval
      if (settings.appointment_interval) {
        const iv = parseInt(settings.appointment_interval)
        if (iv === 15 || iv === 30 || iv === 45) setSlotInterval(iv)
      }

      // Load blocked hours — DB may store 12h ("11:00 AM"), 24h ("11:00"), or corrupted ("11:NaN AM")
      // Convert everything to clean 24h "HH:MM" for <input type="time">, discard invalid entries
      if (settings.blocked_hours) {
        try {
          const bh = JSON.parse(settings.blocked_hours)
          if (Array.isArray(bh)) {
            const to24 = (t: string): string | null => {
              if (!t || typeof t !== 'string') return null
              const clean = t.toUpperCase().trim()
              // Detect 12h format
              if (clean.includes('AM') || clean.includes('PM')) {
                const [timePart, meridiem] = clean.split(' ')
                const [hStr, mStr] = timePart.split(':')
                const h = parseInt(hStr)
                const m = parseInt(mStr || '0')
                if (isNaN(h) || isNaN(m)) return null  // corrupted — discard
                let h24 = h
                if (meridiem === 'PM' && h !== 12) h24 = h + 12
                if (meridiem === 'AM' && h === 12) h24 = 0
                return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`
              }
              // Already 24h — validate
              const [hStr, mStr] = clean.split(':')
              const h = parseInt(hStr), m = parseInt(mStr || '0')
              if (isNaN(h) || isNaN(m)) return null  // corrupted — discard
              return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
            }
            const cleaned = bh
              .map((b: { start: string; end: string }) => ({ start: to24(b.start), end: to24(b.end) }))
              .filter((b: { start: string | null; end: string | null }) => b.start !== null && b.end !== null)
            setBlockedHours(cleaned as { start: string; end: string }[])
          }
        } catch { setBlockedHours([]) }
      }

      setBusinessSettings(settings)
    } catch (err) {
      console.error(err)
    }
  }

  const saveDateRules = async (rules: DateServiceRule[]) => {
    setSavingDateRules(true)
    try {
      const clean = rules.slice().sort((a, b) => a.date.localeCompare(b.date))
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'date_service_rules', value: JSON.stringify(clean) })
      })
      if (!res.ok) throw new Error('Failed to save date booking rules')
      setDateRules(clean)
      setDateRulesSaved(true)
      setTimeout(() => setDateRulesSaved(false), 2500)
    } catch (err) {
      setSavingMessage({ type: 'error', text: `❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}` })
      setTimeout(() => setSavingMessage(null), 5000)
    } finally {
      setSavingDateRules(false)
    }
  }

  const setDateRuleService = (date: string, serviceId: string, choice: string) => {
    setDateRules(prev => prev.map(r => {
      if (r.date !== date) return r
      const others = r.services.filter(x => x.id !== serviceId)
      if (!choice) return { ...r, services: others }
      const entry: DateServiceEntry = choice.startsWith('groomer:')
        ? { id: serviceId, who: 'groomer', groomer: choice.slice(8) }
        : { id: serviceId, who: choice === 'returning' ? 'returning' : 'all' }
      return { ...r, services: [...others, entry] }
    }))
  }

  const saveStaffGate = async () => {
    setSavingStaffGate(true)
    try {
      const on = !!staffGate.staff && staffGate.services.length > 0
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'staff_gate', value: on ? JSON.stringify(staffGate) : '' })
      })
      if (!res.ok) throw new Error('Failed to save groomer-in rule')
      setSavingMessage({ type: 'success', text: '✅ Saved' })
    } catch (err) {
      setSavingMessage({ type: 'error', text: `❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}` })
    }
    setTimeout(() => setSavingMessage(null), 4000)
    setSavingStaffGate(false)
  }

  const saveSpecialOpenDates = async (dates: string[]) => {
    setSavingSpecialOpenDates(true)
    try {
      const sorted = Array.from(new Set(dates)).sort()
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'special_open_dates', value: JSON.stringify(sorted) })
      })
      if (!res.ok) throw new Error('Failed to save special open dates')
      setSpecialOpenDates(sorted)
      setBusinessSettings(prev => ({ ...prev, special_open_dates: JSON.stringify(sorted) }))
    } catch (err) {
      setSavingMessage({ type: 'error', text: `❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}` })
      setTimeout(() => setSavingMessage(null), 5000)
    } finally {
      setSavingSpecialOpenDates(false)
    }
  }

  const toggleNewSpecialOpenGroomer = (id: string) => {
    setNewSpecialOpenGroomerIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const addSpecialOpenDate = async () => {
    if (!newSpecialOpenDate) return
    const date = newSpecialOpenDate

    if (!specialOpenDates.includes(date)) {
      await saveSpecialOpenDates([...specialOpenDates, date])
    }

    // Also set working hours for whichever groomers were picked for this date —
    // a one-day override on their record, same as Recent Confirmed's per-day editor,
    // so this single step covers both "open the store" and "who's working."
    if (newSpecialOpenGroomerIds.length > 0 && newSpecialOpenStart && newSpecialOpenEnd) {
      setSavingSpecialOpenDates(true)
      try {
        await Promise.all(newSpecialOpenGroomerIds.map(async id => {
          const s = staff.find(st => st.id === id)
          const merged = { ...(s?.special_hours || {}), [date]: { start: newSpecialOpenStart, end: newSpecialOpenEnd } }
          const res = await fetch(`/api/admin/staff/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ special_hours: merged }),
          })
          if (!res.ok) throw new Error(`Failed to set hours for ${s?.name || 'groomer'}`)
        }))
        await loadStaff() // refresh so the list below reflects the saved hours
      } catch (err) {
        setSavingMessage({ type: 'error', text: `❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}` })
        setTimeout(() => setSavingMessage(null), 5000)
      } finally {
        setSavingSpecialOpenDates(false)
      }
    }

    setNewSpecialOpenDate('')
    setNewSpecialOpenGroomerIds([])
  }

  const removeSpecialOpenDate = async (date: string) => {
    await saveSpecialOpenDates(specialOpenDates.filter(d => d !== date))
  }

  const loadStaff = async () => {
    try {
      const res = await fetch('/api/admin/staff', { cache: 'no-store' })
      if (!res.ok) {
        throw new Error(`Failed to load staff: ${res.statusText}`)
      }
      const data = await res.json()
      setStaff(data.staff || [])
    } catch (err) {
      console.error('Error loading staff:', err)
      setSavingMessage({ type: 'error', text: `❌ Error loading staff: ${err instanceof Error ? err.message : 'Unknown error'}` })
    } finally {
      setLoading(false)
    }
  }

  // Get default work hours from store hours
  const getDefaultWorkHours = (): Record<string, { start: string; end: string }> => {
    const workHours: Record<string, { start: string; end: string }> = {}
    DAYS.forEach(day => {
      // Skip closed days
      if (closedDays.has(day)) {
        return
      }
      const openKey = `hours_${day}_open`
      const closeKey = `hours_${day}_close`
      // Always get the latest businessSettings value
      const openTime = businessSettings[openKey] as string
      const closeTime = businessSettings[closeKey] as string
      workHours[day] = {
        start: openTime || '09:00',
        end: closeTime || '18:00'
      }
    })
    return workHours
  }

  // Strip out any per-day hours that fall on a day the store is now closed —
  // a closed day should never leave stale hours sitting in a staff member's schedule.
  const cleanWorkHours = (wh: Record<string, { start: string; end: string }> | undefined) => {
    const result: Record<string, { start: string; end: string }> = {}
    Object.entries(wh || {}).forEach(([day, hours]) => {
      if (!closedDays.has(day)) result[day] = hours
    })
    return result
  }

  const handleSave = async () => {
    // Validation
    if (!formData.first_name?.trim()) {
      setSavingMessage({ type: 'error', text: '❌ First name is required' })
      setTimeout(() => setSavingMessage(null), 5000)
      return
    }

    if (!editingId) {
      // New staff - require username and password
      if (!formData.username?.trim()) {
        setSavingMessage({ type: 'error', text: '❌ Username is required' })
        setTimeout(() => setSavingMessage(null), 5000)
        return
      }
      if (!formData.password?.trim()) {
        setSavingMessage({ type: 'error', text: '❌ Password is required' })
        setTimeout(() => setSavingMessage(null), 5000)
        return
      }
    }

    setSavingButton('staff')
    try {
      if (editingId) {
        // Update
        const res = await fetch(`/api/admin/staff/${editingId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            first_name: formData.first_name,
            last_name: formData.last_name,
            name: `${formData.first_name || ''} ${formData.last_name || ''}`.trim(),
            role: formData.role,
            username: formData.username,
            email: formData.email,
            password: formData.password,
            phone: formData.phone,
            address: formData.address,
            pay_type: effPayType(formData),
            // A commission-only person has no hourly rate — clear any stale one so it can't show up anywhere
            hourly_rate: effPayType(formData) === 'commission' ? null : (typeof formData.hourly_rate === 'number' ? formData.hourly_rate : null),
            commission_percent: typeof formData.commission_percent === 'number' ? formData.commission_percent : 0,
            tip_percent: typeof formData.tip_percent === 'number' ? formData.tip_percent : 0,
            rates_effective_from: ratesEffectiveFrom || undefined,
            hourly_rate_effective_from: hourlyEffectiveFrom || undefined,
            clock_pin: formData.clock_pin ?? null,
            work_hours: cleanWorkHours(formData.work_hours),
            days_off: formData.days_off,
            special_hours: formData.special_hours,
            permissions: formData.permissions,
          }),
        })
        if (!res.ok) {
          const error = await res.json()
          throw new Error(error.error || `Failed to update staff: ${res.statusText}`)
        }
        // Optimistic update — reflect changes immediately in the UI
        setStaff(prev => prev.map(s => s.id === editingId ? {
          ...s,
          first_name: formData.first_name,
          last_name: formData.last_name,
          name: `${formData.first_name || ''} ${formData.last_name || ''}`.trim(),
          username: formData.username || s.username,
          email: formData.email || s.email,
          role: formData.role || s.role,
        } : s))
        await loadStaff()
        setEditingId(null)
        setRatesEffectiveFrom('')
        setHourlyEffectiveFrom('')
        setSavingButton('staff_done')
        setTimeout(() => { setSavingButton(null); setSavingMessage(null) }, 2000)
        setSavingMessage({ type: 'success', text: '✅ Staff updated!' })
      } else {
        // Create
        const res = await fetch('/api/admin/staff', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            first_name: formData.first_name,
            last_name: formData.last_name,
            name: `${formData.first_name || ''} ${formData.last_name || ''}`.trim(),
            role: formData.role,
            username: formData.username,
            email: formData.email,
            phone: formData.phone,
            address: formData.address,
            password: formData.password,
            pay_type: effPayType(formData),
            // A commission-only person has no hourly rate — clear any stale one so it can't show up anywhere
            hourly_rate: effPayType(formData) === 'commission' ? null : (typeof formData.hourly_rate === 'number' ? formData.hourly_rate : null),
            commission_percent: typeof formData.commission_percent === 'number' ? formData.commission_percent : 0,
            tip_percent: typeof formData.tip_percent === 'number' ? formData.tip_percent : 0,
            clock_pin: formData.clock_pin ?? null,
            work_hours: cleanWorkHours(formData.work_hours),
            days_off: formData.days_off || [],
            special_hours: formData.special_hours || {},
            permissions: formData.permissions || {},
          }),
        })
        if (!res.ok) {
          const error = await res.json()
          throw new Error(error.error || `Failed to create staff: ${res.statusText}`)
        }
        await loadStaff()
        setSavingButton('staff_done')
        setTimeout(() => { setSavingButton(null); setSavingMessage(null) }, 2000)
        setSavingMessage({ type: 'success', text: '✅ Staff created!' })
      }
      setFormData({})
      setShowForm(false)
    } catch (err) {
      setSavingButton(null)
      setSavingMessage({ type: 'error', text: `❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}` })
      setTimeout(() => setSavingMessage(null), 5000)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Permanently DELETE this staff member? This cannot be undone.\n\nIf they quit, use the Active / Off button instead — it keeps their info and history.')) return
    setSavingButton('delete_' + id)
    try {
      const res = await fetch(`/api/admin/staff/${id}`, { method: 'DELETE' })
      if (!res.ok) {
        const error = await res.json()
        throw new Error(error.error || `Failed to delete staff: ${res.statusText}`)
      }
      await loadStaff()
      setSavingButton('delete_done_' + id)
      setTimeout(() => { setSavingButton(null); setSavingMessage(null) }, 2000)
      setSavingMessage({ type: 'success', text: '✅ Staff member deleted!' })
    } catch (err) {
      setSavingButton(null)
      setSavingMessage({ type: 'error', text: `❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}` })
      setTimeout(() => setSavingMessage(null), 5000)
    }
  }

  // Turn a staff member off (quit / on leave) without deleting anything — keeps their history,
  // pay rates and past payroll. Inactive staff drop off the booking schedule and timesheet.
  const handleToggleActive = async (member: StaffMember) => {
    const next = !member.is_active
    const who = member.first_name || member.name
    if (!confirm(next ? `Turn ${who} back on?` : `Turn ${who} off? Their info and history are kept, but they won't be scheduled or bookable. You can turn them back on anytime.`)) return
    setSavingButton('active_' + member.id)
    try {
      const res = await fetch(`/api/admin/staff/${member.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ is_active: next }) })
      if (!res.ok) {
        const error = await res.json().catch(() => ({}))
        throw new Error(error.error || `Failed to update staff: ${res.statusText}`)
      }
      await loadStaff()
      setSavingButton(null)
      setSavingMessage({ type: 'success', text: next ? `✅ ${who} is active again` : `✅ ${who} turned off (info kept)` })
      setTimeout(() => setSavingMessage(null), 3000)
    } catch (err) {
      setSavingButton(null)
      setSavingMessage({ type: 'error', text: `❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}` })
      setTimeout(() => setSavingMessage(null), 5000)
    }
  }

  const handleEdit = (member: StaffMember) => {
    setFormData({
      ...member,
      username: member.username || '',
      email: member.email || '',
      password: '',
    })
    setEditingId(member.id)
    setHourlyEffectiveFrom('')
    setShowForm(true)
  }

  const togglePermission = (key: string) => {
    setFormData(prev => ({
      ...prev,
      permissions: {
        ...(prev.permissions || {}),
        [key]: !(prev.permissions?.[key] ?? false)
      }
    }))
  }

  // Dashboard tab restriction: permissions.allowed_tabs is undefined/absent = full
  // access to every tab; an array (even empty) means access is limited to just
  // those tab keys. toggleTabRestriction flips between the two modes. (See the
  // comment on StaffMember.permissions for why `any` is used here.)
  const rawAllowedTabs = (formData.permissions as any)?.allowed_tabs
  const tabRestrictionEnabled = Array.isArray(rawAllowedTabs)
  const allowedTabs: string[] = rawAllowedTabs || []

  const toggleTabRestriction = () => {
    setFormData(prev => {
      const perms: any = { ...(prev.permissions || {}) }
      if (Array.isArray(perms.allowed_tabs)) {
        delete perms.allowed_tabs // turn restriction off -> full access
      } else {
        perms.allowed_tabs = [] // turn on, start with none checked
      }
      return { ...prev, permissions: perms }
    })
  }

  const toggleTabAccess = (key: string) => {
    setFormData(prev => {
      const current: string[] = (prev.permissions as any)?.allowed_tabs || []
      const next = current.includes(key) ? current.filter(k => k !== key) : [...current, key]
      return { ...prev, permissions: { ...(prev.permissions || {}), allowed_tabs: next } as any }
    })
  }

  if (!authChecked) {
    return <div className="min-h-screen bg-gray-50" />
  }

  return (
    <div className="flex-1 overflow-auto bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="sticky top-0 bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between z-10">
        <div className="flex items-center gap-3">
          <Link href="/admin/desk" className="text-gray-400 hover:text-gray-600">
            ← Back
          </Link>
          <h1 className="text-2xl font-bold text-gray-800">Settings</h1>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-gray-100 px-6">
        <div className="flex gap-8">
          {(['staff', 'business', 'tags', 'coupons', 'announcements', 'account'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`py-4 px-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab
                  ? 'border-sky-500 text-sky-700'
                  : 'border-transparent text-gray-400 hover:text-gray-600'
              }`}
            >
              {tab === 'staff' ? '👥 Staff' : tab === 'business' ? '🏪 Business Settings' : tab === 'tags' ? '🏷️ Tags' : tab === 'coupons' ? '🎟️ Coupons' : tab === 'announcements' ? '📢 Announcements' : '🔑 My Account'}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="p-6">
        {/* Message Display */}
        {savingMessage && (
          <div className={`mb-4 p-3 rounded-lg text-sm font-semibold ${
            savingMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-red-50 text-red-700 border border-red-200'
          }`}>
            {savingMessage.text}
          </div>
        )}

        {activeTab === 'staff' && (
          <div className="space-y-4">
            {/* Add Staff Button */}
            {!showForm && (
              <button
                onClick={() => {
                  setShowForm(true)
                  setEditingId(null)
                  setFormData({
                    work_hours: getDefaultWorkHours(),
                    commission_percent: undefined,
                    tip_percent: undefined
                  })
                }}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl transition-colors"
              >
                + Add Staff Member
              </button>
            )}

            {/* Staff Form */}
            {showForm && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
                <h2 className="text-lg font-bold text-gray-800">{editingId ? 'Edit Staff' : 'New Staff Member'}</h2>

                {/* Basic Info */}
                <div className="grid grid-cols-2 gap-4">
                  <input
                    type="text"
                    placeholder="First Name"
                    value={formData.first_name || ''}
                    onChange={e => setFormData(prev => ({ ...prev, first_name: e.target.value }))}
                    className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Last Name"
                    value={formData.last_name || ''}
                    onChange={e => setFormData(prev => ({ ...prev, last_name: e.target.value }))}
                    className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  />
                  <select
                    value={formData.role || 'groomer'}
                    onChange={e => setFormData(prev => ({ ...prev, role: e.target.value }))}
                    className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  >
                    
                    <option value="assistant_groomer">Assistant Groomer (AG)</option>
                    <option value="groomer">Groomer</option>
                    <option value="head_groomer">Head Groomer</option>
                    <option value="admin">Admin / Owner</option>
                  </select>
                </div>

                {/* Login & Contact Info */}
                <div className="space-y-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
                  <p className="text-xs font-semibold text-blue-700">🔐 Login & Contact Info</p>
                  {!editingId ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-4">
                        <input
                          type="text"
                          placeholder="Username (for login)"
                          autoComplete="off" data-1p-ignore data-lpignore="true" data-form-type="other"
                          value={formData.username || ''}
                          onChange={e => setFormData(prev => ({ ...prev, username: e.target.value }))}
                          className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          autoComplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" spellCheck={false}
                          style={{ WebkitTextSecurity: 'disc' } as React.CSSProperties}
                          placeholder="Password"
                          value={formData.password || ''}
                          onChange={e => setFormData(prev => ({ ...prev, password: e.target.value }))}
                          className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                        />
                      </div>
                      <input
                        type="email"
                        placeholder="Email (for payroll)"
                        value={formData.email || ''}
                        onChange={e => setFormData(prev => ({ ...prev, email: e.target.value }))}
                        className="border border-gray-200 rounded-xl px-3 py-2 text-sm w-full"
                      />
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-4">
                        <input
                          type="text"
                          placeholder="Username (for login)"
                          autoComplete="off" data-1p-ignore data-lpignore="true" data-form-type="other"
                          value={formData.username || ''}
                          onChange={e => setFormData(prev => ({ ...prev, username: e.target.value }))}
                          className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          autoComplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" spellCheck={false}
                          style={{ WebkitTextSecurity: 'disc' } as React.CSSProperties}
                          placeholder={formData.password_hash ? '已設定密碼・留空不變 Password set — leave blank to keep' : '尚未設定密碼 No password yet — type one'}
                          value={formData.password || ''}
                          onChange={e => setFormData(prev => ({ ...prev, password: e.target.value }))}
                          className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                        />
                      </div>
                      <input
                        type="email"
                        placeholder="Email (for payroll)"
                        value={formData.email || ''}
                        onChange={e => setFormData(prev => ({ ...prev, email: e.target.value }))}
                        className="border border-gray-200 rounded-xl px-3 py-2 text-sm w-full"
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="tel"
                      placeholder="Phone (optional)"
                      value={formData.phone || ''}
                      onChange={e => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                      className="border border-gray-200 rounded-lg px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Address (optional)"
                      value={formData.address || ''}
                      onChange={e => setFormData(prev => ({ ...prev, address: e.target.value }))}
                      className="border border-gray-200 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {/* Admin/Owner accounts are dashboard-only logins — they don't
                    groom pets on a schedule, so pay/hours/days-off don't apply. */}
                {formData.role === 'admin' ? (
                  <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 text-xs text-gray-500">
                    Admin accounts are for dashboard access only — they don&rsquo;t need pay, work hours, or days off. They also won&rsquo;t show up as an assignable groomer/bather on appointments.
                  </div>
                ) : (
                <>
                {/* Pay Type */}
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Pay Type 薪資方式</label>
                  <div className="flex items-center gap-2 mb-2">
                    {([
                      { v: 'hourly', label: 'Hourly 時薪' },
                      { v: 'commission', label: 'Commission 抽成' },
                    ] as const).map(o => (
                      <button key={o.v} type="button"
                        onClick={() => setFormData(prev => ({ ...prev, pay_type: o.v, payTypeChosen: true }))}
                        className={`flex-1 py-2 rounded-xl text-sm font-semibold border transition-colors ${
                          effPayType(formData) === o.v ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-gray-600 border-gray-200'
                        }`}>
                        {o.label}
                      </button>
                    ))}
                  </div>
                  {effPayType(formData) !== 'commission' && (
                    <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2">
                      <span className="text-xs text-gray-400 mr-1">$</span>
                      <input
                        type="number"
                        min="0"
                        step="0.50"
                        placeholder="Hourly rate"
                        value={formData.hourly_rate ?? ''}
                        onChange={e => {
                          const val = e.target.value.trim()
                          setFormData(prev => ({
                            ...prev,
                            hourly_rate: val === '' ? undefined : parseFloat(val)
                          }))
                        }}
                        onFocus={(e) => {
                          setTimeout(() => e.currentTarget.select(), 0)
                        }}
                        className="flex-1 text-sm focus:outline-none"
                      />
                      <span className="text-xs text-gray-400 ml-1">/ hr</span>
                    </div>
                  )}
                  {effPayType(formData) !== 'commission' && editingId && (
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-semibold text-amber-800">新時薪開始日 New rate starts</span>
                        <input type="date" value={hourlyEffectiveFrom} onChange={e => setHourlyEffectiveFrom(e.target.value)}
                          className="text-xs border border-amber-200 rounded-lg px-2 py-1 bg-white" />
                        <span className="text-[10px] text-amber-700">留空 = 今天 Blank = today · 改上面的時薪再按 Save</span>
                      </div>
                      <p className="text-[10px] text-amber-700 mt-1">以前的天數維持舊時薪，新時薪只從開始日起算。 Earlier days keep the old rate.</p>
                      {(formData.hourly_rate_history?.length ?? 0) > 0 && (() => {
                        const h = (formData.hourly_rate_history || []).slice().sort((a, b) => a.effective_from.localeCompare(b.effective_from))
                        const fd = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                        return (
                          <div className="mt-2 rounded-lg border border-amber-200 bg-white divide-y divide-amber-100 text-[11px]">
                            {h.map((r, idx) => {
                              const last = idx === h.length - 1
                              const from = r.effective_from <= '2001-01-01' ? '原本 Original' : `${fd(r.effective_from)} 起 from`
                              const to = last ? '至今 now' : `到 until ${fd(new Date(new Date(h[idx + 1].effective_from + 'T12:00:00').getTime() - 86400000).toISOString().slice(0, 10))}`
                              return (
                                <div key={r.effective_from} className={`flex items-center justify-between px-2 py-1 ${last ? 'font-semibold bg-amber-50/60' : ''}`}>
                                  <span>{from} · {to}</span>
                                  <span>${Number(r.rate).toFixed(2)}/hr{r.effective_from > '2001-01-01' && (
                                    <button type="button" onClick={() => deleteHourlyRate(r.effective_from)} className="ml-2 text-red-400 hover:text-red-600 font-bold" title="Delete this rate">✕</button>
                                  )}</span>
                                </div>
                              )
                            })}
                          </div>
                        )
                      })()}
                    </div>
                  )}
                  {effPayType(formData) === 'commission' && (
                    <p className="text-xs text-gray-400">只有抽成和小費分成，沒有時薪。 Commission and tip share only — no hourly pay.</p>
                  )}
                </div>

                {effPayType(formData) !== 'hourly' && (
                <>
                {/* Commission & Tips */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1">Commission %</label>
                    <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        placeholder="Enter % (optional)"
                        value={formData.commission_percent ?? ''}
                        readOnly={!!editingId}
                        title={editingId ? '要改比例請用下面的「新增費率」 Use “Create a new pay rate” below to change this' : undefined}
                        onChange={e => {
                          const val = e.target.value.trim()
                          setFormData(prev => ({
                            ...prev,
                            commission_percent: val === '' ? undefined : parseFloat(val)
                          }))
                        }}
                        onFocus={(e) => {
                          setTimeout(() => e.currentTarget.select(), 0)
                        }}
                        className="flex-1 text-sm focus:outline-none"
                      />
                      <span className="text-xs text-gray-400 ml-1">%</span>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1">Tip %</label>
                    <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        placeholder="Enter % (optional)"
                        value={formData.tip_percent ?? ''}
                        readOnly={!!editingId}
                        title={editingId ? '要改比例請用下面的「新增費率」 Use “Create a new pay rate” below to change this' : undefined}
                        onChange={e => {
                          const val = e.target.value.trim()
                          setFormData(prev => ({
                            ...prev,
                            tip_percent: val === '' ? undefined : parseFloat(val)
                          }))
                        }}
                        onFocus={(e) => {
                          setTimeout(() => e.currentTarget.select(), 0)
                        }}
                        className="flex-1 text-sm focus:outline-none"
                      />
                      <span className="text-xs text-gray-400 ml-1">%</span>
                    </div>
                  </div>
                </div>
                {editingId && (
                  <div className="mt-2 rounded-xl bg-amber-50 border border-amber-200 p-3">
                    <p className="text-xs font-semibold text-amber-800 mb-1">📜 費率紀錄 Pay rate history</p>
                    {(() => {
                      const h = (staff.find(x => x.id === editingId)?.rate_history ?? []).slice().sort((x, y) => x.effective_from.localeCompare(y.effective_from))
                      if (!h.length) return <p className="text-[11px] text-amber-700 mt-2">📜 費率紀錄 Rate history：目前還沒有變更紀錄，所有日期都使用上面的比例。 No changes recorded yet — the % above applies to all dates.</p>
                      return (
                        <div className="mt-1">
                                                    <div className="rounded-lg bg-white border border-amber-100 divide-y divide-amber-50 text-xs">
                            {h.map((r, idx) => {
                              const last = idx === h.length - 1
                              const from = r.effective_from <= '2001-01-01' ? '原本 Original' : new Date(r.effective_from + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + ' 起 from'
                              const to = last ? '至今 now' : '到 until ' + new Date(new Date(h[idx + 1].effective_from + 'T12:00:00').getTime() - 86400000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                              return (
                                <div key={r.effective_from} className={`flex items-center justify-between px-3 py-1.5 ${last ? 'bg-amber-50/60 font-semibold' : ''}`}>
                                  <span className="text-gray-600">{from} · {to}</span>
                                  <span className="text-gray-800">Commission {r.commission_percent}% · Tip {r.tip_percent}%{last ? '  ← 目前 current' : ''}
                                    {r.effective_from > '2001-01-01' && (
                                      <button type="button" onClick={() => deleteRate(r.effective_from)} className="ml-2 text-red-400 hover:text-red-600 font-bold" title="刪除這筆費率 Delete this rate">✕</button>
                                    )}
                                  </span>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })()}
                    <div className="mt-3 pt-3 border-t border-amber-200">
                      <p className="text-xs font-semibold text-amber-800 mb-2">＋ 新增費率 Create a new pay rate</p>
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="text-[11px] text-gray-600">Commission %
                          <input type="number" min="0" max="100" step="0.5" value={newRateC} onChange={e => setNewRateC(e.target.value)}
                            className="block w-24 border border-amber-200 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none" />
                        </label>
                        <label className="text-[11px] text-gray-600">Tip %
                          <input type="number" min="0" max="100" step="0.5" value={newRateT} onChange={e => setNewRateT(e.target.value)}
                            className="block w-24 border border-amber-200 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none" />
                        </label>
                        <label className="text-[11px] text-gray-600">開始日 Starting (blank = today)
                          <input type="date" value={newRateDate} onChange={e => setNewRateDate(e.target.value)}
                            className="block border border-amber-200 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none" />
                        </label>
                        <button type="button" onClick={createNewRate} disabled={savingNewRate}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold disabled:opacity-50">
                          {savingNewRate ? '…' : '新增 Create'}
                        </button>
                      </div>
                      <p className="text-[11px] text-amber-700 mt-2">舊費率和紀錄都會保留；新費率只從開始日起算，這天以前的薪資仍用舊比例。 Old rates stay in the history; the new rate applies from its start date forward. 寫錯了？按上面那筆的 ✕ 刪除再重新新增；或用「同一個開始日」再新增一次就會覆蓋。</p>
                    </div>
                  </div>
                )}

                </>
                )}

                {/* Clock-in PIN */}
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Clock-In PIN</label>
                  <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={8}
                      placeholder="4-digit PIN for /clock kiosk"
                      autoComplete="off" data-1p-ignore data-lpignore="true" data-form-type="other"
                      value={formData.clock_pin ?? ''}
                      onChange={e => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 8)
                        setFormData(prev => ({ ...prev, clock_pin: digits }))
                      }}
                      className="flex-1 text-sm focus:outline-none tracking-widest"
                    />
                    <span className="text-[10px] text-gray-400 ml-1">unique</span>
                  </div>
                  <p className="text-[10px] text-gray-400 mt-1">Staff enters this on the <code>/clock</code> kiosk to clock in/out.</p>
                </div>

                {/* Work Hours */}
                <div>
                  <p className="text-xs font-semibold text-gray-600 mb-2">📅 Work Hours</p>
                  <div className="space-y-2">
                    {DAYS.map(day => {
                      const isClosed = closedDays.has(day)
                      return (
                        <div key={day} className={`flex items-center gap-2 p-2 rounded ${isClosed ? 'bg-red-50' : ''}`}>
                          <label className="text-xs text-gray-600 w-20">{day}</label>
                          {isClosed ? (
                            <span className="text-xs font-semibold text-red-600">🔴 Closed</span>
                          ) : (
                            <>
                              <input
                                type="time"
                                value={formData.work_hours?.[day]?.start || '09:00'}
                                onChange={e => setFormData(prev => ({
                                  ...prev,
                                  work_hours: {
                                    ...(prev.work_hours || {}),
                                    [day]: { ...(prev.work_hours?.[day] || {}), start: e.target.value }
                                  }
                                }))}
                                className="text-xs border border-gray-200 rounded-lg px-2 py-1"
                              />
                              <span className="text-xs text-gray-400">-</span>
                              <input
                                type="time"
                                value={formData.work_hours?.[day]?.end || '18:00'}
                                onChange={e => setFormData(prev => ({
                                  ...prev,
                                  work_hours: {
                                    ...(prev.work_hours || {}),
                                    [day]: { ...(prev.work_hours?.[day] || {}), end: e.target.value }
                                  }
                                }))}
                                className="text-xs border border-gray-200 rounded-lg px-2 py-1"
                              />
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Unified Schedule Calendar */}
                <div>
                  <p className="text-xs font-semibold text-gray-600 mb-3">📆 Schedule & Special Days (Click to set)</p>

                  {/* Calendar */}
                  <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                    {/* Month Navigation */}
                    <div className="flex items-center justify-between mb-3">
                      <button
                        onClick={() => {
                          if (calendarMonth === 0) {
                            setCalendarYear(calendarYear - 1)
                            setCalendarMonth(11)
                          } else {
                            setCalendarMonth(calendarMonth - 1)
                          }
                        }}
                        className="text-xs font-semibold text-sky-600 hover:bg-sky-50 px-2 py-1 rounded"
                      >
                        ←
                      </button>
                      <span className="text-sm font-bold text-gray-700">
                        {new Date(calendarYear, calendarMonth).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                      </span>
                      <button
                        onClick={() => {
                          if (calendarMonth === 11) {
                            setCalendarYear(calendarYear + 1)
                            setCalendarMonth(0)
                          } else {
                            setCalendarMonth(calendarMonth + 1)
                          }
                        }}
                        className="text-xs font-semibold text-sky-600 hover:bg-sky-50 px-2 py-1 rounded"
                      >
                        →
                      </button>
                    </div>

                    {/* Day headers */}
                    <div className="grid grid-cols-7 gap-1 mb-2">
                      {CALENDAR_DAYS.map(day => (
                        <div key={day} className="text-center text-xs font-semibold text-gray-500 py-1">
                          {day}
                        </div>
                      ))}
                    </div>

                    {/* Calendar grid */}
                    <div className="grid grid-cols-7 gap-1">
                      {getCalendarDates(calendarYear, calendarMonth).map(date => {
                        const dateStr = date.toISOString().split('T')[0]
                        const isDayOff = formData.days_off?.includes(dateStr)
                        const hasSpecialHours = formData.special_hours?.[dateStr]
                        const isCurrentMonth = date.getMonth() === calendarMonth
                        const isToday = dateStr === new Date().toISOString().split('T')[0]
                        const isPast = date < new Date() && !isToday
                        // Check if the store is closed on this day of the week
                        const dayName = DAYS[date.getDay() === 0 ? 6 : date.getDay() - 1]
                        const isStoreClosed = closedDays.has(dayName)

                        return (
                          <button
                            key={dateStr}
                            onClick={() => {
                              if (!isPast && !isStoreClosed) {
                                setSelectedSpecialHourDate(dateStr)
                              }
                            }}
                            disabled={isPast || isStoreClosed}
                            title={isStoreClosed ? 'Store Closed' : isDayOff ? 'Day Off' : hasSpecialHours ? `Special Hours: ${hasSpecialHours.start} - ${hasSpecialHours.end}` : 'Click to set'}
                            className={`text-xs py-2 rounded border transition-colors cursor-pointer hover:shadow-sm ${
                              isStoreClosed ? 'bg-gray-300 text-gray-600 border-gray-400 cursor-not-allowed font-semibold' :
                              isPast ? 'bg-gray-100 text-gray-300 cursor-not-allowed' :
                              isDayOff ? 'bg-red-500 text-white border-red-500 font-semibold' :
                              hasSpecialHours ? 'bg-orange-400 text-white border-orange-500 font-semibold' :
                              isToday ? 'bg-sky-100 text-sky-700 border-sky-300 font-semibold' :
                              isCurrentMonth ? 'bg-white text-gray-700 border-gray-200 hover:border-sky-300' :
                              'bg-gray-50 text-gray-400 border-gray-100'
                            }`}
                          >
                            {date.getDate()}
                          </button>
                        )
                      })}
                    </div>

                    {/* Legend */}
                    <div className="flex gap-4 text-xs mt-4 pt-3 border-t border-gray-200 flex-wrap">
                      <div className="flex items-center gap-1">
                        <div className="w-4 h-4 bg-sky-100 border border-sky-300 rounded"></div>
                        <span className="text-gray-600">Today</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <div className="w-4 h-4 bg-gray-300 border border-gray-400 rounded"></div>
                        <span className="text-gray-600">Store Closed</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <div className="w-4 h-4 bg-red-500 rounded"></div>
                        <span className="text-gray-600">Day Off</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <div className="w-4 h-4 bg-orange-400 rounded"></div>
                        <span className="text-gray-600">Special Hours</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <div className="w-4 h-4 bg-white border border-gray-300 rounded"></div>
                        <span className="text-gray-600">Working</span>
                      </div>
                    </div>
                  </div>

                  {/* Action Dialog - appears when date is clicked */}
                  {selectedSpecialHourDate && (() => {
                    const dateObj = new Date(selectedSpecialHourDate + 'T12:00:00')
                    const isDayOff = formData.days_off?.includes(selectedSpecialHourDate)
                    const dayName = DAYS[dateObj.getDay() === 0 ? 6 : dateObj.getDay() - 1]
                    const storeHourOpen = businessSettings[`hours_${dayName}_open`] || '09:00'
                    const storeHourClose = businessSettings[`hours_${dayName}_close`] || '18:00'

                    return (
                      <div className="mt-4 bg-white rounded-xl border border-gray-200 p-4 space-y-4">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-bold text-gray-800">
                            {dateObj.toLocaleDateString('en-US', { month: 'long', day: 'numeric', weekday: 'long' })}
                          </p>
                          <button
                            onClick={() => setSelectedSpecialHourDate(null)}
                            className="text-gray-400 hover:text-gray-600 text-xl font-bold"
                          >
                            ×
                          </button>
                        </div>

                        <div className="space-y-2">
                          {/* Option 1: Working Day */}
                          <button
                            onClick={() => {
                              setFormData(prev => ({
                                ...prev,
                                days_off: prev.days_off?.filter(d => d !== selectedSpecialHourDate) || [],
                              }))
                              setSelectedSpecialHourDate(null)
                            }}
                            className={`w-full p-3 rounded-lg border-2 transition-all text-left ${
                              !isDayOff
                                ? 'border-sky-500 bg-sky-50'
                                : 'border-gray-200 hover:border-gray-300 bg-white'
                            }`}
                          >
                            <p className="text-xs font-bold text-gray-800">✓ Working Day</p>
                            <p className="text-xs text-gray-600 mt-1">Regular schedule: {storeHourOpen} - {storeHourClose}</p>
                          </button>

                          {/* Option 2: Day Off */}
                          <button
                            onClick={() => {
                              setFormData(prev => ({
                                ...prev,
                                days_off: isDayOff
                                  ? prev.days_off?.filter(d => d !== selectedSpecialHourDate) || []
                                  : [...(prev.days_off || []), selectedSpecialHourDate].sort(),
                              }))
                              setSelectedSpecialHourDate(null)
                            }}
                            className={`w-full p-3 rounded-lg border-2 transition-all text-left ${
                              isDayOff
                                ? 'border-red-500 bg-red-50'
                                : 'border-gray-200 hover:border-gray-300 bg-white'
                            }`}
                          >
                            <p className="text-xs font-bold text-gray-800">✗ Day Off</p>
                            <p className="text-xs text-gray-600 mt-1">Not scheduled</p>
                          </button>

                          {/* Option 3: Special Hours */}
                          {!isDayOff && (
                            <>
                              <button
                                onClick={() => setSelectedSpecialHourDate(selectedSpecialHourDate + '_editing')}
                                className={`w-full p-3 rounded-lg border-2 transition-all text-left ${
                                  formData.special_hours?.[selectedSpecialHourDate]
                                    ? 'border-orange-500 bg-orange-50'
                                    : 'border-gray-200 hover:border-gray-300 bg-white'
                                }`}
                              >
                                <p className="text-xs font-bold text-gray-800">⏰ Special Hours</p>
                                {formData.special_hours?.[selectedSpecialHourDate] ? (
                                  <p className="text-xs text-gray-600 mt-1">
                                    {formData.special_hours[selectedSpecialHourDate].start} - {formData.special_hours[selectedSpecialHourDate].end}
                                  </p>
                                ) : (
                                  <p className="text-xs text-gray-600 mt-1">Set custom hours for this day</p>
                                )}
                              </button>

                              {/* Special Hours Editor */}
                              {selectedSpecialHourDate.endsWith('_editing') && (
                                <div className="p-3 bg-orange-50 rounded-lg border border-orange-200 space-y-2">
                                  <div className="grid grid-cols-2 gap-2">
                                    <div>
                                      <label className="text-xs font-semibold text-gray-600">Start Time</label>
                                      <input
                                        type="time"
                                        value={formData.special_hours?.[selectedSpecialHourDate.replace('_editing', '')]?.start || '09:00'}
                                        onChange={e => setFormData(prev => ({
                                          ...prev,
                                          special_hours: {
                                            ...(prev.special_hours || {}),
                                            [selectedSpecialHourDate.replace('_editing', '')]: {
                                              ...(prev.special_hours?.[selectedSpecialHourDate.replace('_editing', '')] || {}),
                                              start: e.target.value
                                            }
                                          }
                                        }))}
                                        className="w-full text-xs border border-gray-200 rounded px-2 py-1"
                                      />
                                    </div>
                                    <div>
                                      <label className="text-xs font-semibold text-gray-600">End Time</label>
                                      <input
                                        type="time"
                                        value={formData.special_hours?.[selectedSpecialHourDate.replace('_editing', '')]?.end || '18:00'}
                                        onChange={e => setFormData(prev => ({
                                          ...prev,
                                          special_hours: {
                                            ...(prev.special_hours || {}),
                                            [selectedSpecialHourDate.replace('_editing', '')]: {
                                              ...(prev.special_hours?.[selectedSpecialHourDate.replace('_editing', '')] || {}),
                                              end: e.target.value
                                            }
                                          }
                                        }))}
                                        className="w-full text-xs border border-gray-200 rounded px-2 py-1"
                                      />
                                    </div>
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        <button
                          onClick={() => setSelectedSpecialHourDate(null)}
                          className="w-full px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-lg transition-colors"
                        >
                          Done
                        </button>
                      </div>
                    )
                  })()}

                  {/* Summary View */}
                  {formData.days_off?.length ? (
                    <div className="mt-4 bg-red-50 border border-red-200 rounded-lg p-3">
                      <p className="text-xs font-semibold text-red-700 mb-2">📍 Days Off ({formData.days_off.length}):</p>
                      <div className="flex flex-wrap gap-2">
                        {formData.days_off.map(date => (
                          <span key={date} className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded font-medium">
                            {new Date(date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {formData.special_hours && Object.keys(formData.special_hours).length > 0 ? (
                    <div className="mt-4 bg-orange-50 border border-orange-200 rounded-lg p-3">
                      <p className="text-xs font-semibold text-orange-700 mb-2">⏰ Special Hours ({Object.keys(formData.special_hours).length}):</p>
                      <div className="space-y-1">
                        {Object.entries(formData.special_hours).sort().map(([date, hours]) => (
                          <div key={date} className="flex items-center justify-between text-xs bg-orange-100 text-orange-700 px-2 py-1 rounded font-medium">
                            <span>{new Date(date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                            <span>{hours.start} - {hours.end}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
                </>
                )}

                {/* Permissions */}
                <div>
                  <p className="text-xs font-semibold text-gray-600 mb-2">🔐 Permissions</p>
                  <div className="grid grid-cols-2 gap-2">
                    {PERMISSION_OPTIONS.map(perm => (
                      <label key={perm.key} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.permissions?.[perm.key] ?? false}
                          onChange={() => togglePermission(perm.key)}
                          className="w-4 h-4 rounded border-gray-300"
                        />
                        <span className="text-xs text-gray-700">{perm.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Dashboard tab access — only meaningful for Admin/Owner accounts,
                    which are the only role that logs into /admin/desk & /admin/mobile. */}
                {formData.role === 'admin' && (
                  <div className="p-3 bg-amber-50 rounded-lg border border-amber-200">
                    <label className="flex items-center gap-2 cursor-pointer mb-2">
                      <input
                        type="checkbox"
                        checked={tabRestrictionEnabled}
                        onChange={toggleTabRestriction}
                        className="w-4 h-4 rounded border-gray-300"
                      />
                      <span className="text-xs font-semibold text-amber-800">
                        Restrict this admin to specific dashboard tabs
                      </span>
                    </label>
                    {!tabRestrictionEnabled ? (
                      <p className="text-xs text-amber-700 pl-6">Full access to every tab (default).</p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 pl-6">
                        {DASHBOARD_TABS.map(t => (
                          <label key={t.key} className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allowedTabs.includes(t.key)}
                              onChange={() => toggleTabAccess(t.key)}
                              className="w-4 h-4 rounded border-gray-300"
                            />
                            <span className="text-xs text-gray-700">{t.label}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Buttons */}
                <div className="flex gap-2">
                  <button
                    onClick={handleSave}
                    disabled={savingButton === 'staff'}
                    className="flex-1 px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:bg-sky-500 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-75"
                  >
                    {savingButton === 'staff' ? '⏳ Saving...' : savingButton === 'staff_done' ? '✅ Done!' : 'Save'}
                  </button>
                  <button
                    onClick={() => { setShowForm(false); setFormData({}) }}
                    disabled={savingButton === 'staff'}
                    className="flex-1 px-4 py-2 border border-gray-200 text-gray-600 text-sm font-semibold rounded-xl hover:bg-gray-50 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Staff List */}
            {!showForm && (
              <div className="space-y-2">
                {loading ? (
                  <p className="text-gray-400">Loading staff...</p>
                ) : staff.length === 0 ? (
                  <p className="text-gray-400">No staff members yet</p>
                ) : (
                  staff.map(member => {
                    const isExpanded = expandedStaffId === member.id
                    const displayName = member.first_name || member.last_name
                      ? `${member.first_name || ''} ${member.last_name || ''}`.trim()
                      : member.name
                    const decodedPassword = member.password_hash
                      ? Buffer.from(member.password_hash, 'base64').toString('utf-8')
                      : null

                    return (
                      <div key={member.id} className={`rounded-2xl border overflow-hidden ${member.is_active ? 'bg-white border-gray-200' : 'bg-gray-50 border-gray-200 opacity-60'}`}>
                        {/* Collapsed row — click to expand */}
                        <div
                          className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors"
                          onClick={() => setExpandedStaffId(isExpanded ? null : member.id)}
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-sm text-gray-400">{isExpanded ? '▲' : '▼'}</span>
                            <div>
                              <p className="font-semibold text-gray-800">{displayName}{!member.is_active && <span className="ml-2 text-[10px] font-bold uppercase tracking-wide bg-gray-200 text-gray-600 px-2 py-0.5 rounded-full">Inactive 停用</span>}</p>
                              <p className="text-xs text-gray-400 capitalize">{member.role.replace('_', ' ')}</p>
                            </div>
                          </div>
                          <div className="flex gap-2" onClick={e => e.stopPropagation()}>
                            <button onClick={() => handleToggleActive(member)}
                              disabled={savingButton === 'active_' + member.id}
                              title={member.is_active ? 'Turn off (keeps their info)' : 'Turn back on'}
                              className={`text-xs font-semibold px-3 py-1 rounded-lg disabled:opacity-50 ${member.is_active ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100' : 'text-gray-600 bg-gray-200 hover:bg-gray-300'}`}>
                              {savingButton === 'active_' + member.id ? '⏳...' : member.is_active ? '● Active' : '○ Off'}
                            </button>
                            <button onClick={() => handleEdit(member)}
                              className="text-xs font-semibold text-sky-600 hover:bg-sky-100 px-3 py-1 rounded-lg">
                              ✏️ Edit
                            </button>
                            <button onClick={() => handleDelete(member.id)}
                              disabled={savingButton === 'delete_' + member.id}
                              className="text-xs font-semibold text-red-600 hover:bg-red-100 px-3 py-1 rounded-lg disabled:opacity-50">
                              {savingButton === 'delete_' + member.id ? '⏳...' : '🗑️'}
                            </button>
                          </div>
                        </div>

                        {/* Expanded details */}
                        {isExpanded && (
                          <div className="border-t border-gray-100 p-4 space-y-3">
                            {/* Login Info */}
                            <div className="bg-blue-50 p-3 rounded-lg border border-blue-200">
                              <p className="text-xs font-bold text-blue-900 mb-2">🔐 Login Info</p>
                              <div className="grid grid-cols-2 gap-2 text-xs">
                                <div>
                                  <span className="text-gray-600 font-semibold">Username:</span>
                                  <p className="text-gray-800 font-mono">{member.username || '-'}</p>
                                </div>
                                <div>
                                  <span className="text-gray-600 font-semibold">Email:</span>
                                  <p className="text-gray-800 font-mono">{member.email || '-'}</p>
                                </div>
                                <div className="col-span-2">
                                  <span className="text-gray-600 font-semibold">Password:</span>
                                  <div className="flex items-center gap-2 mt-0.5">
                                    <p className="text-gray-800 font-mono">
                                      {decodedPassword
                                        ? showPasswordFor === member.id ? decodedPassword : '••••••••'
                                        : '-'}
                                    </p>
                                    {decodedPassword && (
                                      <button
                                        onClick={() => setShowPasswordFor(showPasswordFor === member.id ? null : member.id)}
                                        className="text-xs text-blue-500 hover:text-blue-700">
                                        {showPasswordFor === member.id ? 'Hide' : 'Show'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Contact Info */}
                            <div className="bg-amber-50 p-3 rounded-lg border border-amber-200">
                              <p className="text-xs font-bold text-amber-900 mb-2">📞 Contact Info</p>
                              <div className="grid grid-cols-2 gap-2 text-xs">
                                <div>
                                  <span className="text-gray-600 font-semibold">Phone:</span>
                                  <p className="text-gray-800">{member.phone || '-'}</p>
                                </div>
                                <div>
                                  <span className="text-gray-600 font-semibold">Address:</span>
                                  <p className="text-gray-800">{member.address || '-'}</p>
                                </div>
                              </div>
                            </div>

                            {/* Earnings */}
                            <div className="bg-emerald-50 p-3 rounded-lg border border-emerald-200">
                              <p className="text-xs font-bold text-emerald-900 mb-2">💰 Earnings</p>
                              <div className="grid grid-cols-3 gap-2 text-xs">
                                <div>
                                  <span className="text-gray-600 font-semibold">Pay:</span>
                                  <p className="text-gray-800">
                                    {effPayType(member) === 'commission'
                                      ? 'Commission only'
                                      : (member.pay_type === 'salary'
                                        ? `$${(member.hourly_rate ?? 0).toLocaleString()}/yr`
                                        : `$${member.hourly_rate ?? 0}/hr`)
                                    }
                                  </p>
                                </div>
                                <div>
                                  <span className="text-gray-600 font-semibold">Commission:</span>
                                  <p className="text-gray-800">{effPayType(member) === 'hourly' ? '—' : `${member.commission_percent}%`}</p>
                                </div>
                                <div>
                                  <span className="text-gray-600 font-semibold">Tips:</span>
                                  <p className="text-gray-800">{effPayType(member) === 'hourly' ? '—' : `${member.tip_percent}%`}</p>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            )}
          </div>
        )}


        {activeTab === 'business' && (
          <div className="space-y-6">
            {/* Store Hours Section */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6">
              <h2 className="text-lg font-bold text-gray-800 mb-4">🕐 Store Hours</h2>
              <div className="space-y-3">
                {DAYS.map(day => {
                  const isClosed = closedDays.has(day)
                  return (
                    <div key={day} className={`flex items-center gap-3 p-3 rounded-lg transition-colors ${isClosed ? 'bg-red-50' : 'bg-white'}`}>
                      <label className="text-sm font-semibold text-gray-600 w-24">{day}</label>
                      <input
                        type="checkbox"
                        checked={isClosed}
                        onChange={e => {
                          const newClosed = new Set(closedDays)
                          if (e.target.checked) {
                            newClosed.add(day)
                            setBusinessSettings(prev => {
                              const updated = { ...prev }
                              delete updated[`hours_${day}_open`]
                              delete updated[`hours_${day}_close`]
                              return updated
                            })
                          } else {
                            newClosed.delete(day)
                            // Add default times when opening day
                            setBusinessSettings(prev => ({
                              ...prev,
                              [`hours_${day}_open`]: prev[`hours_${day}_open`] || '09:00',
                              [`hours_${day}_close`]: prev[`hours_${day}_close`] || '18:00'
                            }))
                          }
                          setClosedDays(newClosed)
                        }}
                        className="w-5 h-5 rounded border-gray-300"
                      />
                      <span className="text-xs font-semibold text-gray-600 w-12">{isClosed ? '🔴 Closed' : '🟢 Open'}</span>

                      {!isClosed && (
                        <>
                          <input
                            type="time"
                            placeholder="Open"
                            value={businessSettings[`hours_${day}_open`] || '09:00'}
                            onChange={e => setBusinessSettings(prev => ({ ...prev, [`hours_${day}_open`]: e.target.value }))}
                            className="text-sm border border-gray-200 rounded-lg px-2 py-1"
                          />
                          <span className="text-gray-400">-</span>
                          <input
                            type="time"
                            placeholder="Close"
                            value={businessSettings[`hours_${day}_close`] || '18:00'}
                            onChange={e => setBusinessSettings(prev => ({ ...prev, [`hours_${day}_close`]: e.target.value }))}
                            className="text-sm border border-gray-200 rounded-lg px-2 py-1"
                          />
                        </>
                      )}
                    </div>
                  )
                })}
                {/* Appointment time slot interval */}
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <p className="text-sm font-semibold text-gray-700 mb-2">⏱ Booking Time Slot Interval</p>
                  <p className="text-xs text-gray-400 mb-3">How far apart appointment slots appear on the booking page</p>
                  <div className="flex gap-2">
                    {([15, 30, 45] as const).map(iv => (
                      <button
                        key={iv}
                        onClick={() => setSlotInterval(iv)}
                        className={`flex-1 py-2 rounded-xl text-sm font-semibold border-2 transition-colors ${
                          slotInterval === iv
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-gray-600 border-gray-200 hover:border-sky-300'
                        }`}
                      >
                        {iv} min
                      </button>
                    ))}
                  </div>
                </div>

                {/* Blocked Hours */}
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <p className="text-sm font-semibold text-gray-700">🚫 Blocked Time Periods</p>
                      <p className="text-xs text-gray-400 mt-0.5">No bookings during these hours (e.g. lunch break). Applied every open day.</p>
                    </div>
                    <button
                      onClick={() => setBlockedHours(prev => [...prev, { start: '12:00', end: '13:00' }])}
                      className="text-xs bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1"
                    >
                      + Add Block
                    </button>
                  </div>
                  {/* DB status — shows what's actually saved */}
                  {businessSettings['blocked_hours'] && (
                    <p className="text-xs text-gray-400 mb-2">
                      💾 DB: {(() => {
                        try {
                          const bh = JSON.parse(businessSettings['blocked_hours'])
                          if (!Array.isArray(bh) || bh.length === 0) return 'empty'
                          return bh.map((b: {start:string;end:string}) => `${b.start}–${b.end}`).join(', ')
                        } catch { return 'invalid' }
                      })()}
                    </p>
                  )}
                  {blockedHours.length === 0 ? (
                    <p className="text-xs text-gray-400 italic py-2">No blocked periods. All hours within open/close times are bookable.</p>
                  ) : (
                    <div className="space-y-2">
                      {blockedHours.map((block, idx) => (
                        <div key={idx} className="flex items-center gap-2 bg-orange-50 border border-orange-100 rounded-xl px-3 py-2">
                          <span className="text-xs font-semibold text-orange-600 w-16 shrink-0">Block {idx + 1}</span>
                          <input
                            type="time"
                            value={block.start}
                            onChange={e => {
                              const updated = [...blockedHours]
                              updated[idx] = { ...updated[idx], start: e.target.value }
                              setBlockedHours(updated)
                            }}
                            className="text-sm border border-orange-200 rounded-lg px-2 py-1 bg-white"
                          />
                          <span className="text-gray-400 text-sm">to</span>
                          <input
                            type="time"
                            value={block.end}
                            onChange={e => {
                              const updated = [...blockedHours]
                              updated[idx] = { ...updated[idx], end: e.target.value }
                              setBlockedHours(updated)
                            }}
                            className="text-sm border border-orange-200 rounded-lg px-2 py-1 bg-white"
                          />
                          <span className="text-xs text-gray-400 ml-1">
                            {(() => {
                              const [sh, sm] = block.start.split(':').map(Number)
                              const [eh, em] = block.end.split(':').map(Number)
                              const diff = (eh * 60 + em) - (sh * 60 + sm)
                              return diff > 0 ? `${diff} min` : ''
                            })()}
                          </span>
                          <button
                            onClick={() => setBlockedHours(prev => prev.filter((_, i) => i !== idx))}
                            className="ml-auto text-orange-300 hover:text-rose-500 text-lg leading-none"
                          >×</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Special Open Days -- one-off exceptions, e.g. opening a single Saturday
                    without changing the regular weekly schedule for every other Saturday */}
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <p className="text-sm font-semibold text-gray-700">📅 Special Open Days</p>
                      <p className="text-xs text-gray-400 mt-0.5">Open the store on one specific date even though that weekday is normally closed above. Doesn&apos;t change your regular weekly hours.</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mb-2">
                    <input
                      type="date"
                      value={newSpecialOpenDate}
                      onChange={e => setNewSpecialOpenDate(e.target.value)}
                      className="text-sm border border-gray-200 rounded-lg px-2 py-1.5"
                    />
                    <button
                      onClick={addSpecialOpenDate}
                      disabled={!newSpecialOpenDate || savingSpecialOpenDates}
                      className="text-xs bg-sky-100 hover:bg-sky-200 text-sky-700 font-semibold px-3 py-1.5 rounded-lg disabled:opacity-50"
                    >
                      {savingSpecialOpenDates ? 'Saving...' : '+ Add'}
                    </button>
                  </div>

                  {/* Optional: pick who's working that date right here, instead of a separate
                      trip to Recent Confirmed. Purely optional -- leaving no groomer checked
                      just opens the date, same as before. */}
                  {staff.filter(s => s.is_active && s.role === 'groomer').length > 0 && (
                    <div className="mb-3 pl-1">
                      <p className="text-xs text-gray-500 mb-1.5">Who&apos;s working that day? (optional -- you can also set this later in Recent Confirmed)</p>
                      <div className="flex flex-wrap items-center gap-2">
                        {staff.filter(s => s.is_active && s.role === 'groomer').map(g => {
                          const selected = newSpecialOpenGroomerIds.includes(g.id)
                          return (
                            <button
                              key={g.id}
                              onClick={() => toggleNewSpecialOpenGroomer(g.id)}
                              className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${selected ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-gray-600 border-gray-200 hover:border-sky-300'}`}
                            >
                              {selected ? '✓ ' : ''}{g.name}
                            </button>
                          )
                        })}
                        {newSpecialOpenGroomerIds.length > 0 && (
                          <>
                            <input
                              type="time"
                              value={newSpecialOpenStart}
                              onChange={e => setNewSpecialOpenStart(e.target.value)}
                              className="text-xs border border-gray-200 rounded-lg px-2 py-1"
                            />
                            <span className="text-gray-400 text-xs">-</span>
                            <input
                              type="time"
                              value={newSpecialOpenEnd}
                              onChange={e => setNewSpecialOpenEnd(e.target.value)}
                              className="text-xs border border-gray-200 rounded-lg px-2 py-1"
                            />
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {specialOpenDates.length === 0 ? (
                    <p className="text-xs text-gray-400 italic py-1">No one-off open dates added.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {specialOpenDates.map(date => {
                        const [y, m, d] = date.split('-').map(Number)
                        const label = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })
                        const workingGroomers = staff.filter(s => s.is_active && s.role === 'groomer' && s.special_hours?.[date])
                        return (
                          <div key={date} className="flex items-center gap-2 bg-sky-50 border border-sky-100 rounded-xl px-3 py-2">
                            <div>
                              <span className="text-xs font-semibold text-sky-700 block">{label}</span>
                              {workingGroomers.length > 0 ? (
                                <span className="text-[11px] text-sky-600">
                                  {workingGroomers.map(g => `${g.name} ${g.special_hours![date].start}-${g.special_hours![date].end}`).join(', ')}
                                </span>
                              ) : (
                                <span className="text-[11px] text-amber-600">No groomer hours set yet -- set above or in Recent Confirmed</span>
                              )}
                            </div>
                            <button
                              onClick={() => removeSpecialOpenDate(date)}
                              disabled={savingSpecialOpenDates}
                              className="ml-auto text-sky-300 hover:text-rose-500 text-lg leading-none disabled:opacity-50"
                            >×</button>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Date Booking Rules — one date: which services, and who can book them */}
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <p className="text-sm font-semibold text-gray-700">📋 Date Booking Rules 指定日期預約規則</p>
                  <p className="text-xs text-gray-400 mt-0.5 mb-2">For one date only: choose which services customers can book that day, and who can book each one. Services set to "Not offered" can't be booked that day. Dates without a rule work as usual. (The date must also be open — and groomers need hours that day.)</p>
                  <div className="flex items-center gap-2 mb-2">
                    <input type="date" value={newDateRuleDate} onChange={e => setNewDateRuleDate(e.target.value)}
                      className="text-sm border border-gray-200 rounded-lg px-3 py-1.5" />
                    <button type="button" disabled={!newDateRuleDate || dateRules.some(r => r.date === newDateRuleDate)}
                      onClick={() => { setDateRules(prev => [...prev, { date: newDateRuleDate, services: [] }].sort((a, b) => a.date.localeCompare(b.date))); setNewDateRuleDate('') }}
                      className="text-xs bg-sky-500 hover:bg-sky-600 disabled:opacity-40 text-white font-semibold px-3 py-1.5 rounded-lg">
                      + Add date
                    </button>
                  </div>
                  {dateRules.length === 0 ? (
                    <p className="text-xs text-gray-400 italic py-1">No date rules.</p>
                  ) : (
                    <div className="space-y-2">
                      {dateRules.map(rule => {
                        const [y, m, d] = rule.date.split('-').map(Number)
                        const label = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })
                        const groomerNames = Array.from(new Set(staff.filter(st => st.role === 'groomer' && st.is_active).map(st => (st.name || '').trim().split(/\s+/)[0]).filter(Boolean)))
                        return (
                          <div key={rule.date} className="bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
                            <div className="flex items-center mb-1.5">
                              <span className="text-xs font-semibold text-amber-800">{label}</span>
                              <button type="button" onClick={() => setDateRules(prev => prev.filter(r => r.date !== rule.date))}
                                className="ml-auto text-amber-300 hover:text-rose-500 text-lg leading-none">×</button>
                            </div>
                            <div className="space-y-1">
                              {services.filter(sv => sv.category !== 'addon').map(sv => {
                                const e = rule.services.find(x => x.id === sv.id)
                                const val = !e ? '' : e.who === 'groomer' ? `groomer:${e.groomer || ''}` : e.who
                                return (
                                  <div key={sv.id} className="flex items-center gap-2">
                                    <span className="text-xs text-gray-600 flex-1 truncate">{sv.name}</span>
                                    <select value={val} onChange={ev => setDateRuleService(rule.date, sv.id, ev.target.value)}
                                      className={`text-xs border rounded-lg px-2 py-1 bg-white ${val ? 'border-sky-300 text-sky-700 font-semibold' : 'border-gray-200 text-gray-400'}`}>
                                      <option value="">Not offered 不開放</option>
                                      <option value="all">Everyone 所有客人</option>
                                      <option value="returning">Returning only 僅老客人</option>
                                      {groomerNames.map(n => (
                                        <option key={n} value={`groomer:${n}`}>{n}'s returning clients 僅{n}的老客人</option>
                                      ))}
                                    </select>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                  <button type="button" onClick={() => saveDateRules(dateRules)} disabled={savingDateRules}
                    className="mt-3 text-xs bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white font-semibold px-3 py-1.5 rounded-lg">
                    {savingDateRules ? 'Saving…' : dateRulesSaved ? '✓ Saved' : 'Save date rules'}
                  </button>
                </div>

                {/* Only when a groomer is in — reads that groomer's schedule (days off / hours) */}
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <p className="text-sm font-semibold text-gray-700">👩‍🎨 Only When This Groomer Is In</p>
                  <p className="text-xs text-gray-400 mt-0.5 mb-2">Uses the groomer's schedule (Staff → work hours, days off, special hours) — no dates to type. On days she is not working here, the selected services are closed on the booking page (e.g. Puppy First Groom only when Wylie is in).</p>
                  <select value={staffGate.staff} onChange={e => setStaffGate(prev => ({ ...prev, staff: e.target.value }))}
                    className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 bg-white">
                    <option value="">Off (no rule)</option>
                    {Array.from(new Set(staff.filter(m => m.role === 'groomer').map(m => (m.name || '').trim().split(/\s+/)[0]).filter(Boolean))).map(n => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                  {staffGate.staff && (
                    <div className="mt-3">
                      <p className="text-xs text-gray-500 font-medium mb-1.5">Services only when {staffGate.staff} is in</p>
                      <div className="flex flex-wrap gap-1.5">
                        {services.filter(sv => sv.category !== 'addon').map(sv => {
                          const on = staffGate.services.includes(sv.id)
                          return (
                            <button key={sv.id} type="button"
                              onClick={() => setStaffGate(prev => ({ ...prev, services: on ? prev.services.filter(x => x !== sv.id) : [...prev.services, sv.id] }))}
                              className={`text-xs font-semibold px-3 py-1.5 rounded-lg border ${on ? 'bg-pink-500 border-pink-500 text-white' : 'bg-white border-gray-200 text-gray-500 hover:border-pink-300'}`}>
                              {sv.name}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                  <button type="button" onClick={saveStaffGate} disabled={savingStaffGate}
                    className="mt-3 text-xs bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white font-semibold px-3 py-1.5 rounded-lg">
                    {savingStaffGate ? 'Saving…' : 'Save this rule'}
                  </button>
                </div>

                {/* Closed Dates — holidays / days off */}
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <p className="text-sm font-semibold text-gray-700">⛔ Closed Dates</p>
                  <p className="text-xs text-gray-400 mt-0.5 mb-2">Closed on a specific date (e.g. Christmas Day). Customers can't book it. Saved right away — no need to press Save Store Hours.</p>
                  <div className="flex flex-wrap gap-2 mb-2">
                    <input type="date" value={newClosedDate} onChange={e => setNewClosedDate(e.target.value)}
                      className="text-sm border border-gray-200 rounded-lg px-2 py-1.5 bg-white" />
                    <input type="text" value={newClosedReason} onChange={e => setNewClosedReason(e.target.value)} placeholder="Reason (e.g. Christmas Day)"
                      className="flex-1 min-w-[140px] text-sm border border-gray-200 rounded-lg px-2 py-1.5 bg-white" />
                    <button disabled={!newClosedDate}
                      onClick={async () => {
                        await fetch('/api/admin/blocked-dates', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: newClosedDate, reason: newClosedReason || null }) })
                        setNewClosedDate(''); setNewClosedReason(''); loadClosedDates()
                      }}
                      className="bg-rose-500 hover:bg-rose-600 disabled:opacity-40 text-white text-sm font-semibold px-4 py-1.5 rounded-lg">Close Date</button>
                  </div>
                  {closedDates.length === 0 ? (
                    <p className="text-xs text-gray-400 italic py-1">No closed dates.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {closedDates.map(cd => (
                        <div key={cd.date} className="flex items-center justify-between bg-rose-50 border border-rose-100 rounded-xl px-3 py-1.5">
                          <p className="text-sm text-gray-800">
                            {new Date(cd.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                            {cd.reason ? <span className="text-xs text-gray-500"> · {cd.reason}</span> : null}
                          </p>
                          <button onClick={async () => {
                            await fetch('/api/admin/blocked-dates', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: cd.date }) })
                            loadClosedDates()
                          }} className="text-xs text-rose-500 hover:text-rose-700 font-medium">Remove</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  onClick={async () => {
                    setSavingButton('storeHours')
                    try {
                      // Save all open days with their times (including defaults)
                      for (const day of DAYS) {
                        if (!closedDays.has(day)) {
                          const openTime = businessSettings[`hours_${day}_open`] || '09:00'
                          const closeTime = businessSettings[`hours_${day}_close`] || '18:00'

                          const openRes = await fetch('/api/admin/settings', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ key: `hours_${day}_open`, value: openTime })
                          })
                          if (!openRes.ok) throw new Error(`Failed to save ${day} open time`)

                          const closeRes = await fetch('/api/admin/settings', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ key: `hours_${day}_close`, value: closeTime })
                          })
                          if (!closeRes.ok) throw new Error(`Failed to save ${day} close time`)
                        }
                      }

                      // Save closed days
                      const closedDaysStr = Array.from(closedDays).join(',')
                      const closedRes = await fetch('/api/admin/settings', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ key: 'closed_days', value: closedDaysStr })
                      })
                      if (!closedRes.ok) throw new Error('Failed to save closed days')

                      // Also save open_days as numeric day indices (0=Sun,1=Mon,...6=Sat)
                      // so the /api/availability endpoint can correctly block closed days on the booking page
                      const DAY_NAME_TO_NUM: Record<string, number> = {
                        Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6
                      }
                      const openDaysNums = DAYS
                        .filter(d => !closedDays.has(d))
                        .map(d => DAY_NAME_TO_NUM[d])
                      await fetch('/api/admin/settings', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ key: 'open_days', value: JSON.stringify(openDaysNums) })
                      })

                      // Save slot interval
                      await fetch('/api/admin/settings', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ key: 'appointment_interval', value: String(slotInterval) })
                      })

                      // Save global open_time / close_time (used by slot & availability APIs)
                      // Derive from the first open day's hours
                      const fmt24to12Global = (t: string) => {
                        const [h24, m24] = t.split(':').map(Number)
                        const period = h24 >= 12 ? 'PM' : 'AM'
                        const h12 = h24 % 12 || 12
                        return `${h12}:${String(m24).padStart(2, '0')} ${period}`
                      }
                      const firstOpenDay = DAYS.find(d => !closedDays.has(d))
                      if (firstOpenDay) {
                        const globalOpen = businessSettings[`hours_${firstOpenDay}_open`] || '09:00'
                        const globalClose = businessSettings[`hours_${firstOpenDay}_close`] || '18:00'
                        await fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'open_time', value: fmt24to12Global(globalOpen) }) })
                        await fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'close_time', value: fmt24to12Global(globalClose) }) })
                      }

                      // Save blocked hours in 24h "HH:MM" format — no conversion needed,
                      // APIs now read 24h directly so there is zero format mismatch.
                      const toMins24 = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0) }
                      const fmt24label = (t: string) => {
                        const [h, m] = t.split(':').map(Number)
                        const period = h >= 12 ? 'PM' : 'AM'
                        const h12 = h % 12 || 12
                        return `${h12}:${String(m).padStart(2, '0')} ${period}`
                      }
                      const blockedForSave = blockedHours
                        .filter(b => b.start && b.end && toMins24(b.end) > toMins24(b.start))
                      // Store as 24h — simple, no conversion bugs
                      const bhValue = JSON.stringify(blockedForSave)
                      await fetch('/api/admin/settings', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ key: 'blocked_hours', value: bhValue })
                      })
                      // Update in-state so DB indicator reflects new value immediately
                      setBusinessSettings(prev => ({ ...prev, blocked_hours: bhValue }))

                      const blockSummary = blockedForSave.length > 0
                        ? `Blocked: ${blockedForSave.map(b => `${fmt24label(b.start)}–${fmt24label(b.end)}`).join(', ')}`
                        : 'No blocked periods'
                      setSavingButton('storeHours_done')
                      setTimeout(() => { setSavingButton(null); setSavingMessage(null) }, 4000)
                      setSavingMessage({ type: 'success', text: `✅ Saved! ${blockSummary}` })
                    } catch (err) {
                      setSavingButton(null)
                      setSavingMessage({ type: 'error', text: `❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}` })
                      setTimeout(() => setSavingMessage(null), 5000)
                    }
                  }}
                  disabled={savingButton === 'storeHours'}
                  className="mt-4 px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:bg-sky-500 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-75"
                >
                  {savingButton === 'storeHours' ? '⏳ Saving...' : savingButton === 'storeHours_done' ? '✅ Done!' : 'Save Store Hours'}
                </button>
              </div>
            </div>

            {/* Services & Pricing Section */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-gray-800">🛁 Services & Pricing</h2>
                <button
                  onClick={() => {
                    setEditingServiceId(null)
                    setServiceFormData({ id: `svc_${Date.now()}`, name: '', desc: '', tiers: DEFAULT_TIERS.map(t => ({...t})), usesSizeCategories: true, category: 'main' })
                  }}
                  className="px-3 py-1 text-sm bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg"
                >
                  + Add Service
                </button>
              </div>

              {/* Service Form — only shown for NEW services at the top; edit is shown inline */}
              {(serviceFormData.id && !services.find(s => s.id === serviceFormData.id)) && (
                <div className="mb-6 p-4 bg-sky-50 rounded-xl border border-sky-200 space-y-3">
                  <p className="text-sm font-bold text-gray-700">New Service</p>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="Service Name"
                      value={serviceFormData.name}
                      onChange={e => setServiceFormData(prev => ({ ...prev, name: e.target.value }))}
                      className="border border-gray-200 rounded-lg px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Short description"
                      value={serviceFormData.desc}
                      onChange={e => setServiceFormData(prev => ({ ...prev, desc: e.target.value }))}
                      className="border border-gray-200 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>

                  {/* Size Categories Toggle */}
                  <div className="bg-amber-50 p-3 rounded-lg border border-amber-200">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(serviceFormData.usesSizeCategories ?? (serviceFormData.tiers?.length ?? 0) > 1)}
                        onChange={e => setServiceFormData(prev => ({
                          ...prev,
                          usesSizeCategories: e.target.checked,
                          // If switching from no categories to categories, use tiers
                          // If switching from categories to no categories, reset tiers to single price
                          tiers: e.target.checked ? (prev.tiers.length > 1 ? prev.tiers : DEFAULT_TIERS.map(t => ({...t}))) : [{ label: 'Standard', price: prev.price || '', duration: prev.duration || '' }]
                        }))}
                        className="w-4 h-4 rounded border-gray-300"
                      />
                      <span className="text-xs font-semibold text-gray-700">📏 This service has different sizes/categories (with different prices)</span>
                    </label>
                  </div>

                  {/* Price Tiers or Single Price */}
                  <div>
                    {(serviceFormData.usesSizeCategories ?? (serviceFormData.tiers?.length ?? 0) > 1) ? (
                      <>
                        <p className="text-xs font-semibold text-gray-600 mb-2">💰 Price by Size Category (Edit size labels too!)</p>
                    <div className="space-y-2">
                      {serviceFormData.tiers.map((tier, idx) => (
                        <div key={idx} className="space-y-1 p-2 bg-white rounded border border-gray-100">
                          <div className="flex items-center gap-2">
                            <div className="flex-1">
                              <label className="text-xs text-gray-600 block mb-1">Size Category</label>
                              <input
                                type="text"
                                placeholder="e.g., Small (under 15 lbs)"
                                value={tier.label}
                                onChange={e => {
                                  const newTiers = [...serviceFormData.tiers]
                                  newTiers[idx].label = e.target.value
                                  setServiceFormData(prev => ({ ...prev, tiers: newTiers }))
                                }}
                                className="border border-gray-200 rounded-lg px-2 py-1 text-xs w-full"
                              />
                            </div>
                            {serviceFormData.tiers.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const newTiers = serviceFormData.tiers.filter((_, i) => i !== idx)
                                  setServiceFormData(prev => ({ ...prev, tiers: newTiers }))
                                }}
                                className="mt-4 text-red-400 hover:text-red-600 text-sm"
                                title="Remove this size"
                              >✕</button>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-xs text-gray-600 block mb-1">Price</label>
                              <input
                                type="text"
                                placeholder="50"
                                value={tier.price}
                                onChange={e => {
                                  const newTiers = [...serviceFormData.tiers]
                                  newTiers[idx].price = e.target.value
                                  setServiceFormData(prev => ({ ...prev, tiers: newTiers }))
                                }}
                                className="border border-gray-200 rounded-lg px-2 py-1 text-xs w-full"
                              />
                            </div>
                            <div>
                              <label className="text-xs text-gray-600 block mb-1">Duration</label>
                              <input
                                type="text"
                                placeholder="1.5h"
                                value={tier.duration}
                                onChange={e => {
                                  const newTiers = [...serviceFormData.tiers]
                                  newTiers[idx].duration = e.target.value
                                  setServiceFormData(prev => ({ ...prev, tiers: newTiers }))
                                }}
                                className="border border-gray-200 rounded-lg px-2 py-1 text-xs w-full"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setServiceFormData(prev => ({
                            ...prev,
                            tiers: [...prev.tiers, { label: '', price: '', duration: '' }]
                          }))}
                          className="mt-2 text-xs text-purple-600 hover:text-purple-800 font-semibold flex items-center gap-1"
                        >
                          ＋ Add Size
                        </button>
                      </>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs font-semibold text-gray-600 mb-2">💰 Single Price</p>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">Price</label>
                            <input
                              type="text"
                              placeholder="50"
                              value={serviceFormData.price || ''}
                              onChange={e => setServiceFormData(prev => ({ ...prev, price: e.target.value }))}
                              className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">Duration</label>
                            <input
                              type="text"
                              placeholder="1.5h"
                              value={serviceFormData.duration || ''}
                              onChange={e => setServiceFormData(prev => ({ ...prev, duration: e.target.value }))}
                              className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={async () => {
                        setSavingButton('service')
                        try {
                          const updated = editingServiceId
                            ? services.map(s => s.id === editingServiceId ? serviceFormData : s)
                            : [...services, serviceFormData]

                          const res = await fetch('/api/admin/settings', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ key: 'services', value: JSON.stringify(updated) })
                          })
                          if (!res.ok) throw new Error('Failed to save')

                          setServices(updated)
                          setEditingServiceId(null)
                          setServiceFormData({ id: '', name: '', desc: '', tiers: DEFAULT_TIERS.map(t => ({...t})), usesSizeCategories: true })
                          setSavingButton('service_done')
                          setTimeout(() => { setSavingButton(null); setSavingMessage(null) }, 2000)
                          setSavingMessage({ type: 'success', text: '✅ Service saved!' })
                        } catch (err) {
                          setSavingButton(null)
                          setSavingMessage({ type: 'error', text: `❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}` })
                          setTimeout(() => setSavingMessage(null), 5000)
                        }
                      }}
                      disabled={savingButton === 'service'}
                      className="flex-1 px-3 py-2 bg-sky-600 hover:bg-sky-700 disabled:bg-sky-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-75"
                    >
                      {savingButton === 'service' ? '⏳ Saving...' : savingButton === 'service_done' ? '✅ Done!' : 'Save Service'}
                    </button>
                    <button
                      onClick={() => {
                        setEditingServiceId(null)
                        setServiceFormData({ id: '', name: '', desc: '', tiers: DEFAULT_TIERS.map(t => ({...t})), usesSizeCategories: true })
                      }}
                      className="flex-1 px-3 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 text-xs font-semibold rounded-lg"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Services List */}
              {(() => {
                const renderServiceCard = (service: ServiceDef) => {
                    const selectedTierIdx = selectedServiceTier[service.id] ?? 0
                    const selectedTier = service.tiers[selectedTierIdx]

                    return (
                      <div key={service.id} data-service-card className="border border-gray-200 rounded-lg overflow-hidden">
                        {/* Service Header */}
                        <div className="bg-gray-50 p-4 border-b border-gray-200">
                          <div className="flex items-start justify-between">
                            <div>
                              <p className="text-sm font-bold text-gray-800">{service.name}</p>
                              <p className="text-xs text-gray-600">{service.desc}</p>
                            </div>
                            <div className="flex gap-2 items-center">
                              {/* Category toggle — Main vs Add-on */}
                              <button
                                onClick={async () => {
                                  const newCategory = inferServiceCategory(service) === 'addon' ? 'main' : 'addon'
                                  const updated = services.map(s =>
                                    s.id === service.id ? { ...s, category: newCategory } : s
                                  )
                                  await fetch('/api/admin/settings', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ key: 'services', value: JSON.stringify(updated) })
                                  })
                                  setServices(updated)
                                }}
                                className={`text-xs font-semibold px-2 py-1 rounded border ${
                                  inferServiceCategory(service) === 'addon'
                                    ? 'text-purple-600 border-purple-200 bg-purple-50'
                                    : 'text-indigo-600 border-indigo-200 bg-indigo-50'
                                }`}
                                title="Click to move to the other catalog"
                              >
                                {inferServiceCategory(service) === 'addon' ? '➕ Add-on' : '⭐ Main'}
                              </button>
                              {/* Visible toggle */}
                              <button
                                onClick={async () => {
                                  const updated = services.map(s =>
                                    s.id === service.id ? { ...s, visible: s.visible === false ? true : false } : s
                                  )
                                  await fetch('/api/admin/settings', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ key: 'services', value: JSON.stringify(updated) })
                                  })
                                  // Also update hidden_service_ids list so /api/availability filters correctly
                                  const hiddenIds = updated.filter(s => s.visible === false).map(s => s.id)
                                  await fetch('/api/admin/settings', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ key: 'hidden_service_ids', value: JSON.stringify(hiddenIds) })
                                  })
                                  setServices(updated)
                                }}
                                className={`text-xs font-semibold px-2 py-1 rounded border ${
                                  service.visible === false
                                    ? 'text-gray-400 border-gray-200 bg-gray-50'
                                    : 'text-emerald-600 border-emerald-200 bg-emerald-50'
                                }`}
                                title={service.visible === false ? 'Hidden from booking page' : 'Visible on booking page'}
                              >
                                {service.visible === false ? '🙈 Hidden' : '👁 Visible'}
                              </button>
                              {/* Skip Capacity toggle — lets walk-in quick services (Nail Trim, Top Dog, etc.)
                                  stay bookable online even when every groomer's slot looks full */}
                              <button
                                onClick={async () => {
                                  const updated = services.map(s =>
                                    s.id === service.id ? { ...s, skipCapacity: !s.skipCapacity } : s
                                  )
                                  await fetch('/api/admin/settings', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ key: 'services', value: JSON.stringify(updated) })
                                  })
                                  setServices(updated)
                                }}
                                className={`text-xs font-semibold px-2 py-1 rounded border ${
                                  service.skipCapacity
                                    ? 'text-amber-600 border-amber-200 bg-amber-50'
                                    : 'text-gray-400 border-gray-200 bg-gray-50'
                                }`}
                                title={service.skipCapacity ? 'Always bookable online, even when slots are full (walk-in quick service)' : 'Limited by groomer slot capacity like a normal grooming appointment'}
                              >
                                {service.skipCapacity ? '⚡ Walk-in Anytime' : '🕐 Slot Limited'}
                              </button>
                              <button
                                onClick={(e) => {
                                  setEditingServiceId(service.id)
                                  setServiceFormData(service)
                                  // Scroll the clicked card into view so the form is visible
                                  setTimeout(() => {
                                    const card = (e.target as HTMLElement).closest('[data-service-card]')
                                    card?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                                  }, 50)
                                }}
                                className={`text-xs font-semibold px-2 py-1 rounded transition-colors ${editingServiceId === service.id ? 'bg-sky-600 text-white' : 'text-sky-600 hover:bg-sky-100'}`}
                              >
                                ✏️ Edit
                              </button>
                              <button
                                onClick={async () => {
                                  try {
                                    const updated = services.filter(s => s.id !== service.id)
                                    const res = await fetch('/api/admin/settings', {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ key: 'services', value: JSON.stringify(updated) })
                                    })
                                    if (!res.ok) throw new Error('Failed to delete')
                                    setServices(updated)
                                    setSavingMessage({ type: 'success', text: '✅ Service deleted!' })
                                    setTimeout(() => setSavingMessage(null), 3000)
                                  } catch (err) {
                                    setSavingMessage({ type: 'error', text: `❌ Error deleting service` })
                                    setTimeout(() => setSavingMessage(null), 5000)
                                  }
                                }}
                                className="text-xs font-semibold text-red-600 hover:bg-red-100 px-2 py-1 rounded"
                              >
                                🗑️ Delete
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Inline Edit Form OR Size Selector */}
                        {editingServiceId === service.id ? (
                          /* ── INLINE EDIT FORM ── */
                          <div className="p-4 bg-sky-50 border-t border-sky-200 space-y-3">
                            <p className="text-xs font-bold text-sky-700 uppercase tracking-wide">✏️ Editing Service</p>
                            <div className="grid grid-cols-2 gap-3">
                              <input
                                type="text"
                                placeholder="Service Name"
                                value={serviceFormData.name}
                                onChange={e => setServiceFormData(prev => ({ ...prev, name: e.target.value }))}
                                className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white"
                              />
                              <input
                                type="text"
                                placeholder="Short description"
                                value={serviceFormData.desc}
                                onChange={e => setServiceFormData(prev => ({ ...prev, desc: e.target.value }))}
                                className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white"
                              />
                            </div>

                            {/* Size Categories Toggle */}
                            <div className="bg-amber-50 p-3 rounded-lg border border-amber-200">
                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={(serviceFormData.usesSizeCategories ?? (serviceFormData.tiers?.length ?? 0) > 1)}
                                  onChange={e => setServiceFormData(prev => ({
                                    ...prev,
                                    usesSizeCategories: e.target.checked,
                                    tiers: e.target.checked ? (prev.tiers.length > 1 ? prev.tiers : DEFAULT_TIERS.map(t => ({...t}))) : [{ label: 'Standard', price: prev.price || '', duration: prev.duration || '' }]
                                  }))}
                                  className="w-4 h-4 rounded border-gray-300"
                                />
                                <span className="text-xs font-semibold text-gray-700">📏 Different sizes/categories (different prices)</span>
                              </label>
                            </div>

                            {/* Price Tiers or Single Price */}
                            <div>
                              {(serviceFormData.usesSizeCategories ?? (serviceFormData.tiers?.length ?? 0) > 1) ? (
                                <>
                                  <p className="text-xs font-semibold text-gray-600 mb-2">💰 Price by Size Category</p>
                                  <div className="space-y-2">
                                    {serviceFormData.tiers.map((tier, idx) => (
                                      <div key={idx} className="space-y-1 p-2 bg-white rounded border border-gray-100">
                                        <div className="flex items-center gap-2">
                                          <div className="flex-1">
                                            <label className="text-xs text-gray-600 block mb-1">Size Category</label>
                                            <input
                                              type="text"
                                              placeholder="e.g., Small (under 15 lbs)"
                                              value={tier.label}
                                              onChange={e => {
                                                const newTiers = [...serviceFormData.tiers]
                                                newTiers[idx].label = e.target.value
                                                setServiceFormData(prev => ({ ...prev, tiers: newTiers }))
                                              }}
                                              className="border border-gray-200 rounded-lg px-2 py-1 text-xs w-full"
                                            />
                                          </div>
                                          {serviceFormData.tiers.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const newTiers = serviceFormData.tiers.filter((_, i) => i !== idx)
                                                setServiceFormData(prev => ({ ...prev, tiers: newTiers }))
                                              }}
                                              className="mt-4 text-red-400 hover:text-red-600 text-sm"
                                              title="Remove this size"
                                            >✕</button>
                                          )}
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                          <div>
                                            <label className="text-xs text-gray-600 block mb-1">Price</label>
                                            <input
                                              type="text"
                                              placeholder="50"
                                              value={tier.price}
                                              onChange={e => {
                                                const newTiers = [...serviceFormData.tiers]
                                                newTiers[idx].price = e.target.value
                                                setServiceFormData(prev => ({ ...prev, tiers: newTiers }))
                                              }}
                                              className="border border-gray-200 rounded-lg px-2 py-1 text-xs w-full"
                                            />
                                          </div>
                                          <div>
                                            <label className="text-xs text-gray-600 block mb-1">Duration</label>
                                            <input
                                              type="text"
                                              placeholder="1.5h"
                                              value={tier.duration}
                                              onChange={e => {
                                                const newTiers = [...serviceFormData.tiers]
                                                newTiers[idx].duration = e.target.value
                                                setServiceFormData(prev => ({ ...prev, tiers: newTiers }))
                                              }}
                                              className="border border-gray-200 rounded-lg px-2 py-1 text-xs w-full"
                                            />
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setServiceFormData(prev => ({
                                      ...prev,
                                      tiers: [...prev.tiers, { label: '', price: '', duration: '' }]
                                    }))}
                                    className="mt-2 text-xs text-purple-600 hover:text-purple-800 font-semibold flex items-center gap-1"
                                  >
                                    ＋ Add Size
                                  </button>
                                </>
                              ) : (
                                <div className="space-y-3">
                                  <p className="text-xs font-semibold text-gray-600 mb-2">💰 Single Price</p>
                                  <div className="grid grid-cols-2 gap-3">
                                    <div>
                                      <label className="text-xs text-gray-600 block mb-1">Price</label>
                                      <input
                                        type="text"
                                        placeholder="50"
                                        value={serviceFormData.price || ''}
                                        onChange={e => setServiceFormData(prev => ({ ...prev, price: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="text-xs text-gray-600 block mb-1">Duration</label>
                                      <input
                                        type="text"
                                        placeholder="1.5h"
                                        value={serviceFormData.duration || ''}
                                        onChange={e => setServiceFormData(prev => ({ ...prev, duration: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs"
                                      />
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="flex gap-2">
                              <button
                                onClick={async () => {
                                  setSavingButton('service')
                                  try {
                                    const updated = services.map(s => s.id === editingServiceId ? serviceFormData : s)
                                    const res = await fetch('/api/admin/settings', {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ key: 'services', value: JSON.stringify(updated) })
                                    })
                                    if (!res.ok) throw new Error('Failed to save')
                                    setServices(updated)
                                    setEditingServiceId(null)
                                    setServiceFormData({ id: '', name: '', desc: '', tiers: DEFAULT_TIERS.map(t => ({...t})), usesSizeCategories: true })
                                    setSavingButton('service_done')
                                    setTimeout(() => { setSavingButton(null); setSavingMessage(null) }, 2000)
                                    setSavingMessage({ type: 'success', text: '✅ Service saved!' })
                                  } catch (err) {
                                    setSavingButton(null)
                                    setSavingMessage({ type: 'error', text: `❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}` })
                                    setTimeout(() => setSavingMessage(null), 5000)
                                  }
                                }}
                                disabled={savingButton === 'service'}
                                className="flex-1 px-3 py-2 bg-sky-600 hover:bg-sky-700 disabled:bg-sky-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-75"
                              >
                                {savingButton === 'service' ? '⏳ Saving...' : '💾 Save Service'}
                              </button>
                              <button
                                onClick={() => {
                                  setEditingServiceId(null)
                                  setServiceFormData({ id: '', name: '', desc: '', tiers: DEFAULT_TIERS.map(t => ({...t})), usesSizeCategories: true })
                                }}
                                className="flex-1 px-3 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 text-xs font-semibold rounded-lg"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          /* ── NORMAL SIZE SELECTOR VIEW ── */
                          <div className="p-4 space-y-3">
                            <p className="text-xs font-semibold text-gray-600">📏 Choose Size</p>
                            <div className="grid grid-cols-2 gap-2">
                              {service.tiers.map((tier, idx) => (
                                <button
                                  key={idx}
                                  onClick={() => setSelectedServiceTier(prev => ({ ...prev, [service.id]: idx }))}
                                  className={`p-2 rounded-lg border-2 text-xs font-semibold transition-colors ${
                                    selectedTierIdx === idx
                                      ? 'border-sky-500 bg-sky-50 text-sky-700'
                                      : 'border-gray-200 bg-white text-gray-700 hover:border-sky-300'
                                  }`}
                                >
                                  {tier.label}
                                </button>
                              ))}
                            </div>

                            {/* Prefilled Pricing */}
                            {selectedTier && (
                              <div className="mt-4 p-3 bg-sky-50 rounded-lg border border-sky-200 space-y-2">
                                <div className="grid grid-cols-2 gap-3">
                                  <div>
                                    <label className="text-xs font-semibold text-gray-600 block mb-1">Price</label>
                                    <div className="flex items-center">
                                      <span className="text-xs text-gray-600 mr-1">$</span>
                                      <input
                                        type="text"
                                        value={selectedTier.price || service.price || ''}
                                        readOnly
                                        className="flex-1 text-xs border border-gray-300 rounded px-2 py-1 bg-white text-gray-700"
                                      />
                                    </div>
                                  </div>
                                  <div>
                                    <label className="text-xs font-semibold text-gray-600 block mb-1">Duration</label>
                                    <input
                                      type="text"
                                      value={selectedTier.duration || service.duration || ''}
                                      readOnly
                                      className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white text-gray-700"
                                    />
                                  </div>
                                </div>
                                <p className="text-xs text-gray-500 italic">Click ✏️ Edit above to change pricing</p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                }
                return (
                  <>
                    <div className="mb-6">
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Main Services</p>
                      <div className="space-y-4">
                        {services.filter(s => inferServiceCategory(s) === 'main').length === 0
                          ? <p className="text-sm text-gray-500">No main services yet.</p>
                          : services.filter(s => inferServiceCategory(s) === 'main').map(renderServiceCard)}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Add-on Services</p>
                      <div className="space-y-4">
                        {services.filter(s => inferServiceCategory(s) === 'addon').length === 0
                          ? <p className="text-sm text-gray-500">No add-on services yet.</p>
                          : services.filter(s => inferServiceCategory(s) === 'addon').map(renderServiceCard)}
                      </div>
                    </div>
                  </>
                )
              })()}
            </div>

            {/* Business Info Section */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6">
              <h2 className="text-lg font-bold text-gray-800 mb-4">📞 Business Information</h2>
              <div className="space-y-3">
                <div>
                  <label className="text-sm font-semibold text-gray-600 block mb-1">Business Phone</label>
                  <input
                    type="tel"
                    placeholder="(555) 123-4567"
                    value={businessSettings['phone'] || ''}
                    onChange={e => setBusinessSettings(prev => ({ ...prev, phone: e.target.value }))}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold text-gray-600 block mb-1">Business Email</label>
                  <input
                    type="email"
                    placeholder="business@example.com"
                    value={businessSettings['email'] || ''}
                    onChange={e => setBusinessSettings(prev => ({ ...prev, email: e.target.value }))}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold text-gray-600 block mb-1">Address</label>
                  <input
                    type="text"
                    placeholder="123 Main St, City, State 12345"
                    value={businessSettings['address'] || ''}
                    onChange={e => setBusinessSettings(prev => ({ ...prev, address: e.target.value }))}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  />
                </div>
                <button
                  onClick={async () => {
                    setSavingButton('businessInfo')
                    try {
                      // Save each field individually (allows partial saves and clearing fields)
                      const fieldsToSave = [
                        { key: 'phone', value: businessSettings['phone'] || '' },
                        { key: 'email', value: businessSettings['email'] || '' },
                        { key: 'address', value: businessSettings['address'] || '' }
                      ]

                      for (const field of fieldsToSave) {
                        const res = await fetch('/api/admin/settings', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ key: field.key, value: field.value })
                        })
                        if (!res.ok) {
                          const errorData = await res.json()
                          throw new Error(errorData.error || `Failed to save ${field.key}`)
                        }
                      }
                      setSavingButton('businessInfo_done')
                      setTimeout(() => { setSavingButton(null); setSavingMessage(null) }, 2000)
                      setSavingMessage({ type: 'success', text: '✅ Business info saved!' })
                    } catch (err) {
                      setSavingButton(null)
                      setSavingMessage({ type: 'error', text: `❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}` })
                      setTimeout(() => setSavingMessage(null), 5000)
                    }
                  }}
                  disabled={savingButton === 'businessInfo'}
                  className="mt-4 px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:bg-sky-500 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-75"
                >
                  {savingButton === 'businessInfo' ? '⏳ Saving...' : savingButton === 'businessInfo_done' ? '✅ Done!' : 'Save Business Info'}
                </button>
              </div>
            </div>

          </div>
        )}

        {activeTab === 'announcements' && (
          <div className="space-y-6 max-w-2xl">
            {/* Test Send Section — verify the message on one phone before blasting the full list */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6">
              <h2 className="text-lg font-bold text-gray-800 mb-1">🧪 Test Send</h2>
              <p className="text-sm text-gray-500 mb-4">
                Send the message below to a single phone number first — your own cell, for example — so you can see
                exactly what clients will receive before sending the real announcement.
              </p>
              <div className="flex items-center gap-3">
                <input
                  type="tel"
                  value={testPhone}
                  onChange={e => { setTestPhone(e.target.value); setTestResult(null) }}
                  placeholder="(626) 555-0100"
                  className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-48"
                />
                <button
                  disabled={!broadcastMessage.trim() || testPhone.replace(/\D/g, '').length !== 10 || testSending}
                  onClick={async () => {
                    setTestSending(true)
                    setTestResult(null)
                    try {
                      const res = await fetch('/api/admin/broadcast', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ message: broadcastMessage, testPhone, tagId: selectedTagId || undefined, minDaysSinceVisit: minDaysSinceVisit || undefined }),
                      })
                      const data = await res.json()
                      if (!res.ok) throw new Error(data.error || 'Failed to send test')
                      setTestResult({ ok: true, text: `✅ Test text sent to ${testPhone}` })
                    } catch (err) {
                      setTestResult({ ok: false, text: `❌ ${err instanceof Error ? err.message : 'Failed to send test'}` })
                    } finally {
                      setTestSending(false)
                    }
                  }}
                  className="bg-gray-700 hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold px-4 py-2 rounded-lg text-sm transition-colors whitespace-nowrap"
                >
                  {testSending ? 'Sending…' : 'Send Test'}
                </button>
              </div>
              {testResult && (
                <p className={`text-sm mt-3 ${testResult.ok ? 'text-gray-600' : 'text-red-600'}`}>{testResult.text}</p>
              )}
              {!broadcastMessage.trim() && (
                <p className="text-xs text-gray-400 mt-3">Write your message below first, then send a test here.</p>
              )}
            </div>

            {/* Send Announcement Section — one-off text blast to every SMS-opted-in client */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6">
              <h2 className="text-lg font-bold text-gray-800 mb-1">📢 Send Announcement</h2>
              <p className="text-sm text-gray-500 mb-4">
                Send a one-time text to every client who has opted in to SMS — for promos, grand-opening specials, etc.
                This is separate from the automatic appointment texts above.
              </p>
              <label className="text-xs font-semibold text-gray-500 block mb-1">Send to</label>
              <select
                value={selectedTagId}
                onChange={e => { setSelectedTagId(e.target.value); setBroadcastResult(null) }}
                className="border border-gray-200 rounded-lg px-3 py-2 text-sm mb-3 w-full max-w-xs"
              >
                <option value="">All Clients (opted in to SMS)</option>
                {announceTags.map(t => (
                  <option key={t.id} value={t.id}>Clients tagged "{t.name}"</option>
                ))}
              </select>
              <label className="text-xs font-semibold text-gray-500 block mb-1">Last visit 上次來店</label>
              <select
                value={minDaysSinceVisit}
                onChange={e => { setMinDaysSinceVisit(Number(e.target.value)); setBroadcastResult(null) }}
                className="border border-gray-200 rounded-lg px-3 py-2 text-sm mb-1 w-full max-w-xs"
              >
                <option value={0}>Any time 不限</option>
                <option value={28}>4+ weeks ago 超過 4 週沒來</option>
                <option value={42}>6+ weeks ago 超過 6 週沒來</option>
                <option value={63}>9+ weeks ago 超過 9 週沒來</option>
                <option value={90}>3+ months ago 超過 3 個月沒來</option>
              </select>
              {minDaysSinceVisit > 0 && (
                <p className="text-xs text-gray-400 mb-3">Clients who already have an upcoming appointment, or have never completed a visit, are left out. 已有預約或從未完成過預約的客人不會收到。</p>
              )}
              {minDaysSinceVisit === 0 && <div className="mb-3" />}
              <textarea
                value={broadcastMessage}
                onChange={e => { setBroadcastMessage(e.target.value); setBroadcastResult(null); setTestResult(null) }}
                placeholder="Type the message clients will receive..."
                rows={4}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm mb-1"
              />
              <p className="text-xs text-gray-400 mb-1">{broadcastMessage.length} characters{broadcastMessage.length > 320 ? ' — long messages may send as multiple SMS segments' : ''}</p>
              <p className="text-xs text-gray-400 mb-3">
                Tip: type <code className="bg-gray-100 px-1 rounded">{'{name}'}</code> for the client's first name and{' '}
                <code className="bg-gray-100 px-1 rounded">{'{pet}'}</code> for their dog's name. 可用 {'{name}'} 帶入主人名字、{'{pet}'} 帶入狗狗名字。 "Reply STOP to opt out." is added automatically. 系統會自動加上退訂說明。
              </p>
              {/\{(name|pet)\}/i.test(broadcastMessage) && broadcastRecipients[0] && (
                <div className="bg-sky-50 border border-sky-100 rounded-lg p-3 mb-3">
                  <p className="text-xs font-semibold text-sky-700 mb-1">Preview for {broadcastRecipients[0].name || broadcastRecipients[0].phone} 預覽</p>
                  <p className="text-sm text-gray-700 whitespace-pre-wrap">
                    {(() => {
                      const t = broadcastMessage
                        .replace(/\{name\}/gi, broadcastRecipients[0].firstName || 'there')
                        .replace(/\{pet\}/gi, broadcastRecipients[0].pets || 'your pup')
                        .trim()
                      return /\bSTOP\b/i.test(t) ? t : `${t}\nReply STOP to opt out.`
                    })()}
                  </p>
                </div>
              )}
              {broadcastRecipients.length > 0 && (
                <div className="mb-3">
                  <button
                    type="button"
                    onClick={() => setShowBroadcastRecipients(v => !v)}
                    className="text-xs font-semibold text-sky-600 hover:underline"
                  >
                    {showBroadcastRecipients ? '▾ Hide' : '▸ Show'} who will receive it ({broadcastRecipients.length}) 查看名單
                  </button>
                  {showBroadcastRecipients && (
                    <div className="mt-2 max-h-64 overflow-y-auto border border-gray-100 rounded-lg">
                      <table className="w-full text-xs">
                        <thead className="bg-gray-50 text-gray-500 sticky top-0">
                          <tr><th className="text-left px-2 py-1">Client</th><th className="text-left px-2 py-1">Pet</th><th className="text-left px-2 py-1">Last visit</th></tr>
                        </thead>
                        <tbody>
                          {broadcastRecipients.map(r => (
                            <tr key={r.phone} className="border-t border-gray-100">
                              <td className="px-2 py-1">{r.name || r.phone}</td>
                              <td className="px-2 py-1">{r.pets || '—'}</td>
                              <td className="px-2 py-1">{r.lastVisit ? `${r.lastVisit} (${r.daysSinceVisit}d)` : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
              <div className="flex items-center gap-3">
                <button
                  disabled={!broadcastMessage.trim() || broadcastSending || broadcastCountLoading || !broadcastRecipientCount}
                  onClick={async () => {
                    const count = broadcastRecipientCount ?? 0
                    const tagLabel = selectedTagId ? `tagged "${announceTags.find(t => t.id === selectedTagId)?.name ?? ''}"` : ''
                    const visitLabel = minDaysSinceVisit > 0 ? `last visit ${minDaysSinceVisit}+ days ago` : ''
                    const audienceLabel = [tagLabel, visitLabel].filter(Boolean).join(', ') || 'all opted-in clients'
                    const ok = confirm(`This will send this text message to ${count} clients (${audienceLabel}). This cannot be undone. Send now?`)
                    if (!ok) return
                    setBroadcastSending(true)
                    setBroadcastResult(null)
                    try {
                      const res = await fetch('/api/admin/broadcast', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          message: broadcastMessage,
                          tagId: selectedTagId || undefined,
                          tagName: selectedTagId ? announceTags.find(t => t.id === selectedTagId)?.name : undefined,
                          minDaysSinceVisit: minDaysSinceVisit || undefined,
                          audienceLabel: selectedTagId || minDaysSinceVisit > 0 ? audienceLabel : undefined,
                        }),
                      })
                      const data = await res.json()
                      if (!res.ok) throw new Error(data.error || 'Failed to send')
                      setBroadcastResult({ sent: data.sent, failed: data.failed, total: data.total })
                      fetch('/api/admin/broadcast/history')
                        .then(r => r.json())
                        .then(d => { if (Array.isArray(d.history)) setBroadcastHistory(d.history) })
                        .catch(() => {})
                    } catch (err) {
                      setSavingMessage({ type: 'error', text: `❌ ${err instanceof Error ? err.message : 'Failed to send announcement'}` })
                      setTimeout(() => setSavingMessage(null), 4000)
                    } finally {
                      setBroadcastSending(false)
                    }
                  }}
                  className="bg-sky-500 hover:bg-sky-600 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold px-4 py-2 rounded-lg text-sm transition-colors"
                >
                  {broadcastSending
                    ? 'Sending…'
                    : broadcastCountLoading
                      ? 'Loading recipient count…'
                      : `Send to ${broadcastRecipientCount ?? '…'} Client${broadcastRecipientCount === 1 ? '' : 's'}`}
                </button>
                {broadcastResult && (
                  <p className="text-sm text-gray-600">
                    ✅ Sent to {broadcastResult.sent} of {broadcastResult.total}
                    {broadcastResult.failed > 0 ? ` (${broadcastResult.failed} failed — check SMS Log)` : ''}
                  </p>
                )}
              </div>
            </div>

            {/* History Section — every announcement actually sent (not test sends), newest first */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6">
              <h2 className="text-lg font-bold text-gray-800 mb-1">🕐 History</h2>
              <p className="text-sm text-gray-500 mb-4">Past announcements you've sent, with when they went out and who received them.</p>
              {broadcastHistory.length === 0 ? (
                <p className="text-sm text-gray-400">No announcements sent yet.</p>
              ) : (
                <div className="space-y-3">
                  {broadcastHistory.map(h => (
                    <div key={h.id} className="border border-gray-100 rounded-lg p-3">
                      <div className="flex items-center justify-between gap-3 mb-1">
                        <p className="text-xs font-semibold text-gray-500">
                          {new Date(h.sent_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
                        </p>
                        <p className="text-xs text-gray-400 whitespace-nowrap">
                          {h.tag_name ? (/^(tagged |last visit)/i.test(h.tag_name) ? h.tag_name : `Tagged "${h.tag_name}"`) : 'All Clients'} · ✅ {h.sent_count}/{h.total_count}
                          {h.failed_count > 0 ? ` · ${h.failed_count} failed` : ''}
                        </p>
                      </div>
                      <p className="text-sm text-gray-700 whitespace-pre-wrap">{h.message}</p>
                      {Array.isArray(h.recipients) && h.recipients.length > 0 && (
                        <div className="mt-2">
                          <button
                            type="button"
                            onClick={() => setOpenHistoryId(id => (id === h.id ? null : h.id))}
                            className="text-xs font-semibold text-sky-600 hover:underline"
                          >
                            {openHistoryId === h.id ? '▾ Hide' : '▸ Show'} recipients ({h.recipients.length}) 查看收件名單
                          </button>
                          {openHistoryId === h.id && (
                            <div className="mt-2 max-h-64 overflow-y-auto border border-gray-100 rounded-lg">
                              <table className="w-full text-xs">
                                <thead className="bg-gray-50 text-gray-500 sticky top-0">
                                  <tr><th className="text-left px-2 py-1">Client</th><th className="text-left px-2 py-1">Pet</th><th className="text-left px-2 py-1">Phone</th><th className="text-left px-2 py-1"></th></tr>
                                </thead>
                                <tbody>
                                  {h.recipients.map(r => (
                                    <tr key={r.phone} className="border-t border-gray-100">
                                      <td className="px-2 py-1">{r.name || '—'}</td>
                                      <td className="px-2 py-1">{r.pets || '—'}</td>
                                      <td className="px-2 py-1">{r.phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3')}</td>
                                      <td className="px-2 py-1">{r.ok ? '✅' : '❌ failed'}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'account' && (
          <div className="max-w-md">
            <div className="bg-white rounded-2xl border border-gray-200 p-6">
              <div className="mb-5">
                <h3 className="font-bold text-gray-800 text-lg">🔑 My Account</h3>
                <p className="text-xs text-gray-500 mt-1">Update your login username and password.</p>
              </div>

              <div className="space-y-4">
                {/* Username */}
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Username</label>
                  <input
                    type="text"
                    value={accountForm.username}
                    onChange={e => setAccountForm(prev => ({ ...prev, username: e.target.value }))}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300"
                    placeholder="Your login username"
                  />
                </div>

                {/* Divider */}
                <div className="border-t border-gray-100 pt-4">
                  <p className="text-xs font-semibold text-gray-600 mb-3">Change Password <span className="text-gray-400 font-normal">(leave blank to keep current)</span></p>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">New password</label>
                      <input
                        type="password"
                        value={accountForm.newPassword}
                        onChange={e => setAccountForm(prev => ({ ...prev, newPassword: e.target.value }))}
                        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300"
                        placeholder="New password"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">Confirm new password</label>
                      <input
                        type="password"
                        value={accountForm.confirmPassword}
                        onChange={e => setAccountForm(prev => ({ ...prev, confirmPassword: e.target.value }))}
                        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300"
                        placeholder="Confirm new password"
                      />
                    </div>
                  </div>
                </div>

                {/* Status message */}
                {accountMsg && (
                  <div className={`rounded-xl px-4 py-3 text-sm font-medium ${
                    accountMsg.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}>
                    {accountMsg.text}
                  </div>
                )}

                {/* Save button */}
                <button
                  disabled={savingAccount}
                  onClick={async () => {
                    // Validate
                    if (!accountForm.username.trim()) {
                      setAccountMsg({ type: 'error', text: 'Username cannot be empty.' })
                      return
                    }
                    const changingPassword = !!(accountForm.newPassword || accountForm.confirmPassword)
                    if (changingPassword) {
                      if (!accountForm.newPassword) {
                        setAccountMsg({ type: 'error', text: 'New password cannot be empty.' })
                        return
                      }
                      if (accountForm.newPassword !== accountForm.confirmPassword) {
                        setAccountMsg({ type: 'error', text: 'Passwords do not match.' })
                        return
                      }
                    }

                    setSavingAccount(true)
                    setAccountMsg(null)
                    try {
                      const auth = JSON.parse(readAuthRaw('admin') || '{}')
                      const staffId = auth?.staff_id || auth?.id
                      if (!staffId) throw new Error('Not logged in')

                      // Save updates
                      const body: Record<string, string> = { username: accountForm.username.trim() }
                      if (changingPassword) body.password = accountForm.newPassword

                      const res = await fetch(`/api/admin/staff/${staffId}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(body),
                      })
                      const data = await res.json()
                      if (!res.ok) throw new Error(data.error || 'Failed to save')

                      // Update localStorage so username reflects new value
                      const updatedAuth = { ...auth, username: accountForm.username.trim() }
                      saveAuth(updatedAuth)

                      setAccountMsg({ type: 'success', text: '✅ Account updated successfully!' })
                      setAccountForm(prev => ({ ...prev, newPassword: '', confirmPassword: '' }))
                      setTimeout(() => setAccountMsg(null), 5000)
                    } catch (err) {
                      setAccountMsg({ type: 'error', text: `❌ ${err instanceof Error ? err.message : 'Something went wrong'}` })
                    } finally {
                      setSavingAccount(false)
                    }
                  }}
                  className="w-full bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-xl transition-colors"
                >
                  {savingAccount ? '⏳ Saving…' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'coupons' && (
          <div className="max-w-2xl space-y-6">
            {/* Header */}
            <div>
              <h3 className="font-bold text-gray-800 text-lg">🎟️ Discount Coupons</h3>
              <p className="text-xs text-gray-500 mt-1">Create discount coupons that groomers can apply at checkout. Supports percentage or fixed dollar discounts.</p>
            </div>

            {/* Feedback message */}
            {couponMsg && (
              <div className={`p-3 rounded-xl text-sm font-semibold ${couponMsg.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-600 border border-red-200'}`}>
                {couponMsg.text}
              </div>
            )}

            {/* Create / Edit form */}
            <div className="bg-sky-50 border border-sky-100 rounded-2xl p-5 space-y-4">
              <p className="text-xs font-bold uppercase tracking-widest text-sky-700">{editingCouponId ? 'Edit Coupon' : 'New Coupon'}</p>

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-gray-600 mb-1 block">Coupon name *</label>
                  <input
                    placeholder="e.g. First Time Customer"
                    value={couponForm.name}
                    onChange={e => setCouponForm(p => ({ ...p, name: e.target.value }))}
                    className="w-full border border-sky-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 mb-1 block">Short code (optional)</label>
                  <input
                    placeholder="e.g. FIRST20"
                    value={couponForm.code}
                    onChange={e => setCouponForm(p => ({ ...p, code: e.target.value.toUpperCase() }))}
                    className="w-full border border-sky-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300 uppercase"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 mb-1 block">Discount type *</label>
                  <select
                    value={couponForm.discount_type}
                    onChange={e => setCouponForm(p => ({ ...p, discount_type: e.target.value as 'percent' | 'fixed' }))}
                    className="w-full border border-sky-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="fixed">Fixed amount ($)</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-gray-600 mb-1 block">
                    Discount value * {couponForm.discount_type === 'percent' ? '(e.g. 20 = 20% off)' : '(e.g. 10 = $10 off)'}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-bold">
                      {couponForm.discount_type === 'percent' ? '%' : '$'}
                    </span>
                    <input
                      type="number" min="0" max={couponForm.discount_type === 'percent' ? '100' : undefined} step="0.01"
                      placeholder={couponForm.discount_type === 'percent' ? '20' : '10'}
                      value={couponForm.discount_value}
                      onChange={e => setCouponForm(p => ({ ...p, discount_value: e.target.value }))}
                      className="w-full border border-sky-200 rounded-xl pl-8 pr-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer select-none mb-3">
                <input type="checkbox" checked={couponForm.first_visit_only}
                  onChange={e => setCouponForm(p => ({ ...p, first_visit_only: e.target.checked }))}
                  className="w-4 h-4 accent-pink-500" />
                <span className="text-sm text-gray-700">🎉 First visit only <span className="text-gray-400">— blocks this code for returning customers</span></span>
              </label>

              <div className="mb-1">
                <label className="text-xs font-semibold text-gray-600 mb-1 block">Who absorbs this discount? *</label>
                <div className="grid grid-cols-3 gap-2">
                  {DISCOUNT_BEARER_OPTIONS.map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setCouponForm(p => ({ ...p, discount_bearer: opt.value }))}
                      title={opt.hint}
                      className={`text-xs font-semibold py-2 px-2 rounded-xl border transition-colors ${couponForm.discount_bearer === opt.value ? 'bg-sky-500 border-sky-500 text-white' : 'bg-white border-sky-200 text-gray-600 hover:bg-sky-50'}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-400 mt-1">{DISCOUNT_BEARER_OPTIONS.find(o => o.value === couponForm.discount_bearer)?.hint}</p>
              </div>

              <div className="flex gap-2">
                <button
                  disabled={savingCoupon || !couponForm.name || !couponForm.discount_value}
                  onClick={async () => {
                    if (!couponForm.name || !couponForm.discount_value) return
                    setSavingCoupon(true)
                    setCouponMsg(null)
                    try {
                      const method = editingCouponId ? 'PATCH' : 'POST'
                      const body = editingCouponId
                        ? { id: editingCouponId, ...couponForm, discount_value: couponForm.discount_value }
                        : couponForm
                      const res = await fetch('/api/admin/coupons', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
                      const data = await res.json()
                      if (data.error) throw new Error(data.error)
                      setCouponMsg({ type: 'success', text: editingCouponId ? '✓ Coupon updated!' : '✓ Coupon created!' })
                      setCouponForm({ name: '', code: '', discount_type: 'percent', discount_value: '', first_visit_only: false, discount_bearer: 'store' })
                      setEditingCouponId(null)
                      await loadCoupons()
                    } catch (e: unknown) {
                      setCouponMsg({ type: 'error', text: (e instanceof Error ? e.message : 'Failed to save coupon') })
                    } finally {
                      setSavingCoupon(false)
                    }
                  }}
                  className="flex-1 py-2.5 bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition-colors"
                >
                  {savingCoupon ? '⏳ Saving…' : editingCouponId ? '💾 Update Coupon' : '+ Create Coupon'}
                </button>
                {editingCouponId && (
                  <button
                    onClick={() => { setEditingCouponId(null); setCouponForm({ name: '', code: '', discount_type: 'percent', discount_value: '', first_visit_only: false, discount_bearer: 'store' }) }}
                    className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-600 text-sm font-semibold rounded-xl transition-colors"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>

            {/* Coupons list */}
            <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
              {coupons.length === 0 ? (
                <div className="p-8 text-center text-gray-400 text-sm">No coupons yet — create one above</div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {coupons.map(c => (
                    <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                      {/* Active toggle */}
                      <button
                        onClick={async () => {
                          await fetch('/api/admin/coupons', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: c.id, active: !c.active }) })
                          setCoupons(prev => prev.map(x => x.id === c.id ? { ...x, active: !c.active } : x))
                        }}
                        className={`relative w-10 h-6 rounded-full transition-colors flex-shrink-0 ${c.active ? 'bg-emerald-400' : 'bg-gray-200'}`}
                        title={c.active ? 'Active — click to deactivate' : 'Inactive — click to activate'}
                      >
                        <span className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${c.active ? 'translate-x-5' : 'translate-x-1'}`} />
                      </button>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-gray-800 text-sm">{c.name}</span>
                          {c.code && (
                            <span className="text-xs bg-sky-100 text-sky-700 px-2 py-0.5 rounded-full font-mono font-bold">{c.code}</span>
                          )}
                          <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${c.active ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>
                            {c.active ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5">
                          {c.discount_type === 'percent' ? `${c.discount_value}% off` : `$${c.discount_value} off`}
                          {' · '}
                          {DISCOUNT_BEARER_OPTIONS.find(o => o.value === (c.discount_bearer || 'store'))?.label}
                        </p>
                      </div>

                      {/* Actions */}
                      <div className="flex gap-1 flex-shrink-0">
                        <button
                          onClick={() => {
                            setEditingCouponId(c.id)
                            setCouponForm({ name: c.name, code: c.code ?? '', discount_type: c.discount_type, discount_value: c.discount_value.toString(), first_visit_only: !!c.first_visit_only, discount_bearer: c.discount_bearer || 'store' })
                            setCouponMsg(null)
                            window.scrollTo({ top: 0, behavior: 'smooth' })
                          }}
                          className="text-xs px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 font-semibold rounded-lg transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          onClick={async () => {
                            if (!confirm(`Delete "${c.name}"?`)) return
                            await fetch('/api/admin/coupons', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: c.id }) })
                            setCoupons(prev => prev.filter(x => x.id !== c.id))
                          }}
                          className="text-xs px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 font-semibold rounded-lg transition-colors"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'tags' && (
          <div className="max-w-2xl bg-white rounded-2xl border border-gray-200 p-6">
            <div className="mb-4">
              <h3 className="font-bold text-gray-800 text-lg">🏷️ Pet Tags</h3>
              <p className="text-xs text-gray-500 mt-1">Create color-coded tags to categorize pets (Aggressive, Senior, Matted, VIP, etc). Use them to filter and research clients.</p>
            </div>

            <div className="bg-sky-50 border border-sky-100 rounded-xl p-4 mb-5 space-y-3">
              <p className="text-xs font-semibold text-sky-700">New tag</p>
              <input
                placeholder="Tag name (e.g. Aggressive, Senior)"
                value={newTagName}
                onChange={e => setNewTagName(e.target.value)}
                className="w-full border border-sky-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300"
              />
              <div>
                <p className="text-xs text-gray-500 mb-1.5">Color</p>
                <div className="flex flex-wrap gap-2">
                  {['sky','rose','amber','violet','emerald','teal','pink','gray','indigo','orange'].map(c => {
                    const swatch: Record<string,string> = {
                      sky:'bg-sky-500', rose:'bg-rose-500', amber:'bg-amber-500', violet:'bg-violet-500',
                      emerald:'bg-emerald-500', teal:'bg-teal-500', pink:'bg-pink-500', gray:'bg-gray-500',
                      indigo:'bg-indigo-500', orange:'bg-orange-500',
                    }
                    return (
                      <button key={c} type="button" onClick={() => setNewTagColor(c)}
                        className={`w-8 h-8 rounded-full ${swatch[c]} ${newTagColor === c ? 'ring-2 ring-offset-2 ring-sky-600' : ''}`}
                        title={c} />
                    )
                  })}
                </div>
              </div>
              <button
                disabled={savingTag || !newTagName.trim()}
                onClick={async () => {
                  setSavingTag(true)
                  try {
                    const res = await fetch('/api/admin/tags', {
                      method: 'POST', headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ name: newTagName.trim(), color: newTagColor }),
                    })
                    const data = await res.json()
                    if (data.tag) {
                      setTags(prev => [...prev, data.tag].sort((a,b) => a.name.localeCompare(b.name)))
                      setNewTagName(''); setNewTagColor('sky')
                    } else if (data.error) { alert(data.error) }
                  } finally { setSavingTag(false) }
                }}
                className="w-full bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-semibold py-2 rounded-lg">
                {savingTag ? 'Adding…' : '+ Add Tag'}
              </button>
            </div>

            <div>
              <p className="text-xs font-semibold text-gray-700 mb-2">Existing tags ({tags.length})</p>
              {tags.length === 0
                ? <p className="text-sm text-gray-400 italic">No tags yet. Create your first one above.</p>
                : <div className="flex flex-wrap gap-2">
                    {tags.map(tag => (
                      <div key={tag.id} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm font-medium ${tagClasses(tag.color)}`}>
                        <span>{tag.name}</span>
                        <button
                          onClick={async () => {
                            if (!confirm(`Delete tag "${tag.name}"? It will be removed from all pets.`)) return
                            await fetch('/api/admin/tags', {
                              method: 'DELETE', headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ id: tag.id }),
                            })
                            setTags(prev => prev.filter(t => t.id !== tag.id))
                          }}
                          className="hover:bg-black/10 rounded-full w-4 h-4 flex items-center justify-center text-xs">✕</button>
                      </div>
                    ))}
                  </div>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
