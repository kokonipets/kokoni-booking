'use client'

import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { TagPill, TagPicker, tagClasses, type Tag as PetTag } from '@/lib/tags'
import ChatSidebarLink from '@/components/ChatSidebarLink'
import ChatIconButton from '@/components/ChatIconButton'
import RetailSell from '@/components/RetailSell'
import { readAuthRaw, clearAuth } from '@/lib/authStorage'
import { commissionableAmount, ratesOn, rateSegments, rateChangeLabel, shortMD, type RateSegment, helperCut, stackedCoupons, restoreCoupons, promoCouponFor, type RateHistoryRow } from '@/lib/commission'
import { sameStaff, canonicalStaffName } from '@/lib/staff-name'
import BirthdayPicker from '@/components/BirthdayPicker'
import HourlyWeeklyPayroll, { type HourlyConfirmArgs } from '@/components/HourlyWeeklyPayroll'
import PayrollHistory from '@/components/PayrollHistory'
import RecallList from '@/components/RecallList'
import { OwnerSmsLanguage, RecallPanel, SexPicker, sexFrame, type PetSettings } from '@/components/PetRecall'
import { apptsForPet, fmtMoney, recallInfo } from '@/lib/recall'
import { hourlyPeriodPay, hourlyRateOn } from '@/lib/hourlyPay'
import { staffWorksOn } from '@/lib/bookable-date'


// ── Types ──────────────────────────────────────────────────────────────────
type StaffMember = {
  id: string
  name: string
  first_name?: string | null
  last_name?: string | null
  role: string
  username?: string | null
  is_active: boolean
  commission_percent: number
  tip_percent: number
  rate_history?: RateHistoryRow[]
  days_off?: string[]
  work_hours?: Record<string, { start: string; end: string }> | null
  special_hours?: Record<string, { start: string; end: string }> | null
  created_at: string
}

type ServiceDef = {
  id: string
  name: string
  desc: string
  price: string
  duration?: string
  tiers?: { label: string; price: string; duration: string }[]
  visible?: boolean   // true = shown to customers; false = admin-only
  category?: 'main' | 'addon'   // 'main' = base grooming style, 'addon' = extra add-on service
}

// Older saved services predate the category field. Infer it so existing data
// keeps working: base styles have "Starting from $" baked into their name
// (or are one of the three original built-in ids); everything else is an add-on.
function inferServiceCategory(s: { id: string; name?: string; category?: 'main' | 'addon' }): 'main' | 'addon' {
  if (s.category === 'main' || s.category === 'addon') return s.category
  if (s.id === 'simply_cute' || s.id === 'bath_brush' || s.id === 'asian_fusion') return 'main'
  if (/starting from/i.test(s.name ?? '')) return 'main'
  return 'addon'
}

type NoteEntry = {
  id: string
  text: string
  notes_english?: string | null
  notes_chinese?: string | null
  author: string
  created_at: string
  price?: string
  is_addon?: boolean
}

type Appointment = {
  helper_groomer?: string | null
  helper_pay_type?: string | null
  helper_flat_amount?: number | string | null
  helper_commission_percent?: number | string | null
  helper_tip_percent?: number | string | null
  helper_status?: string | null
  id: string
  client_phone: string
  pet_id?: string | null
  service: string
  appointment_date: string
  appointment_time: string
  notes: string | null
  notes_chinese: string | null
  notes_english: string | null
  notes_author: string | null
  notes_updated_at: string | null
  notes_list: NoteEntry[] | null
  status: string
  created_at: string
  confirmed_at: string | null
  assigned_groomer: string | null
  assigned_bather: string | null
  payment_amount: string | null
  payment_method: string | null
  payment_status: string | null
  size_tier?: string | null
  tip_amount: string | null
  extra_tip_amount?: string | null
  extra_tip_method?: string | null
  grooming_status: string | null
  grooming_status_updated_at: string | null
  grooming_started_at: string | null
  grooming_finished_at: string | null
  owner_notified_at: string | null
  checked_out_at: string | null
  checked_in_at: string | null
  groomer_confirmed: boolean | null
  health_check: any | null
  health_check_completed_at: string | null
  grooming_quality: any | null
  grooming_quality_completed_at: string | null
  clients: { name: string; phone: string; email: string | null; sms_consent?: boolean | null } | null
  pets: { id?: string; name: string; breed: string | null; weight: string | null; vaccine_status: string; vaccine_expiry?: string | null; photo_url: string | null } | null
  is_new_client?: boolean
  // Links this appointment to sibling appointments for other dogs from the same
  // client booked together at (roughly) the same time — see supabase/migrations/
  // 20260910_add_group_id_to_appointments.sql. Null for an ordinary single-pet booking.
  group_id?: string | null
}

type ClientRecord = {
  name: string
  phone: string
  email: string | null
  address?: string | null
  created_at: string
  sms_consent?: boolean | null
  sms_consent_at?: string | null
  review_opt_out?: boolean | null
  sms_language?: string | null
  recall_sms_enabled?: boolean | null
  pets: { id: string; name: string; breed: string | null; weight: string | null; vaccine_status: string; vaccine_expiry: string | null; photo_url: string | null; birthday?: string | null; sex?: 'male' | 'female' | null; bath_weeks?: number | null; groom_weeks?: number | null; recall_paused?: boolean | null; booking_note?: string | null; tags?: { id: string; name: string; color: string }[] }[]
  appointments: { id: string; appointment_date: string; appointment_time: string; service: string; status: string; pet_id: string | null; assigned_groomer: string | null; assigned_bather: string | null; payment_amount: string | null; payment_method: string | null; tip_amount?: string | null; created_at?: string | null; confirmed_at?: string | null; checked_in_at?: string | null; grooming_started_at?: string | null; grooming_finished_at?: string | null; checked_out_at?: string | null; notes?: string | null; notes_english?: string | null; notes_chinese?: string | null; notes_list?: { id: string; text: string; author: string; created_at: string; notes_english?: string | null; notes_chinese?: string | null; is_addon?: boolean }[] | null; health_check?: any | null; grooming_quality?: any | null; health_check_completed_at?: string | null; grooming_quality_completed_at?: string | null }[]
  authorized_pickups: { id: string; name: string; relationship: string | null }[]
}

// ── Constants ──────────────────────────────────────────────────────────────
const SERVICE_LABELS: Record<string, string> = {
  simply_cute: 'Simply Cute',
  bath_brush: 'Bath & Brush',
  asian_fusion: 'Asian Fusion Style',
}

// ── Dog breed autocomplete ──────────────────────────────────────────────────
const DOG_BREEDS = [
  'Affenpinscher','Afghan Hound','Airedale Terrier','Akita','Alaskan Malamute',
  'American Bulldog','American Eskimo Dog','American Foxhound','American Pit Bull Terrier',
  'American Staffordshire Terrier','Australian Cattle Dog','Australian Shepherd',
  'Australian Terrier','Basenji','Basset Hound','Beagle','Bearded Collie',
  'Belgian Malinois','Bernese Mountain Dog','Bichon Frise','Bloodhound','Border Collie',
  'Border Terrier','Boston Terrier','Boxer','Brittany','Brussels Griffon','Bull Terrier',
  'Bulldog','Bullmastiff','Cairn Terrier','Cavalier King Charles Spaniel','Chihuahua',
  'Chinese Crested','Chinese Shar-Pei','Chow Chow','Cockapoo','Cocker Spaniel',
  'Collie','Corgi','Dachshund','Dalmatian','Doberman Pinscher','Doodle',
  'English Setter','English Springer Spaniel','French Bulldog','German Shepherd',
  'German Shorthaired Pointer','Golden Retriever','Goldendoodle','Great Dane',
  'Great Pyrenees','Greyhound','Havanese','Irish Setter','Irish Wolfhound',
  'Italian Greyhound','Jack Russell Terrier','Japanese Chin','Labradoodle',
  'Labrador Retriever','Lhasa Apso','Maltese','Maltipoo','Mastiff',
  'Miniature Pinscher','Miniature Schnauzer','Mixed Breed','Newfoundland',
  'Norfolk Terrier','Norwegian Elkhound','Old English Sheepdog','Papillon',
  'Pekingese','Pembroke Welsh Corgi','Persian','Pit Bull','Plott Hound',
  'Pointer','Pomeranian','Pomsky','Poodle','Portuguese Water Dog','Pug',
  'Rat Terrier','Rhodesian Ridgeback','Rottweiler','Saint Bernard','Samoyed',
  'Schnauzer','Scottish Terrier','Shetland Sheepdog','Shiba Inu','Shih Tzu',
  'Siberian Husky','Silky Terrier','Soft Coated Wheaten Terrier','Spinone Italiano',
  'Staffordshire Bull Terrier','Standard Schnauzer','Toy Fox Terrier','Toy Poodle',
  'Vizsla','Weimaraner','Welsh Corgi','West Highland White Terrier','Whippet',
  'Wire Fox Terrier','Wirehaired Pointing Griffon','Xoloitzcuintli',
  'Yorkshire Terrier',
]

function BreedInput({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  const suggestions = value.length >= 2
    ? DOG_BREEDS.filter(b => b.toLowerCase().includes(value.toLowerCase())).slice(0, 8)
    : []

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <div ref={ref} className="relative">
      <input
        type="text"
        value={value}
        onChange={e => { onChange(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        placeholder="Breed"
        className={className}
        autoComplete="off"
      />
      {open && suggestions.length > 0 && (
        <ul className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
          {suggestions.map(breed => (
            <li
              key={breed}
              onMouseDown={e => { e.preventDefault(); onChange(breed); setOpen(false) }}
              className="px-3 py-2 text-sm text-gray-700 hover:bg-sky-50 hover:text-sky-700 cursor-pointer"
            >
              {breed}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const STATUS_COLORS: Record<string, string> = {
  pending:     'bg-amber-100 text-amber-700',
  confirmed:   'bg-emerald-100 text-emerald-700',
  in_progress: 'bg-sky-100 text-sky-700',
  completed:   'bg-gray-100 text-gray-500',
  cancelled:   'bg-red-100 text-red-600',
}

const GROOMING_STAGES = [
  { id: 'waiting', label: 'Checked In',       icon: '⏳', bg: 'bg-amber-50',  border: 'border-amber-300', text: 'text-amber-700',  btnBg: '#f59e0b', next: 'Start Grooming →' },
  { id: 'incare',  label: 'In Good Hands 🐾', icon: '✂️', bg: 'bg-sky-50',    border: 'border-sky-300',   text: 'text-sky-700',    btnBg: '#0ea5e9', next: 'Mark Ready →' },
  { id: 'ready',   label: 'Ready to Pick Up', icon: '🔔', bg: 'bg-green-50',  border: 'border-green-300', text: 'text-green-700',  btnBg: '#22c55e', next: 'Check Out' },
  { id: 'done',    label: 'Checked Out',      icon: '🎉', bg: 'bg-pink-50',   border: 'border-pink-300',  text: 'text-pink-700',   btnBg: '#ec4899', next: '' },
]
const GROOMING_STAGE_ORDER = GROOMING_STAGES.map(s => s.id)

function formatDate(d: string) {
  return new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

function formatDateY(d: string) {
  return new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
}

function firstName(name: string | null | undefined): string {
  if (!name) return ''
  return name.trim().split(/\s+/)[0]
}

// Parse "1:15 PM" or "13:15" or "13:15:00" into a local Date on the given date string
const SALON_TZ = 'America/Los_Angeles'

// ── Pickup wait: how long a "Ready" dog has been waiting for its owner ──────
// Front-desk reminder only (no SMS). Orange after 1 hour, red after 2 hours.
function pickupReadyAt(a: { grooming_finished_at?: string | null; grooming_status_updated_at?: string | null }) {
  return a.grooming_finished_at || a.grooming_status_updated_at || null
}
function pickupWaitMins(a: { grooming_finished_at?: string | null; grooming_status_updated_at?: string | null }, nowMs: number) {
  const at = pickupReadyAt(a)
  if (!at) return null
  return Math.max(0, Math.floor((nowMs - new Date(at).getTime()) / 60000))
}
function PickupWaitBadge({ appt, nowMs }: { appt: { grooming_finished_at?: string | null; grooming_status_updated_at?: string | null }; nowMs: number }) {
  const mins = pickupWaitMins(appt, nowMs)
  if (mins === null) return null
  const h = Math.floor(mins / 60), m = mins % 60
  const label = h > 0 ? `${h}h ${m}m` : `${m} min`
  const cls = mins >= 120
    ? 'text-white bg-red-500 border-red-600 animate-pulse'
    : mins >= 60
      ? 'text-orange-700 bg-orange-100 border-orange-300'
      : 'text-green-700 bg-green-50 border-green-200'
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-lg border ${cls}`}
      title="Time since this dog was marked Ready for pickup">
      ⏰ Waiting {label}{mins >= 60 ? ' · call owner 請聯絡主人' : ''}
    </span>
  )
}

// How many ms the given timezone is ahead of UTC at `date`.
function tzOffsetMs(tz: string, date: Date): number {
  const dtf = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const m: Record<string, string> = {}
  for (const p of dtf.formatToParts(date)) m[p.type] = p.value
  const hh = m.hour === '24' ? '00' : m.hour
  const asUTC = Date.UTC(+m.year, +m.month - 1, +m.day, +hh, +m.minute, +m.second)
  return asUTC - date.getTime()
}

// Current time in the salon's timezone, returned as a Date whose local
// getters (getFullYear/getDate/getHours/...) report Pacific wall-clock values.
// Use this instead of `new Date()` for any "what day is it at the salon?"
// logic, so admin views are correct when staff devices are in other timezones.
function salonNow(): Date {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: SALON_TZ, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date())
  const g = (t: string) => p.find(x => x.type === t)?.value ?? '00'
  const h = g('hour') === '24' ? '00' : g('hour')
  return new Date(+g('year'), +g('month') - 1, +g('day'), +h, +g('minute'), +g('second'))
}

// Parse an appointment's date + wall-clock time as a moment in the salon's
// timezone (Pacific), so "Late"/"Coming" is correct regardless of the device's
// own timezone (e.g. when the owner is traveling).
function parseApptTime(dateStr: string, timeStr: string): Date {
  const upper = timeStr.trim().toUpperCase()
  let h: number, m: number
  if (upper.includes('AM') || upper.includes('PM')) {
    const [t, period] = upper.split(' ')
    const [hStr, mStr] = t.split(':')
    h = parseInt(hStr, 10)
    m = parseInt(mStr || '0', 10)
    if (period === 'PM' && h !== 12) h += 12
    if (period === 'AM' && h === 12) h = 0
  } else {
    const [hStr, mStr] = upper.split(':')
    h = parseInt(hStr, 10)
    m = parseInt(mStr || '0', 10)
  }
  if (isNaN(h) || isNaN(m)) return new Date(`${dateStr}T00:00:00`)
  const [Y, Mo, D] = dateStr.split('-').map(Number)
  const asUTC = Date.UTC(Y, Mo - 1, D, h, m, 0)
  // Two-pass offset estimate so DST-transition days resolve correctly.
  let off = tzOffsetMs(SALON_TZ, new Date(asUTC))
  off = tzOffsetMs(SALON_TZ, new Date(asUTC - off))
  return new Date(asUTC - off)
}

function groomingDuration(startedAt: string | null | undefined, finishedAt?: string | null | undefined): string | null {
  if (!startedAt) return null
  // If grooming has finished, measure start→finish; otherwise it's still in progress (start→now).
  const end = finishedAt ? new Date(finishedAt).getTime() : Date.now()
  const mins = Math.floor((end - new Date(startedAt).getTime()) / 60000)
  if (mins < 1) return finishedAt ? 'under a minute' : 'just started'
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60), m = mins % 60
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

const AVATAR_COLORS = ['bg-sky-500','bg-violet-500','bg-emerald-500','bg-amber-500','bg-rose-500','bg-indigo-500','bg-teal-500','bg-orange-500']
function avatarColor(name: string) {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

// ── Sidebar nav items ──────────────────────────────────────────────────────
const NAV = [
  { key: 'requests',   label: 'Pending 待確認預約',         icon: '📋' },
  { key: 'staff_cal',  label: 'Recent Confirmed 近期已確認',        icon: '👥' },
  { key: 'calendar',   label: 'Calendar 行事曆',                icon: '📅' },
  { key: 'today',      label: 'Today 今日預約',                   icon: '✅' },
  { key: 'grooming',   label: 'Grooming Board 美容看板',          icon: '✂️' },
  { key: 'clients',    label: 'Pet Parents 寵物家長',             icon: '🐾' },
  { key: 'recall',     label: 'Come-Back List 回訪整理',        icon: '🔁' },
  { key: 'not_opted_in', label: 'Not Opted In 未同意簡訊',          icon: '🔕' },
  { key: 'vaccines',   label: 'Vaccines 疫苗紀錄',         icon: '💉' },
  { key: 'payroll',    label: 'Payroll 薪資',                 icon: '💵' },
  { key: 'intake',     label: 'New Client Intake 新客登記',       icon: '📝' },
  { key: 'waitlist',   label: 'Waitlist 候補名單',                icon: '⏳' },
  { key: 'cashier',    label: 'Cashier 收銀',                 icon: '💰' },
  { key: 'reviews',    label: 'SMS Reviews 簡訊評價',             icon: '⭐' },
  { key: 'reports',    label: 'Reports 報表',                 icon: '📊' },
  { key: 'deleted_noshow', label: 'Deleted & No-Shows 刪除/未到',  icon: '🗑️' },
  { key: 'blocklist',  label: 'Block List 黑名單',                icon: '🚫' },
  { key: 'settings',   label: 'Settings 設定',                icon: '⚙️' },
] as const

type TabKey = typeof NAV[number]['key']

type VaccineRecord = {
  id: string
  file_url: string | null
  signedUrl: string | null
  is_email_only: boolean
  verified: boolean
  verified_at: string | null
  submitted_at: string
  admin_notes: string | null
  pets: {
    id: string
    name: string
    breed: string | null
    weight: string | null
    photo_url: string | null
    vaccine_status: string
    vaccine_expiry: string | null
    client_phone: string
    clients: { name: string; phone: string; email: string | null; sms_consent?: boolean | null } | null
  } | null
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const TIME_OPTIONS = [
  '7:00 AM','7:15 AM','7:30 AM','7:45 AM',
  '8:00 AM','8:15 AM','8:30 AM','8:45 AM',
  '9:00 AM','9:15 AM','9:30 AM','9:45 AM',
  '10:00 AM','10:15 AM','10:30 AM','10:45 AM',
  '11:00 AM','11:15 AM','11:30 AM','11:45 AM',
  '12:00 PM','12:15 PM','12:30 PM','12:45 PM',
  '1:00 PM','1:15 PM','1:30 PM','1:45 PM',
  '2:00 PM','2:15 PM','2:30 PM','2:45 PM',
  '3:00 PM','3:15 PM','3:30 PM','3:45 PM',
  '4:00 PM','4:15 PM','4:30 PM','4:45 PM',
  '5:00 PM','5:15 PM','5:30 PM','5:45 PM',
  '6:00 PM','6:15 PM','6:30 PM','6:45 PM',
  '7:00 PM','7:15 PM','7:30 PM','7:45 PM',
  '8:00 PM',
]

// ── Main component ─────────────────────────────────────────────────────────
export default function DeskAdmin() {
  const router = useRouter()
  const [isBookMode, setIsBookMode] = useState(false)
  const [authed, setAuthed] = useState(false)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [loggedInName, setLoggedInName] = useState('Kokoni')
  // null = full access (either unrestricted, or not loaded yet). A non-null
  // array restricts the sidebar (and this admin's access) to just those tabs.
  const [allowedTabs, setAllowedTabs] = useState<string[] | null>(null)

  const [tab, setTab] = useState<TabKey>('today')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [appointments, setAppointments] = useState<Appointment[]>([])
  // Dedicated dataset for the staff calendar widget (shown in both Recent Confirmed and
  // Pending Request) — kept separate from `appointments` above, which the rest of Pending
  // Request's tables need to hold a totally different (multi-day, status-broad) query.
  const [calDayAppts, setCalDayAppts] = useState<Appointment[]>([])
  const [calDayLoading, setCalDayLoading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [pendingCount, setPendingCount] = useState<number>(0)
  const [intakeCount, setIntakeCount] = useState<number>(0) // pending requests from genuinely NEW clients
  const prevPendingCountRef = useRef<number | null>(null)
  const confirmedGroomerIdsRef = useRef<Set<string>>(new Set())
  const prevPunchesRef = useRef<Map<string, string> | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)

  // Clients
  const [clients, setClients] = useState<ClientRecord[]>([])
  const [clientsLoading, setClientsLoading] = useState(false)
  const [recallReady, setRecallReady] = useState(true) // false until 20261229_recall_settings.sql has been run
  const [clientSearch, setClientSearch] = useState('')
  const [clientTagFilter, setClientTagFilter] = useState<string[]>([])
  const [notOptedInSearch, setNotOptedInSearch] = useState('')
  const notOptedInCount = clients.filter(c => !c.sms_consent && c.phone !== '0000000000').length
  const [expandedClient, setExpandedClient] = useState<string | null>(null)
  const [expandedPetHistoryIds, setExpandedPetHistoryIds] = useState<Set<string>>(new Set())
  // Intake inline-editing state
  const [intakeEditId, setIntakeEditId] = useState<string | null>(null)
  const [intakeFirstName, setIntakeFirstName] = useState('')
  const [intakeLastName, setIntakeLastName] = useState('')
  const [intakeEmail, setIntakeEmail] = useState('')
  const [intakeBreed, setIntakeBreed] = useState('')
  const [intakeWeight, setIntakeWeight] = useState('')
  const [intakeVaccine, setIntakeVaccine] = useState('')
  const [intakeNotes, setIntakeNotes] = useState('')
  const [intakeSaving, setIntakeSaving] = useState(false)
  const [uploadingPetId, setUploadingPetId] = useState<string | null>(null)
  const [uploadDonePetId, setUploadDonePetId] = useState<string | null>(null)

  // Client editing
  const [editingClient, setEditingClient] = useState<string | null>(null)
  const [clientEditData, setClientEditData] = useState<{ firstName: string; lastName: string; phone: string; email: string; address: string } | null>(null)
  const [savingClient, setSavingClient] = useState(false)
  const [newPickupName, setNewPickupName] = useState('')
  const [newPickupRel, setNewPickupRel] = useState('')
  const [addingPickupFor, setAddingPickupFor] = useState<string | null>(null)

  // Vaccine records
  const [vaccineRecords, setVaccineRecords] = useState<VaccineRecord[]>([])
  const [vaccineLoading, setVaccineLoading] = useState(false)
  const [vaccineCount, setVaccineCount] = useState(0)
  const [approvingId, setApprovingId] = useState<string | null>(null)
  const [vaccineFilter, setVaccineFilter] = useState<'all' | 'uploaded' | 'email' | 'text'>('all')
  const [vaccineShowAll, setVaccineShowAll] = useState(false)
  const [vaccineError, setVaccineError] = useState<string | null>(null)
  const [expiryEditing, setExpiryEditing] = useState<string | null>(null)   // pet id being edited (Clients tab)
  const [expiryValue, setExpiryValue] = useState('')                        // date string YYYY-MM-DD (Clients tab)
  const [savingExpiry, setSavingExpiry] = useState(false)
  const [rowExpiryValues, setRowExpiryValues] = useState<Record<string, string>>({}) // petId → date for Vaccine Records rows

  // Reviews
  const [reviewMetrics, setReviewMetrics] = useState<{ sent: number; responses: number; positive: number; negative: number; responseRate: number }>({ sent: 0, responses: 0, positive: 0, negative: 0, responseRate: 0 })
  const [reviewAlerts, setReviewAlerts] = useState<any[]>([])
  const [reviewsLoading, setReviewsLoading] = useState(false)
  const [reviewSettings, setReviewSettings] = useState<any>(null)
  const [reviewSettingsEdit, setReviewSettingsEdit] = useState<any>(null)
  const [reviewSettingsSaving, setReviewSettingsSaving] = useState(false)
  const [reviewSettingsMode, setReviewSettingsMode] = useState<'view' | 'edit'>('view')
  const [reviewEnabledToggling, setReviewEnabledToggling] = useState(false)

  // Calendar
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}`
  })
  const [calendarAppts, setCalendarAppts] = useState<Appointment[]>([])
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [calendarStaffFilter, setCalendarStaffFilter] = useState<string>('all')
  const [todayGroupByStaff, setTodayGroupByStaff] = useState(false)
  // Which day the Today view is showing (defaults to the salon's current day).
  // Lets the owner step back through history with the same timeline detail.
  const salonDayStr = () => { const n = salonNow(); if (n.getHours() < 4) n.setDate(n.getDate() - 1); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}` }
  const [todayViewDate, setTodayViewDate] = useState<string>(salonDayStr)
  // "Recent Confirmed" tab — per-staff calendar for a given day
  const [staffCalSelectingId, setStaffCalSelectingId] = useState<string | null>(null)
  const [staffCalAssigning, setStaffCalAssigning] = useState<string | null>(null)
  // "Recent Confirmed" — inline edit of a staff member's hours for the viewed day only
  // (saved as a special_hours override, never touching their normal weekly work_hours)
  const [editingHoursStaffId, setEditingHoursStaffId] = useState<string | null>(null)
  const [editHoursStart, setEditHoursStart] = useState('09:00')
  const [editHoursEnd, setEditHoursEnd] = useState('17:00')
  const [savingHours, setSavingHours] = useState(false)
  // staff = name of the one person blocked; missing/null = the whole store
  const [blockedTimes, setBlockedTimes] = useState<{date:string;time:string;reason:string|null;staff?:string|null}[]>([])
  const [blockingSlot, setBlockingSlot] = useState<{date:string;time:string;staff?:string|null}|null>(null)
  const [blockReason, setBlockReason] = useState('')
  const [savingBlock, setSavingBlock] = useState(false)

  // Quick-add appointment from calendar
  const [addingApptSlot, setAddingApptSlot] = useState<{date:string;time:string}|null>(null)
  const [addApptPhone, setAddApptPhone] = useState('')
  const [addApptClientName, setAddApptClientName] = useState('')
  const [addApptFirstName, setAddApptFirstName] = useState('')
  const [addApptLastName, setAddApptLastName] = useState('')
  const [addApptEmail, setAddApptEmail] = useState('')
  const [addApptPetId, setAddApptPetId] = useState('')
  const [addApptPetName, setAddApptPetName] = useState('')
  const [addApptBreed, setAddApptBreed] = useState('')
  const [addApptWeight, setAddApptWeight] = useState('')
  const [addApptVaccine, setAddApptVaccine] = useState('pending')
  const [addApptService, setAddApptService] = useState('bath_brush')
  const [addApptSaving, setAddApptSaving] = useState(false)
  const [addApptClientData, setAddApptClientData] = useState<{name:string;pets:{id:string;name:string;breed?:string;weight?:string}[]}|null>(null)
  const [addApptPhoneLooking, setAddApptPhoneLooking] = useState(false)
  // Multi-dog "group booking" — up to 2 additional dogs from the same client, same
  // nominal time. Their real start times get fitted into groomer capacity within a
  // 1-hour tolerance window when the appointment is added (see /api/slots/group).
  const [addApptExtraPets, setAddApptExtraPets] = useState<{ petId: string; petName: string; breed: string; weight: string; service: string }[]>([])

  // Appointment detail slide-over
  const [detailAppt, setDetailAppt] = useState<Appointment | null>(null)
  const [detailTab, setDetailTab] = useState<'appt' | 'customer' | 'payment' | 'future' | 'notes'>('appt')
  const [photoZoom, setPhotoZoom] = useState<{ url: string; name?: string } | null>(null)
  // Stack of appointments we drilled in from (e.g. clicking "View" on a past
  // visit in the History tab) so we can jump back to where we started.
  const [detailApptBackStack, setDetailApptBackStack] = useState<Appointment[]>([])
  const [detailClient, setDetailClient] = useState<ClientRecord | null>(null)
  const [detailClientLoading, setDetailClientLoading] = useState(false)
  // Service History is per pet (not the whole household)
  const histPetId = detailAppt?.pet_id ?? detailAppt?.pets?.id ?? null
  const histAppts = (detailClient?.appointments ?? []).filter(a => !histPetId || !a.pet_id || a.pet_id === histPetId)
  const [smsConsentSaving, setSmsConsentSaving] = useState(false)
  // Which History-tab past visit is expanded inline (view details without
  // leaving the current appointment popup).
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null)
  // Editing the supervisor note inline from the History tab (id of the
  // appointment being edited, or null). Unlike the groomer's own diary note
  // (which only the groomer can edit, from the groomer dashboard), admin can
  // add/edit this supervisor note at any time — no lock window, since it's
  // admin's own note rather than an edit on the groomer's behalf.
  const [editingHistorySupervisorId, setEditingHistorySupervisorId] = useState<string | null>(null)
  const [historySupervisorDraft, setHistorySupervisorDraft] = useState('')
  const [savingHistorySupervisor, setSavingHistorySupervisor] = useState(false)
  // Tags for the pet on the currently-open Calendar/appointment detail popup
  // (separate from the Pet Parents page's tag state — this popup shows a
  // single appointment's pet, fetched fresh each time it opens).
  const [detailPetTags, setDetailPetTags] = useState<PetTag[]>([])
  // Editing the supervisor note for the appointment currently open in the
  // Calendar detail popup (this visit's own note, not a past one).
  const [editingApptSupervisor, setEditingApptSupervisor] = useState(false)
  const [apptSupervisorDraft, setApptSupervisorDraft] = useState('')
  const [savingApptSupervisor, setSavingApptSupervisor] = useState(false)

  const saveHistorySupervisor = async (apptId: string) => {
    setSavingHistorySupervisor(true)
    try {
      const supervisor_note = historySupervisorDraft.trim()
      const res = await fetch(`/api/admin/appointments/${apptId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update-supervisor-note',
          supervisor_note,
          supervisor_note_author: loggedInName || '',
        }),
      })
      const data = await res.json()
      if (data.success) {
        setDetailClient(prev => prev ? {
          ...prev,
          appointments: prev.appointments.map(a => a.id === apptId ? { ...a, grooming_quality: data.grooming_quality } as typeof a : a),
        } : prev)
        setEditingHistorySupervisorId(null)
      } else {
        alert('Save failed — please try again')
      }
    } catch {
      alert('Save failed — check connection')
    } finally {
      setSavingHistorySupervisor(false)
    }
  }

  // Editable supervisor note for the appointment currently open in the
  // Calendar detail popup (this visit, not a past one — see saveHistorySupervisor
  // above for the History-tab equivalent).
  const saveApptSupervisor = async () => {
    if (!detailAppt) return
    setSavingApptSupervisor(true)
    try {
      const supervisor_note = apptSupervisorDraft.trim()
      const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update-supervisor-note',
          supervisor_note,
          supervisor_note_author: loggedInName || '',
        }),
      })
      const data = await res.json()
      if (data.success) {
        setDetailAppt(prev => prev ? { ...prev, grooming_quality: data.grooming_quality } as typeof prev : prev)
        setAppointments(prev => prev.map(a => a.id === detailAppt.id ? { ...a, grooming_quality: data.grooming_quality } as typeof a : a))
        setEditingApptSupervisor(false)
      } else {
        alert('Save failed — please try again')
      }
    } catch {
      alert('Save failed — check connection')
    } finally {
      setSavingApptSupervisor(false)
    }
  }

  // Staff-recorded SMS opt-in (e.g. customer agreed verbally at checkout but
  // never checked the box during booking). Only ever turns consent ON.
  // Staff flag: client already left a review / shouldn't get review requests.
  const [reviewOptSaving, setReviewOptSaving] = useState(false)
  // Open a dog's card on the Pet Parents page (from the appointment popup or the come-back list).
  const canOpenProfile = !isBookMode && (!allowedTabs || allowedTabs.includes('clients'))
  const [scrollToPetId, setScrollToPetId] = useState<string | null>(null)
  const openPetProfile = (phone: string, petId?: string | null) => {
    setDetailAppt(null)
    setClientTagFilter([])
    setClientSearch(phone)
    setExpandedClient(phone)
    setScrollToPetId(petId ?? null)
    setTab('clients')
  }
  useEffect(() => {
    if (!scrollToPetId || tab !== 'clients' || clientsLoading) return
    const t = setTimeout(() => {
      const el = document.getElementById(`pet-card-${scrollToPetId}`)
      if (el) { el.scrollIntoView({ block: 'start' }); setScrollToPetId(null) }
    }, 50)
    return () => clearTimeout(t)
  }, [scrollToPetId, tab, clientsLoading, clients])

  // Come-back settings (回訪): show the change right away, put the old value back if saving fails.
  const savePetSettings = async (phone: string, petId: string, patch: PetSettings) => {
    const old = clients.find(c => c.phone === phone)?.pets.find(p => p.id === petId)
    if (!old) return
    const before = Object.fromEntries(Object.keys(patch).map(k => [k, old[k as keyof PetSettings] ?? null])) as PetSettings
    const apply = (v: PetSettings) => setClients(prev => prev.map(c => c.phone === phone ? { ...c, pets: c.pets.map(p => p.id === petId ? { ...p, ...v } : p) } : c))
    apply(patch)
    try {
      const res = await fetch(`/api/admin/pets/${petId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.error) throw new Error(data.error || res.statusText)
    } catch (e) {
      apply(before)
      showToast(recallReady ? `沒有存到，請再試一次：${e instanceof Error ? e.message : 'error'}` : '沒有存到：請先在 Supabase 執行 recall_settings SQL')
    }
  }
  const saveClientRecall = async (phone: string, patch: { sms_language?: string | null; recall_sms_enabled?: boolean | null }) => {
    const old = clients.find(c => c.phone === phone)
    if (!old) return
    const before = Object.fromEntries(Object.keys(patch).map(k => [k, old[k as keyof typeof patch] ?? null])) as typeof patch
    const apply = (v: typeof patch) => setClients(prev => prev.map(c => c.phone === phone ? { ...c, ...v } : c))
    apply(patch)
    try {
      const res = await fetch('/api/admin/clients', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, ...patch }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.error) throw new Error(data.error || res.statusText)
    } catch (e) {
      apply(before)
      const msg = e instanceof Error ? e.message : 'error'
      showToast(/recall_sms_enabled|sms_language/.test(msg) ? '沒有存到：請先在 Supabase 執行回訪設定的 SQL' : `沒有存到，請再試一次：${msg}`)
    }
  }
  const setReviewOptOut = async (phone: string, value: boolean) => {
    setReviewOptSaving(true)
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, review_opt_out: value }),
      })
      if (res.ok) {
        setDetailClient(prev => prev ? { ...prev, review_opt_out: value } : prev)
        setClients(prev => prev.map(c => c.phone === phone ? { ...c, review_opt_out: value } : c))
      } else {
        const d = await res.json().catch(() => ({}))
        showToast(`Could not save: ${d.error || 'run the review-controls SQL first'}`)
      }
    } catch {/**/}
    finally { setReviewOptSaving(false) }
  }
  const grantSmsConsent = async (phone: string) => {
    setSmsConsentSaving(true)
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, sms_consent: true }),
      })
      if (res.ok) {
        const consentAt = new Date().toISOString()
        setDetailClient(prev => prev ? { ...prev, sms_consent: true, sms_consent_at: consentAt } : prev)
        setClients(prev => prev.map(c => c.phone === phone ? { ...c, sms_consent: true, sms_consent_at: consentAt } : c))
      }
    } catch {/**/}
    finally { setSmsConsentSaving(false) }
  }

  // Staff-recorded SMS opt-out (e.g. the client asked at checkout to stop getting
  // texts). Only ever turns consent OFF — the counterpart to grantSmsConsent above.
  const revokeSmsConsent = async (phone: string) => {
    setSmsConsentSaving(true)
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, sms_consent: false }),
      })
      if (res.ok) {
        setDetailClient(prev => prev ? { ...prev, sms_consent: false, sms_consent_at: null } : prev)
        setClients(prev => prev.map(c => c.phone === phone ? { ...c, sms_consent: false, sms_consent_at: null } : c))
      }
    } catch {/**/}
    finally { setSmsConsentSaving(false) }
  }
  const [detailFutureAppts, setDetailFutureAppts] = useState<Appointment[]>([])
  const [detailFutureLoading, setDetailFutureLoading] = useState(false)
  const [detailNotes, setDetailNotes] = useState('')
  const [noteAuthor, setNoteAuthor] = useState('')
  const [editingNotes, setEditingNotes] = useState(false)
  const [savingDetailNotes, setSavingDetailNotes] = useState(false)
  const [detailActionLoading, setDetailActionLoading] = useState<string | null>(null)

  // Reschedule (detail panel)
  const [detailRescheduleDate, setDetailRescheduleDate] = useState('')
  const [detailRescheduleTime, setDetailRescheduleTime] = useState('')
  const [savingReschedule, setSavingReschedule] = useState(false)
  const [showRescheduleInputs, setShowRescheduleInputs] = useState(false)

  // Inline reschedule (Today tab row button)
  const [inlineRescheduleAppt, setInlineRescheduleAppt] = useState<Appointment | null>(null)
  const [inlineRescheduleDate, setInlineRescheduleDate] = useState('')
  const [inlineRescheduleTime, setInlineRescheduleTime] = useState('')
  const [inlineRescheduleSlots, setInlineRescheduleSlots] = useState<string[]>([])
  const [inlineRescheduleLoading, setInlineRescheduleLoading] = useState(false)
  const [inlineRescheduleSaving, setInlineRescheduleSaving] = useState(false)

  // Staff assignment in detail panel
  const [detailGroomer, setDetailGroomer] = useState('')
  const [detailBather, setDetailBather] = useState('')
  const [savingStaff, setSavingStaff] = useState(false)

  // Payment in detail panel
  const [detailPayAmount, setDetailPayAmount] = useState('')
  const [detailTipAmount, setDetailTipAmount] = useState('')
  const [detailPayMethod, setDetailPayMethod] = useState('cash')
  const [detailPayStatus, setDetailPayStatus] = useState('unpaid')
  const [savingPayment, setSavingPayment] = useState(false)
  const [totalSaved, setTotalSaved] = useState(false)
  // Discount codes (shared with groomer): pick from the coupon list, first-visit-only gated
  type DeskCoupon = { id: string; name: string; code: string | null; discount_type: 'percent' | 'fixed'; discount_value: number; active: boolean; first_visit_only?: boolean; discount_bearer?: 'store' | 'groomer' | 'split' }
  const [availableCoupons, setAvailableCoupons] = useState<DeskCoupon[]>([])
  const [detailCouponId, setDetailCouponId] = useState<string | null>(null)
  const [detailCouponId2, setDetailCouponId2] = useState<string | null>(null) // optional second (stacked) coupon
  // null = unknown (detection not yet run / failed), true = has a prior PAID visit
  // (returning), false = no prior paid visit (first-time). First-visit-only coupons
  // are only blocked when we POSITIVELY know the customer is returning.
  const [detailHasPriorPaid, setDetailHasPriorPaid] = useState<boolean | null>(null)
  // Add-on services before checkout
  const [detailBasePrice, setDetailBasePrice] = useState('')
  const [detailBaseTier, setDetailBaseTier] = useState('')  // tier label to avoid same-price collision
  const [detailAddOns, setDetailAddOns] = useState<{id: string; name: string; price: string}[]>([])
  const [detailAddonDraft, setDetailAddonDraft] = useState({ text: '', price: '' })
  // Inline price editing for service tiers
  const [detailEditTiersMode, setDetailEditTiersMode] = useState(false)
  const [detailEditTiers, setDetailEditTiers] = useState<{label:string;price:string;duration:string}[]>([])
  const [savingTiers, setSavingTiers] = useState(false)
  // Change service
  const [changingService, setChangingService] = useState(false)
  const [savingServiceChange, setSavingServiceChange] = useState(false)
  // Notes translation (3-way: EN + 繁體 + 簡體, auto on type)
  const [translatingNotes, setTranslatingNotes] = useState(false)
  const [noteTranslations, setNoteTranslations] = useState<{english:string;traditional:string;simplified:string;detected:string} | null>(null)
  const noteTranslateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const noteIsComposingRef = useRef(false)
  const noteInputRef = useRef<HTMLTextAreaElement>(null)

  // Settings
  const [settingsLoading, setSettingsLoading] = useState(false)
  const [timezone, setTimezone] = useState('America/Los_Angeles')
  const [openDays, setOpenDays] = useState<number[]>([1,2,3,4,5,6])
  // One-off dates the store opens even though that weekday is normally closed
  // (set in admin Business Settings > Special Open Days) — must be checked
  // everywhere a "store closed today" decision is made in this file, or the
  // admin calendar/staff views keep showing a special-open date as Closed.
  const [specialOpenDates, setSpecialOpenDates] = useState<string[]>([])
  const [openTime, setOpenTime] = useState('9:00 AM')
  const [closeTime, setCloseTime] = useState('5:00 PM')
  const [appointmentInterval, setAppointmentInterval] = useState<15 | 30>(30)
  const [settingsSaved, setSettingsSaved] = useState(false)
  const [blockedDates, setBlockedDates] = useState<{id:string;date:string;reason:string|null}[]>([])
  const [newBlockDate, setNewBlockDate] = useState('')
  const [newBlockReason, setNewBlockReason] = useState('')

  // ── Tags ──
  type Tag = { id: string; name: string; color: string }
  const [tags, setTags] = useState<Tag[]>([])
  const [newTagName, setNewTagName] = useState('')
  const [newTagColor, setNewTagColor] = useState('sky')
  const [savingTag, setSavingTag] = useState(false)

  // Service pricing
  type PriceTier = { label: string; price: string; duration: string }
  type ServicePricingMap = Record<string, PriceTier[]>
  const DEFAULT_TIERS: PriceTier[] = [
    { label: 'Small (under 15 lbs)', price: '', duration: '' },
    { label: 'Medium (16–30 lbs)',  price: '', duration: '' },
    { label: 'Large (31–50 lbs)',   price: '', duration: '' },
    { label: 'XL (51–70 lbs)',        price: '', duration: '' },
  ]
  const [servicePricing, setServicePricing] = useState<ServicePricingMap>({
    simply_cute:  DEFAULT_TIERS.map(t => ({...t})),
    bath_brush:   DEFAULT_TIERS.map(t => ({...t})),
    asian_fusion: DEFAULT_TIERS.map(t => ({...t})),
  })
  const [pricingSaved, setPricingSaved] = useState(false)

  // Staff
  const [staff, setStaff] = useState<StaffMember[]>([])

  // Assist (helper groomer) info for an appointment: who, whether they confirmed, the terms, and what they get paid
  // (taken from the assigned groomer's commission / tip share). `amount` only counts once the assist has confirmed.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const assistInfo = (a: any): { name: string; pending: boolean; terms: string; amount: number | null; estimate: number | null } | null => {
    if (!a?.helper_groomer) return null
    const owner = a.assigned_groomer ? staff.find(st => sameStaff(st.name, a.assigned_groomer)) : null
    const d = a.appointment_date
    const comm = owner ? commissionableAmount(parseFloat(a.payment_amount || '0'), parseFloat(a.discount_amount || '0'), a.discount_bearer) * ratesOn(owner, d).commission / 100 : 0
    const tip = owner ? parseFloat(a.tip_amount || '0') * ratesOn(owner, d).tip / 100 : 0
    const cut = helperCut({ ...a, helper_status: null }, comm, tip)
    const pending = a.helper_status === 'pending'
    const flat = a.helper_pay_type === 'flat'
    const known = flat || a.payment_status === 'paid'
    const est = known ? cut.comm + cut.tip : null
    return {
      name: a.helper_groomer,
      pending,
      terms: flat ? `One-time $${Number(a.helper_flat_amount || 0).toFixed(2)}` : `${Number(a.helper_commission_percent || 0)}% of commission · ${Number(a.helper_tip_percent || 0)}% of tip share`,
      amount: pending ? 0 : est,
      estimate: est,
    }
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const assistTag = (a: any): ReactNode => {
    const i = assistInfo(a)
    if (!i) return null
    return (
      <span className={`inline-flex items-center gap-1 text-xs font-semibold px-1.5 py-0.5 rounded-md border ${i.pending ? 'text-amber-700 bg-amber-50 border-amber-200' : 'text-emerald-700 bg-emerald-50 border-emerald-200'}`}
        title={`${i.terms}${i.pending ? ' · waiting for confirmation' : ''}`}>
        🤝 {firstName(i.name)}{i.pending ? ' ⏳' : ''}
      </span>
    )
  }
  const [newStaffName, setNewStaffName] = useState('')
  const [newStaffRole, setNewStaffRole] = useState('groomer')

  // Payroll
  const [payrollStartDate, setPayrollStartDate] = useState('')
  const [payrollEndDate, setPayrollEndDate] = useState('')
  const [payrollPayDate, setPayrollPayDate] = useState('')
  const [payrollNotes, setPayrollNotes] = useState('')
  const [payrollSelectedGroomer, setPayrollSelectedGroomer] = useState('')
  type PayrollDailyRow = {date:string;appts:number;revenue:number;tips:number;commission:number;tipShare:number}
  type PayrollItemRow = {date:string;dog:string;breed:string;service:string;amount:number;commission:number;tip:number;paid:boolean}
  type PayrollGroomerRow = {rateSegments?:RateSegment[];name:string;helperJobs?:number;appts:number;revenue:number;tips:number;commission:number;tipShare:number;commRate:number;tipRate:number;hours?:number;hourlyRate?:number;hourlyPay?:number;hourlyDays?:{date:string;minutes:number}[]}
  type PayrollAssistLine = {date:string;pet:string;kind:'by'|'for';other:string;amount:number}
  type PayrollReportData = {daily: PayrollDailyRow[]; groomers: PayrollGroomerRow[]; dailyByGroomer: Record<string, PayrollDailyRow[]>; itemsByGroomer: Record<string, PayrollItemRow[]>; assistByGroomer?: Record<string, PayrollAssistLine[]>}
  const [payrollReport, setPayrollReport] = useState<PayrollReportData|null>(null)
  const [payrollReportAt, setPayrollReportAt] = useState<Date|null>(null) // when the numbers on screen were loaded
  // Statements already sent to groomers (their Payroll tab shows these)
  type PayrollSent = { id: string; groomer_name: string; period_start: string; period_end: string; pay_date: string | null; total_pay: number | string; summary: { appts?: number; revenue?: number; commission?: number; tips?: number; tipShare?: number; hours?: number; hourlyRate?: number; hourlyPay?: number; assistOut?: number; assistIn?: number } | null; sent_by: string | null; sent_at: string }
  const [payrollSent, setPayrollSent] = useState<PayrollSent[]>([])
  const [payrollSendBusy, setPayrollSendBusy] = useState<string | null>(null)
  const [payrollCurrentOpen, setPayrollCurrentOpen] = useState(true)
  // "Nov. 13, 2026" style (AP abbreviations) so the pay date reads clearly
  const fmtPayDate = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number)
    const MONTHS = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.']
    return `${MONTHS[m - 1]} ${d}, ${y}`
  }
  const [payDateOpen, setPayDateOpen] = useState<Record<string, boolean>>({})

  // Reports
  const [reportsRange, setReportsRange] = useState<'today' | 'week' | 'next_payroll' | 'this_payroll' | 'last_payroll' | 'month' | 'last_month' | 'all' | 'custom'>('today')
  const [reportsShowDetails, setReportsShowDetails] = useState(false)
  const [incomeChartRange, setIncomeChartRange] = useState<'today' | 'week' | 'this_payroll' | 'last_payroll'>('today')
  const [revenueChartGroomer, setRevenueChartGroomer] = useState<string>('') // '' = whole store
  const [tipsChartGroomer, setTipsChartGroomer] = useState<string>('') // '' = whole store
  const [perfGroomer, setPerfGroomer] = useState<string>('')
  const [perfRange, setPerfRange] = useState<'today' | 'week' | 'this_payroll' | 'last_payroll' | 'month' | 'last_month'>('today')
  const [reportsCustomStart, setReportsCustomStart] = useState('')
  const [reportsCustomEnd, setReportsCustomEnd] = useState('')
  const [reportsAppts, setReportsAppts] = useState<Appointment[]>([])
  const [showUnpaidModal, setShowUnpaidModal] = useState(false)
  const [reportsLoading, setReportsLoading] = useState(false)
  // (report inline-edit state removed with the By Groomer section — edits happen in Cashier)
  const [reportSavingId, setReportSavingId] = useState<string | null>(null)

  // Cashier
  const [cashierLogins, setCashierLogins] = useState<{ id: string; staff_name: string; logged_in_at: string }[]>([])
  const [cashierRange, setCashierRange] = useState<'today' | 'week' | 'month' | 'custom'>('today')
  const [cashierCustomDate, setCashierCustomDate] = useState('')
  const [cashierExpandedId, setCashierExpandedId] = useState<string | null>(null)
  const [cashierMode, setCashierMode] = useState<'pay' | 'edit' | null>(null)
  const [cashierAmount, setCashierAmount] = useState('')
  const [cashierTip, setCashierTip] = useState('')
  // Extra tip handed over another way (e.g. tip on the card + extra cash); tip_amount stays the TOTAL.
  const [cashierExtraTip, setCashierExtraTip] = useState('')
  const [cashierExtraMethod, setCashierExtraMethod] = useState<'cash' | 'card' | 'zelle' | 'venmo'>('cash')
  const [cashierService, setCashierService] = useState('')
  const [cashierSavingId, setCashierSavingId] = useState<string | null>(null)

  // Services
  const [services, setServices] = useState<ServiceDef[]>([
    { id: 'simply_cute', name: 'Simply Cute', desc: 'Classic clean cut, bath, blow-dry & finishing touches', price: '', tiers: DEFAULT_TIERS.map(t => ({...t})) },
    { id: 'bath_brush', name: 'Bath & Brush', desc: 'Thorough bath, blow-dry & brush-out', price: '', tiers: DEFAULT_TIERS.map(t => ({...t})) },
    { id: 'asian_fusion', name: 'Asian Fusion Style', desc: 'Creative styling with a modern Asian-inspired look', price: '', tiers: DEFAULT_TIERS.map(t => ({...t})) },
  ])
  // Dynamic lookup: static labels + anything added via Settings
  const serviceMap: Record<string, string> = {
    ...SERVICE_LABELS,
    ...Object.fromEntries(services.filter(s => s.name).map(s => [s.id, s.name])),
  }
  const [servicesSaved, setServicesSaved] = useState(false)
  const [hoursSaved, setHoursSaved] = useState(false)

  // Grooming board
  const [groomingAppts, setGroomingAppts] = useState<Appointment[]>([])
  const [groomingLoading, setGroomingLoading] = useState(false)
  const [groomingView, setGroomingView] = useState<'list' | 'board'>('list')
  // Ticks every 30s so "Waiting 1h 5m" pickup badges stay current between data refreshes
  const [pickupNow, setPickupNow] = useState(() => Date.now())
  useEffect(() => {
    const iv = setInterval(() => setPickupNow(Date.now()), 30000)
    return () => clearInterval(iv)
  }, [])
  const [groomingUpdating, setGroomingUpdating] = useState<string | null>(null)
  const [groomingCelebrate, setGroomingCelebrate] = useState<Appointment | null>(null)
  const [groomingSmsAlert, setGroomingSmsAlert] = useState<string | null>(null)

  // Delete confirmation
  const [deletingApptId, setDeletingApptId] = useState<string | null>(null)
  const [restoringNoShowId, setRestoringNoShowId] = useState<string | null>(null)
  const [deletingPetId, setDeletingPetId] = useState<string | null>(null)

  // Vaccine status inline edit
  const [editingVaccineId, setEditingVaccineId] = useState<string | null>(null)
  const [savingVaccineId, setSavingVaccineId] = useState<string | null>(null)

  // Weight inline edit (clients tab + appointment popup)
  const [editingWeightId, setEditingWeightId] = useState<string | null>(null)
  const [editingWeightValue, setEditingWeightValue] = useState('')
  const [customWeightText, setCustomWeightText] = useState('')
  const [savingWeightId, setSavingWeightId] = useState<string | null>(null)
  // Pet birthday (Pet Parents card) — view + edit
  const [editingBirthdayId, setEditingBirthdayId] = useState<string | null>(null)
  const [editingBirthdayValue, setEditingBirthdayValue] = useState('')
  const [savingBirthdayId, setSavingBirthdayId] = useState<string | null>(null)
  const updatePetBirthday = async (petId: string, birthday: string, clientPhone: string) => {
    setSavingBirthdayId(petId)
    try {
      const res = await fetch(`/api/admin/pets/${petId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ birthday: birthday || null }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.error) throw new Error(data.error || res.statusText)
      setClients(prev => prev.map(c => c.phone === clientPhone ? { ...c, pets: c.pets.map(p => p.id === petId ? { ...p, birthday: birthday || null } : p) } : c))
      setEditingBirthdayId(null)
    } catch (e) {
      alert(`Could not save birthday: ${e instanceof Error ? e.message : 'error'}`)
    } finally {
      setSavingBirthdayId(null)
    }
  }
  // "2000-03-15" → "Mar 15" (2000 = year unknown); with a real year → "Mar 15, 2020 · 6 yrs"
  const fmtPetBirthday = (b?: string | null) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(b || '')
    if (!m) return ''
    const label = new Date(2000, parseInt(m[2], 10) - 1, parseInt(m[3], 10)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    if (m[1] === '2000') return label
    const now = new Date(), y = parseInt(m[1], 10)
    let age = now.getFullYear() - y
    if (now.getMonth() + 1 < parseInt(m[2], 10) || (now.getMonth() + 1 === parseInt(m[2], 10) && now.getDate() < parseInt(m[3], 10))) age--
    return `${label}, ${y} · ${age < 1 ? 'under 1 yr' : `${age} yr${age === 1 ? '' : 's'}`}`
  }
  const [editingApptWeight, setEditingApptWeight] = useState(false)
  const [apptWeightDraft, setApptWeightDraft] = useState('')
  const [savingNameId, setSavingNameId] = useState<string | null>(null)
  const [editingApptName, setEditingApptName] = useState(false)
  const [petNameDraft, setPetNameDraft] = useState('')

  useEffect(() => {
    const bookMode = new URLSearchParams(window.location.search).get('mode') === 'book'
    if (bookMode) {
      setIsBookMode(true)
      setTab('calendar')
      setAuthed(true)
      setCheckingAuth(false)
    } else {
      try {
        const auth = JSON.parse(readAuthRaw('admin') || 'null')
        if (auth?.role === 'admin') {
          setAuthed(true)
          setLoggedInName(auth.name || 'Kokoni')
          // Re-check permissions against the live staff record (not the
          // possibly-stale login-time snapshot) so a change made in Settings
          // takes effect on next page load, not next login.
          fetch('/api/admin/staff').then(r => r.json()).then(d => {
            const me = (d.staff || []).find((s: { username?: string }) => s.username?.toLowerCase() === auth.username?.toLowerCase())
            const allowed = me?.permissions?.allowed_tabs
            setAllowedTabs(Array.isArray(allowed) ? allowed : null)
          }).catch(() => setAllowedTabs(null))
        } else {
          router.push('/login')
        }
      } catch {
        router.push('/login')
      }
      setCheckingAuth(false)
    }
    // Load active discount codes for the appointment popup
    fetch('/api/admin/coupons').then(r => r.json()).then(d => {
      setAvailableCoupons((d.coupons ?? []).filter((c: DeskCoupon) => c.active))
    }).catch(() => {})
  }, [router])

  // If this admin is restricted and the current tab isn't one they're allowed
  // to see (e.g. the default 'today' tab), jump to their first allowed tab.
  useEffect(() => {
    if (allowedTabs && allowedTabs.length > 0 && !allowedTabs.includes(tab)) {
      setTab(allowedTabs[0] as TabKey)
    }
  }, [allowedTabs, tab])

  // No-op — AudioContext created on demand inside play functions

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3000) }

  // ── Data fetching ─────────────────────────────────────────────────────────
  const fetchAppointments = useCallback(async (status: string, date?: string) => {
    setLoading(true)
    try {
      const url = date ? `/api/admin/appointments?status=${status}&date=${date}` : `/api/admin/appointments?status=${status}`
      const res = await fetch(url)
      const data = await res.json()
      setAppointments(data.appointments || [])
    } catch { setAppointments([]) }
    setLoading(false)
  }, [])

  // Today tab: (re)load appointments whenever the tab opens or the viewed day changes.
  useEffect(() => {
    if (tab === 'today') fetchAppointments('today', todayViewDate)
  }, [tab, todayViewDate, fetchAppointments])

  const fetchCalDayAppts = useCallback(async (date: string) => {
    setCalDayLoading(true)
    try {
      const res = await fetch(`/api/admin/appointments?status=today&date=${date}`)
      const data = await res.json()
      setCalDayAppts(data.appointments || [])
    } catch { setCalDayAppts([]) }
    setCalDayLoading(false)
  }, [])

  // Bumped after any action that can change what the Staff Schedule widget shows
  // (assign staff, delete, confirm/decline, reschedule, etc.) so its snapshot of
  // calDayAppts -- otherwise only refetched on tab/date change -- picks up the
  // change immediately instead of looking stale until the user switches away and back.
  const [calRefreshTick, setCalRefreshTick] = useState(0)
  const refreshCalDayAppts = useCallback(() => setCalRefreshTick(t => t + 1), [])

  // Staff calendar widget: shown inside both Recent Confirmed and Pending Request, so it
  // loads whenever either tab is open (or the viewed day changes) rather than piggybacking
  // on the Today tab's fetch.
  useEffect(() => {
    if (tab === 'staff_cal' || tab === 'requests') fetchCalDayAppts(todayViewDate)
  }, [tab, todayViewDate, fetchCalDayAppts, calRefreshTick])

  const fetchCalendar = useCallback(async () => {
    setLoading(true)
    try {
      const [apptRes, btRes, sRes] = await Promise.all([
        fetch(`/api/admin/appointments?status=month&month=${calendarMonth}`),
        fetch('/api/admin/blocked-times'),
        fetch('/api/admin/settings'),
      ])
      const apptData = await apptRes.json()
      const btData = await btRes.json()
      const sData = await sRes.json()
      setCalendarAppts(apptData.appointments || [])
      setBlockedTimes(btData.blocked_times || [])
      const s = sData.settings || {}
      if (s.open_time) setOpenTime(s.open_time)
      if (s.close_time) setCloseTime(s.close_time)
    } catch { setCalendarAppts([]) }
    setLoading(false)
  }, [calendarMonth])

  const fetchClients = useCallback(async () => {
    setClientsLoading(true)
    try {
      const res = await fetch('/api/admin/clients')
      const data = await res.json()
      setClients(data.clients || [])
      setRecallReady(data.recall_ready !== false)
    } catch { setClients([]) }
    setClientsLoading(false)
  }, [])

  const uploadPetPhoto = async (petId: string, file: File) => {
    setUploadingPetId(petId)
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const img = new window.Image()
        img.onload = () => {
          const MAX = 1200
          let { width, height } = img
          if (width > MAX || height > MAX) {
            if (width > height) { height = Math.round((height / width) * MAX); width = MAX }
            else { width = Math.round((width / height) * MAX); height = MAX }
          }
          const canvas = document.createElement('canvas')
          canvas.width = width; canvas.height = height
          canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
          resolve(canvas.toDataURL('image/jpeg', 0.85).split(',')[1])
        }
        img.onerror = reject
        img.src = URL.createObjectURL(file)
      })
      const res = await fetch('/api/pets/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ petId, fileBase64: base64, contentType: 'image/jpeg', ext: 'jpg' }),
      })
      const data = await res.json()
      if (data.url) {
        setClients(prev => prev.map(c => ({
          ...c,
          pets: c.pets.map(p => p.id === petId ? { ...p, photo_url: data.url } : p)
        })))
        setUploadDonePetId(petId)
        setTimeout(() => setUploadDonePetId(null), 2000)
        showToast('Photo updated!')
      } else {
        showToast('⚠️ Upload failed')
      }
    } catch { showToast('⚠️ Upload error') }
    finally { setUploadingPetId(null) }
  }

  const saveClientEdit = async (phone: string) => {
    if (!clientEditData) return
    setSavingClient(true)
    const newPhone = clientEditData.phone.replace(/\D/g, '')
    // Compare digits-only to digits-only — `phone` may be stored with punctuation
    // ("(626) 429-0038"), so comparing it directly against the bare-digit newPhone
    // made this look like a phone change on every save, even when the number was
    // untouched, needlessly routing through the (riskier) phone-change migration.
    const normPhone = phone.replace(/\D/g, '')
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, newPhone: newPhone !== normPhone ? newPhone : undefined, name: `${clientEditData.firstName.trim()} ${clientEditData.lastName.trim()}`.trim(), email: clientEditData.email, address: clientEditData.address }),
      })
      const data = await res.json()
      if (data.success) {
        const fullName = `${clientEditData.firstName.trim()} ${clientEditData.lastName.trim()}`.trim()
        const effectivePhone = newPhone !== normPhone ? newPhone : phone
        setClients(prev => prev.map(c => c.phone === phone ? { ...c, phone: effectivePhone, name: fullName, email: clientEditData!.email, address: clientEditData!.address } : c))
        setEditingClient(null)
        setClientEditData(null)
        showToast('Client info saved!')
      } else {
        showToast('⚠️ Save failed')
      }
    } catch { showToast('⚠️ Save error') }
    finally { setSavingClient(false) }
  }

  const [deletingClient, setDeletingClient] = useState<string|null>(null)
  const [confirmDeleteClient, setConfirmDeleteClient] = useState<string|null>(null)
  const [showDeletedClients, setShowDeletedClients] = useState(false)
  const [loadingDeletedClients, setLoadingDeletedClients] = useState(false)
  const [deletedClientsData, setDeletedClientsData] = useState<{ id: string; deleted_at: string; phone: string; client?: { name?: string; email?: string; address?: string }; pets?: { id: string; name: string; breed?: string; weight?: string }[]; appointments?: { id: string; appointment_date: string; service: string; payment_amount?: string }[] }[]>([])
  const [deletedClientsSearch, setDeletedClientsSearch] = useState('')
  const [expandedDeletedId, setExpandedDeletedId] = useState<string|null>(null)

  // ── Deleted & No-Shows ── (appointments still in the table with status
  // 'no_show', plus the snapshot log left behind whenever an appointment is
  // permanently deleted — see supabase/migrations/20260913_add_deleted_appointments_log.sql)
  const [delNoShowView, setDelNoShowView] = useState<'no_show' | 'deleted'>('no_show')
  const [delNoShowSearch, setDelNoShowSearch] = useState('')
  const [noShowAppts, setNoShowAppts] = useState<Appointment[]>([])
  const [loadingNoShowAppts, setLoadingNoShowAppts] = useState(false)
  const [deletedApptsData, setDeletedApptsData] = useState<{ id: string; deleted_at: string; appointment_id: string | null; client_phone: string | null; appointment: Partial<Appointment> }[]>([])
  const [loadingDeletedAppts, setLoadingDeletedAppts] = useState(false)

  // ── Block list 黑名單 ── (blocked clients can't book online / self check-in, get no automated texts)
  type BlockedClientRow = { phone: string; name: string | null; reason: string | null; added_at: string; added_by: string | null
    pets?: { name: string; photo_url: string | null }[]
    history?: { date: string; time: string | null; service: string | null; status: string; pet?: string | null }[] }
  const [blkHistoryOpen, setBlkHistoryOpen] = useState<string | null>(null)
  const [blocklist, setBlocklist] = useState<BlockedClientRow[]>([])
  const [blockPhone, setBlockPhone] = useState('')
  const [blockName, setBlockName] = useState('')
  const [blkReason, setBlkReason] = useState('')
  const [blockSaving, setBlockSaving] = useState(false)
  const fetchBlocklist = useCallback(async () => {
    try { const r = await fetch('/api/admin/blocklist', { cache: 'no-store' }); const d = await r.json(); setBlocklist(d.blocked || []) } catch { /* ignore */ }
  }, [])
  useEffect(() => { fetchBlocklist() }, [fetchBlocklist])
  const blockedEntryFor = useCallback((phone: string | null | undefined) => {
    const k = (phone || '').replace(/\D/g, '').slice(-10)
    return k.length >= 7 ? blocklist.find(b => b.phone.replace(/\D/g, '').slice(-10) === k) ?? null : null
  }, [blocklist])
  const addToBlocklist = async () => {
    if (blockPhone.replace(/\D/g, '').length < 10) { alert('Enter the full 10-digit phone number.'); return }
    setBlockSaving(true)
    try {
      const r = await fetch('/api/admin/blocklist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: blockPhone, name: blockName, reason: blkReason }) })
      if (!r.ok) { const j = await r.json().catch(() => ({})); alert(j.error || 'Could not add'); return }
      setBlockPhone(''); setBlockName(''); setBlkReason('')
      await fetchBlocklist()
    } finally { setBlockSaving(false) }
  }
  const [editBlkPhone, setEditBlkPhone] = useState<string | null>(null)
  const [editBlkName, setEditBlkName] = useState('')
  const [editBlkReason, setEditBlkReason] = useState('')
  const saveBlockEdit = async () => {
    if (!editBlkPhone) return
    const r = await fetch('/api/admin/blocklist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: editBlkPhone, name: editBlkName, reason: editBlkReason }) })
    if (!r.ok) { const j = await r.json().catch(() => ({})); alert(j.error || 'Could not save'); return }
    setEditBlkPhone(null)
    await fetchBlocklist()
  }
  const blockFromNoShow = async (phone: string | null | undefined, name: string | null | undefined, count: number) => {
    if (!phone) { alert('No phone number on this appointment.'); return }
    const reason = prompt(`Move ${name || phone} to the block list?\nReason 原因:`, `No-show x${count}`)
    if (reason === null) return
    const r = await fetch('/api/admin/blocklist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, name: name || '', reason }) })
    if (!r.ok) { const j = await r.json().catch(() => ({})); alert(j.error || 'Could not add'); return }
    await fetchBlocklist()
  }
  const removeFromBlocklist = async (b: BlockedClientRow) => {
    if (!confirm(`Remove ${b.name || b.phone} from the block list?`)) return
    await fetch(`/api/admin/blocklist?phone=${encodeURIComponent(b.phone)}`, { method: 'DELETE' })
    await fetchBlocklist()
  }

  const fetchNoShowAppts = useCallback(async () => {
    setLoadingNoShowAppts(true)
    try {
      const res = await fetch('/api/admin/appointments?status=no_show')
      const data = await res.json()
      setNoShowAppts(data.appointments || [])
    } catch { setNoShowAppts([]) }
    setLoadingNoShowAppts(false)
  }, [])

  const fetchDeletedAppts = useCallback(async () => {
    setLoadingDeletedAppts(true)
    try {
      const res = await fetch('/api/admin/deleted-appointments')
      const data = await res.json()
      setDeletedApptsData(data.records || [])
    } catch { setDeletedApptsData([]) }
    setLoadingDeletedAppts(false)
  }, [])

  const openDeletedClients = async () => {
    setShowDeletedClients(true)
    setLoadingDeletedClients(true)
    try {
      const res = await fetch('/api/admin/deleted-clients')
      const data = await res.json()
      setDeletedClientsData(data.records ?? [])
    } catch { /* noop */ }
    finally { setLoadingDeletedClients(false) }
  }

  const handleDeleteClient = async (phone: string) => {
    setDeletingClient(phone)
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      })
      const data = await res.json()
      if (data.success) {
        setClients(prev => prev.filter(c => c.phone !== phone))
        setExpandedClient(null)
        setConfirmDeleteClient(null)
        showToast('Client deleted')
      } else {
        showToast('⚠️ Delete failed')
      }
    } catch { showToast('⚠️ Delete error') }
    finally { setDeletingClient(null) }
  }

  const addPickup = async (clientPhone: string) => {
    if (!newPickupName.trim()) return
    try {
      const res = await fetch('/api/admin/pickups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: clientPhone, name: newPickupName, relationship: newPickupRel }),
      })
      const data = await res.json()
      if (data.pickup) {
        setClients(prev => prev.map(c => c.phone === clientPhone
          ? { ...c, authorized_pickups: [...(c.authorized_pickups || []), data.pickup] }
          : c))
        setNewPickupName('')
        setNewPickupRel('')
        setAddingPickupFor(null)
        showToast('Pickup person added!')
      } else {
        showToast('⚠️ Failed to add pickup')
      }
    } catch { showToast('⚠️ Error adding pickup') }
  }

  const removePickup = async (clientPhone: string, pickupId: string) => {
    try {
      const res = await fetch('/api/admin/pickups', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: pickupId }),
      })
      const data = await res.json()
      if (data.success) {
        setClients(prev => prev.map(c => c.phone === clientPhone
          ? { ...c, authorized_pickups: c.authorized_pickups.filter(p => p.id !== pickupId) }
          : c))
        showToast('Pickup person removed')
      }
    } catch { showToast('⚠️ Error removing pickup') }
  }

  const detailOpenIdRef = useRef<string | null>(null)
  const openApptDetail = async (appt: Appointment, opts?: { keepBackStack?: boolean }) => {
    detailOpenIdRef.current = appt.id
    if (!opts?.keepBackStack) setDetailApptBackStack([])
    setExpandedHistoryId(null)
    setDetailAppt(appt)
    setDetailTab('appt')
    setDetailNotes(appt.notes || '')
    setEditingNotes(false)
    setDetailRescheduleDate(appt.appointment_date)
    setDetailRescheduleTime(appt.appointment_time)
    setDetailGroomer(appt.assigned_groomer || '')
    setDetailBather(appt.assigned_bather || '')
    setDetailPayAmount(appt.payment_amount || '')
    setDetailTipAmount(appt.tip_amount || '')
    setDetailPayMethod(appt.payment_method || 'cash')
    setDetailPayStatus(appt.payment_status || 'unpaid')
    // $0 is a real saved total (100%-off coupon), so check for null/empty, not falsy
    const hasSavedAmount = appt.payment_amount != null && String(appt.payment_amount) !== ''
    setTotalSaved(hasSavedAmount)
    // Restore saved discount state (persisted by record-payment)
    const savedDiscountAmt = parseFloat((appt as { discount_amount?: string | null }).discount_amount || '') || 0
    // Restore the discount as a coupon selection (match by name, else by percent)
    if (savedDiscountAmt > 0) {
      const dLabel = (appt as { discount_label?: string | null }).discount_label || ''
      const dPct = parseFloat((appt as { discount_percent?: string | null }).discount_percent || '')
      const restored = restoreCoupons(dLabel, dPct, availableCoupons)
      setDetailCouponId(restored[0]?.id ?? null)
      setDetailCouponId2(restored[1]?.id ?? null)
    } else {
      // Booked from a promo link (e.g. ?promo=DOUBLE11) and not checked out
      // yet → pre-select that coupon so staff don't have to remember it.
      setDetailCouponId(promoCouponFor(appt as { promo_code?: string | null; payment_status?: string | null }, availableCoupons)?.id ?? null)
      setDetailCouponId2(null)
    }
    // Detect whether this customer has a previous PAID appointment (returning).
    setDetailHasPriorPaid(null) // unknown until the lookup resolves
    if (appt.pets?.id) {
      fetch(`/api/groomer/last-payment?pet_id=${appt.pets.id}&exclude_id=${appt.id}`)
        .then(r => r.json()).then(d => {
          setDetailHasPriorPaid(!!d?.amount)
          // Not priced yet and the dog has been here before → pre-select last visit's size/price (a suggestion,
          // not saved until staff saves it). Only if the staff hasn't already picked something in the meantime.
          if (!appt.payment_amount && d?.amount && detailOpenIdRef.current === appt.id) {
            const tiers = (services.find(sv => sv.id === appt.service)?.tiers ?? []) as { label: string; price: string }[]
            const sameTier = d.size_tier ? tiers.find(t => t.label === d.size_tier && t.price) : undefined
            if (sameTier) {
              setDetailBasePrice(prev => prev || sameTier.price)
              setDetailBaseTier(prev => prev || sameTier.label)
              setTotalSaved(false)
            } else if (d.service === appt.service) {
              setDetailBasePrice(prev => prev || String(d.amount))
              setTotalSaved(false)
            }
          }
        }).catch(() => {})
    }
    // Load saved add-ons from notes_list (is_addon: true entries)
    const savedAddOns = (appt.notes_list ?? [])
      .filter((n: { is_addon?: boolean }) => n.is_addon)
      .map((n: { id: string; text: string; price?: string }) => ({ id: n.id, name: n.text, price: n.price ?? '' }))
    setDetailAddOns(savedAddOns)
    setDetailAddonDraft({ text: '', price: '' })
    // Base price = total minus add-ons. payment_amount is post-discount, so add
    // the saved discount back to reconstruct the pre-discount base — the toggle
    // (restored above) then re-derives the same discounted total.
    if (hasSavedAmount) {
      const addonTotal = savedAddOns.reduce((s: number, a: { price: string }) => s + (parseFloat(a.price) || 0), 0)
      const base = parseFloat(String(appt.payment_amount)) + savedDiscountAmt - addonTotal
      setDetailBasePrice(base > 0 ? base.toString() : String(appt.payment_amount))
    } else {
      setDetailBasePrice('')
    }
    // Restore the saved size tier so the exact tile re-highlights (even when
    // multiple sizes share the same price).
    setDetailBaseTier((appt as { size_tier?: string | null }).size_tier || '')
    setDetailEditTiersMode(false)
    setDetailEditTiers([])
    setNoteTranslations(null)
    setDetailClient(null)
    setDetailFutureAppts([])
    setShowRescheduleInputs(false)

    // Fetch this pet's tags fresh each time the popup opens
    setDetailPetTags([])
    if (appt.pets?.id) {
      fetch(`/api/admin/pet-tags?pet_id=${appt.pets.id}`)
        .then(r => r.json())
        .then(d => setDetailPetTags((d.tags ?? []) as PetTag[]))
        .catch(() => {/**/})
    }

    // Fetch full client record (address, pickups, etc.)
    setDetailClientLoading(true)
    try {
      const res = await fetch(`/api/admin/clients?phone=${appt.client_phone}`)
      const data = await res.json()
      setDetailClient((data.clients || [])[0] ?? null)
    } catch {/**/}
    finally { setDetailClientLoading(false) }

    // Fetch upcoming appointments for this client
    setDetailFutureLoading(true)
    try {
      const res = await fetch(`/api/admin/appointments?status=client&clientPhone=${appt.client_phone}`)
      const data = await res.json()
      setDetailFutureAppts((data.appointments || []).filter((a: Appointment) => a.id !== appt.id))
    } catch {/**/}
    finally { setDetailFutureLoading(false) }
  }

  // Drilling into a past visit from the History tab: remember what we were
  // looking at so "← Back" can return to it instead of leaving a dead end.
  const viewHistoryAppt = (appt: Appointment) => {
    setDetailApptBackStack(prev => detailAppt ? [...prev, detailAppt] : prev)
    openApptDetail(appt, { keepBackStack: true })
  }
  const goBackDetailAppt = () => {
    setDetailApptBackStack(prev => {
      if (prev.length === 0) return prev
      const next = prev[prev.length - 1]
      openApptDetail(next, { keepBackStack: true })
      return prev.slice(0, -1)
    })
  }
  const closeDetailAppt = () => {
    setDetailAppt(null)
    setDetailApptBackStack([])
  }

  const detailHandleAction = async (action: 'confirm' | 'decline' | 'start' | 'complete') => {
    if (!detailAppt) return
    setDetailActionLoading(action)
    try {
      const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const data = await res.json()
      if (data.success) {
        const newStatus = action === 'confirm' ? 'confirmed' : action === 'decline' ? 'cancelled' : action === 'start' ? 'in_progress' : 'completed'
        setDetailAppt(prev => prev ? { ...prev, status: newStatus } : prev)
        setAppointments(prev => prev.map(a => a.id === detailAppt.id ? { ...a, status: newStatus } : a))
        setCalendarAppts(prev => prev.map(a => a.id === detailAppt.id ? { ...a, status: newStatus } : a))
        setCalDayAppts(prev => prev.map(a => a.id === detailAppt.id ? { ...a, status: newStatus } : a))
        showToast(action === 'confirm' ? '✓ Confirmed! SMS sent.' : action === 'decline' ? 'Declined.' : action === 'start' ? 'Checked in!' : 'Completed!')
        if (action === 'confirm' || action === 'decline') setDetailAppt(null)
      }
    } catch {/**/}
    finally { setDetailActionLoading(null) }
  }

  const detailUpdateGroomingStatus = async (newStatus: string) => {
    if (!detailAppt) return
    // Already picked up? Moving it back re-opens it — make sure that's on purpose.
    const wasOut = !!(detailAppt.checked_out_at || detailAppt.grooming_status === 'done')
    if (wasOut && newStatus !== 'done' && !confirm('This appointment was already checked out. Re-open it and restart grooming?\n這個預約已經取走了，確定要重新開始嗎？')) return
    setDetailActionLoading('grooming-' + newStatus)
    try {
      const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'grooming-status', grooming_status: newStatus, confirm_reopen: true }),
      })
      const data = await res.json()
      if (data.success) {
        const now = new Date().toISOString()
        setDetailAppt(prev => prev ? { ...prev, grooming_status: newStatus, grooming_status_updated_at: now } : prev)
        setGroomingAppts(prev => prev.map(a => a.id === detailAppt.id ? { ...a, grooming_status: newStatus, grooming_status_updated_at: now } : a))
        if (newStatus === 'ready') showToast('📱 SMS sent — pet is ready!')
        if (newStatus === 'done') showToast('🎉 Checked out!')
      }
    } catch {/**/}
    finally { setDetailActionLoading(null) }
  }

  const saveDetailNotes = async () => {
    if (!detailAppt) return
    setSavingDetailNotes(true)
    try {
      const newNote: NoteEntry = {
        id: crypto.randomUUID(),
        text: noteInputRef.current?.value?.trim() ?? '',
        author: noteAuthor || 'Staff',
        created_at: new Date().toISOString(),
        notes_english: noteTranslations?.detected !== 'english' ? (noteTranslations?.english ?? null) : null,
        notes_chinese: noteTranslations?.detected !== 'traditional' ? (noteTranslations?.traditional ?? null) : null,
      }

      const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add-note', note: newNote }),
      })
      const data = await res.json()

      if (!res.ok || data.error) {
        showToast('⚠️ Could not save note')
        return
      }

      setDetailAppt(prev => prev ? {
        ...prev,
        notes_list: data.notes_list,
      } : prev)
      setDetailNotes('')
      setNoteTranslations(null)
      setEditingNotes(false)
      showToast('✓ Note saved!')
    } catch {
      showToast('⚠️ Could not save note')
    }
    finally { setSavingDetailNotes(false) }
  }

  const deleteNote = async (noteId: string) => {
    if (!detailAppt) return
    setSavingDetailNotes(true)
    try {
      // Handle legacy note deletion differently
      const action = noteId === '__legacy__' ? 'delete-legacy-note' : 'delete-note'
      const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, noteId }),
      })
      const data = await res.json()
      if (!res.ok || data.error) { showToast('⚠️ Could not delete note'); return }

      // Update state based on what was deleted
      if (noteId === '__legacy__') {
        setDetailAppt(prev => prev ? { ...prev, notes: null, notes_english: null, notes_chinese: null, notes_author: null, notes_updated_at: null } : prev)
      } else {
        setDetailAppt(prev => prev ? { ...prev, notes_list: data.notes_list } : prev)
      }
      showToast('🗑️ Note deleted')
    } catch { showToast('⚠️ Could not delete note') }
    finally { setSavingDetailNotes(false) }
  }

  // Auto-translate notes after user stops typing (800ms debounce)
  const triggerAutoTranslate = useCallback((text: string) => {
    if (noteTranslateTimerRef.current) clearTimeout(noteTranslateTimerRef.current)
    if (!text.trim()) { setNoteTranslations(null); return }
    noteTranslateTimerRef.current = setTimeout(async () => {
      setTranslatingNotes(true)
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        })
        const data = await res.json()
        if (data.english !== undefined || data.traditional !== undefined) {
          setNoteTranslations({
            english: data.english || '',
            traditional: data.traditional || '',
            simplified: data.simplified || '',
            detected: data.detected || 'unknown',
          })
        } else {
          setToast('⚠️ Translation failed'); setTimeout(() => setToast(null), 3000)
        }
      } catch {
        setToast('⚠️ Translation unavailable'); setTimeout(() => setToast(null), 3000)
      } finally {
        setTranslatingNotes(false)
      }
    }, 800)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Re-translate an existing note (for fixing bad translations)
  const retranslateNote = async (noteId: string, text: string) => {
    if (!detailAppt) return
    setSavingDetailNotes(true)
    try {
      const tRes = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })
      const tData = await tRes.json()
      if (!tData.english && !tData.traditional) {
        showToast('⚠️ Translation failed')
        return
      }
      const newEnglish = tData.detected !== 'english' ? (tData.english || null) : null
      const newChinese = tData.detected !== 'traditional' ? (tData.traditional || null) : null

      if (noteId === '__legacy__') {
        // Update legacy note translations
        const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'update-notes', notes: text, notes_english: newEnglish, notes_chinese: newChinese }),
        })
        if (res.ok) {
          setDetailAppt(prev => prev ? { ...prev, notes_english: newEnglish, notes_chinese: newChinese } : prev)
          showToast('✓ Re-translated!')
        }
      } else {
        // Update note in notes_list
        const updatedList = (detailAppt.notes_list ?? []).map(n =>
          n.id === noteId ? { ...n, notes_english: newEnglish, notes_chinese: newChinese } : n
        )
        const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'update-note-translations', noteId, notes_english: newEnglish, notes_chinese: newChinese }),
        })
        if (res.ok) {
          setDetailAppt(prev => prev ? { ...prev, notes_list: updatedList } : prev)
          showToast('✓ Re-translated!')
        }
      }
    } catch { showToast('⚠️ Could not re-translate') }
    finally { setSavingDetailNotes(false) }
  }

  const saveStaffAssignment = async () => {
    if (!detailAppt) return
    setSavingStaff(true)
    try {
      const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'assign-staff', assigned_groomer: detailGroomer, assigned_bather: null }),
      })
      const data = await res.json()
      if (data.success) {
        setDetailAppt(prev => prev ? { ...prev, assigned_groomer: detailGroomer || null, assigned_bather: null } : prev)
        setAppointments(prev => prev.map(a => a.id === detailAppt.id ? { ...a, assigned_groomer: detailGroomer || null, assigned_bather: null } : a))
        setCalendarAppts(prev => prev.map(a => a.id === detailAppt.id ? { ...a, assigned_groomer: detailGroomer || null, assigned_bather: null } : a))
        showToast('Staff assigned!')
        if (tab === 'requests') setDetailAppt(null)
      }
    } catch {/**/}
    finally { setSavingStaff(false) }
  }

  // "Recent Confirmed" staff calendar — one-click assign: pick an unassigned
  // confirmed appointment, then click a staff member's column to assign them
  // as both groomer and bather (the common case for a solo walk-in service).
  const minToHHMM = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`

  // "Recent Confirmed" — save/clear a one-day hours override for a staff member (special_hours),
  // e.g. when they decide to leave early on a slow day. Never touches their normal work_hours.
  const saveTodaysHours = async (staffId: string, dayStr: string, start: string, end: string) => {
    setSavingHours(true)
    try {
      const s = staff.find(st => st.id === staffId)
      const newSpecial = { ...(s?.special_hours || {}), [dayStr]: { start, end } }
      const res = await fetch(`/api/admin/staff/${staffId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ special_hours: newSpecial }),
      })
      const data = await res.json()
      if (data.success) {
        setStaff(prev => prev.map(st => st.id === staffId ? { ...st, special_hours: newSpecial } : st))
        showToast('✓ Hours updated')
      } else {
        showToast('⚠️ Failed to save hours')
      }
    } catch { showToast('⚠️ Error saving hours') }
    finally { setSavingHours(false); setEditingHoursStaffId(null) }
  }

  const resetTodaysHours = async (staffId: string, dayStr: string) => {
    setSavingHours(true)
    try {
      const s = staff.find(st => st.id === staffId)
      const newSpecial = { ...(s?.special_hours || {}) }
      delete newSpecial[dayStr]
      const res = await fetch(`/api/admin/staff/${staffId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ special_hours: newSpecial }),
      })
      const data = await res.json()
      if (data.success) {
        setStaff(prev => prev.map(st => st.id === staffId ? { ...st, special_hours: newSpecial } : st))
        showToast('✓ Reset to regular hours')
      } else {
        showToast('⚠️ Failed to reset')
      }
    } catch { showToast('⚠️ Error') }
    finally { setSavingHours(false); setEditingHoursStaffId(null) }
  }

  const quickAssignStaff = async (apptId: string, staffName: string) => {
    setStaffCalAssigning(apptId)
    try {
      const res = await fetch(`/api/admin/appointments/${apptId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'assign-staff', assigned_groomer: staffName, assigned_bather: null }),
      })
      const data = await res.json()
      if (data.success) {
        setAppointments(prev => prev.map(a => a.id === apptId ? { ...a, assigned_groomer: staffName, assigned_bather: null } : a))
        refreshCalDayAppts()
        showToast(`✓ Assigned to ${staffName}`)
      } else {
        showToast('⚠️ Assign failed')
      }
    } catch { showToast('⚠️ Assign error') }
    finally {
      setStaffCalAssigning(null)
      setStaffCalSelectingId(null)
    }
  }

  const rescheduleAppointment = async () => {
    if (!detailAppt || !detailRescheduleDate || !detailRescheduleTime) return
    setSavingReschedule(true)
    try {
      const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reschedule', appointment_date: detailRescheduleDate, appointment_time: detailRescheduleTime }),
      })
      const data = await res.json()
      if (data.success) {
        const updater = (a: Appointment) =>
          a.id === detailAppt.id
            ? { ...a, appointment_date: detailRescheduleDate, appointment_time: detailRescheduleTime, status: 'pending', groomer_confirmed: false }
            : a
        setDetailAppt(prev => prev ? { ...prev, appointment_date: detailRescheduleDate, appointment_time: detailRescheduleTime, status: 'pending', groomer_confirmed: false } : prev)
        setAppointments(prev => prev.map(updater))
        setCalendarAppts(prev => prev.map(updater))
        setCalDayAppts(prev => prev.map(updater))
        refreshCalDayAppts()
        showToast('✓ Rescheduled! Groomer needs to re-confirm.')
      } else {
        showToast('⚠️ Reschedule failed')
      }
    } catch { showToast('⚠️ Reschedule error') }
    finally { setSavingReschedule(false) }
  }

  const savePayment = async () => {
    if (!detailAppt) return
    setSavingPayment(true)
    try {
      const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'record-payment', payment_amount: detailPayAmount, tip_amount: detailTipAmount, payment_method: detailPayMethod, payment_status: detailPayStatus }),
      })
      const data = await res.json()
      if (data.success) {
        setDetailAppt(prev => prev ? { ...prev, payment_amount: detailPayAmount || null, tip_amount: detailTipAmount || null, payment_method: detailPayMethod, payment_status: detailPayStatus } : prev)
        setAppointments(prev => prev.map(a => a.id === detailAppt.id ? { ...a, payment_amount: detailPayAmount || null, tip_amount: detailTipAmount || null, payment_method: detailPayMethod, payment_status: detailPayStatus } : a))
        showToast(detailPayStatus === 'paid' ? '✓ Payment recorded!' : 'Payment updated.')
      }
    } catch {/**/}
    finally { setSavingPayment(false) }
  }

  const addStaff = async () => {
    if (!newStaffName.trim()) return
    await fetch('/api/admin/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newStaffName, role: newStaffRole }),
    })
    setNewStaffName('')
    fetchSettings()
  }

  const toggleStaff = async (id: string, is_active: boolean) => {
    await fetch(`/api/admin/staff/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active }),
    })
    fetchSettings()
  }

  const saveServices = async () => {
    // Save full services (with tiers + duration)
    await fetch('/api/admin/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'services', value: JSON.stringify(services) }),
    })
    // Also save derived pricing map for backward compat with detail panel
    const pricingMap: Record<string, { label: string; price: string }[]> = {}
    services.forEach(svc => { if (svc.tiers) pricingMap[svc.id] = svc.tiers })
    await fetch('/api/admin/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'service_pricing', value: JSON.stringify(pricingMap) }),
    })
    setServicesSaved(true)
    setTimeout(() => setServicesSaved(false), 2000)
  }

  const deleteAppointment = async (id: string) => {
    setDeletingApptId(id)
    try {
      const res = await fetch(`/api/admin/appointments/${id}`, { method: 'DELETE' })
      const data = await res.json()
      if (data.success) {
        setDetailAppt(null)
        setAppointments(prev => prev.filter(a => a.id !== id))
        setCalendarAppts(prev => prev.filter(a => a.id !== id))
        setCalDayAppts(prev => prev.filter(a => a.id !== id))
        showToast('Appointment deleted.')
      } else {
        showToast('⚠️ Delete failed')
      }
    } catch { showToast('⚠️ Delete error') }
    finally { setDeletingApptId(null) }
  }

  // Undo a mistaken "No Show" click — restores the appointment (as completed
  // if grooming actually happened, otherwise as a normal confirmed
  // appointment) and reverses the client's no_show_count increment.
  const restoreNoShow = async (id: string) => {
    setRestoringNoShowId(id)
    try {
      const res = await fetch(`/api/admin/appointments/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'undo-no-show' }),
      })
      const data = await res.json()
      if (data.success) {
        const updater = (a: Appointment) => a.id === id ? { ...a, status: data.status, cancelled_at: null } : a
        setDetailAppt(prev => prev && prev.id === id ? { ...prev, status: data.status, cancelled_at: null } : prev)
        setAppointments(prev => prev.map(updater))
        setNoShowAppts(prev => prev.filter(a => a.id !== id))
        showToast('✓ Restored — no longer marked as a no-show')
      } else {
        showToast('⚠️ Restore failed')
      }
    } catch { showToast('⚠️ Restore error') }
    finally { setRestoringNoShowId(null) }
  }

  // staff = block only this person (their column); null = the whole store
  const blockTimeSlot = async (date: string, time: string, reason: string, staff: string | null = null) => {
    setSavingBlock(true)
    try {
      const res = await fetch('/api/admin/blocked-times', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, time, reason: reason || null, staff }),
      })
      const data = await res.json()
      if (data.success) {
        setBlockedTimes(prev => [...prev.filter(b => !(b.date === date && b.time === time && (b.staff || null) === staff)), { date, time, reason: reason || null, ...(staff ? { staff } : {}) }])
        setBlockingSlot(null)
        setBlockReason('')
        showToast(staff ? `Blocked for ${staff.split(' ')[0]}.` : 'Time slot blocked for the whole store.')
      }
    } catch { showToast('⚠️ Error blocking slot') }
    finally { setSavingBlock(false) }
  }

  const unblockTimeSlot = async (date: string, time: string, staff: string | null = null) => {
    try {
      const res = await fetch('/api/admin/blocked-times', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, time, staff }),
      })
      const data = await res.json()
      if (data.success) {
        setBlockedTimes(prev => prev.filter(b => !(b.date === date && b.time === time && (b.staff || null) === (staff || null))))
        showToast('Time slot unblocked.')
      }
    } catch { showToast('⚠️ Error unblocking') }
  }

  const lookupClientByPhone = useCallback(async (phone: string) => {
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 7) return
    setAddApptPhoneLooking(true)
    try {
      // Fetch all formats in parallel — much faster than sequential
      const formats = [
        digits,
        digits.length === 10 ? `(${digits.slice(0,3)}) ${digits.slice(3,6)}-${digits.slice(6)}` : null,
        digits.length === 10 ? `${digits.slice(0,3)}-${digits.slice(3,6)}-${digits.slice(6)}` : null,
        digits.length === 10 ? `+1${digits}` : null,
      ].filter(Boolean) as string[]

      const results = await Promise.all(
        formats.map(fmt =>
          fetch(`/api/admin/clients?phone=${encodeURIComponent(fmt)}`).then(r => r.json()).catch(() => ({ clients: [] }))
        )
      )

      let client = null
      for (const data of results) {
        if (data.clients && data.clients.length > 0) {
          const named = data.clients.find((c: {name:string}) => c.name && c.name.replace(/\D/g,'').length !== 10)
          client = named ?? data.clients[0]
          break
        }
      }

      if (client) {
        const displayName = client.name && client.name.replace(/\D/g,'').length === 10 ? '(name not on file)' : client.name
        setAddApptClientData({ name: displayName, pets: client.pets || [] })
        setAddApptClientName(displayName)
        if (client.pets?.length === 1) {
          setAddApptPetId(client.pets[0].id)
          setAddApptPetName(client.pets[0].name)
        }
      } else {
        setAddApptClientData(null)
        setAddApptClientName('')
        setAddApptFirstName(''); setAddApptLastName('')
      }
    } catch {/**/}
    finally { setAddApptPhoneLooking(false) }
  }, [])

  const clearAddApptForm = () => {
    setAddingApptSlot(null)
    setAddApptPhone(''); setAddApptClientName(''); setAddApptFirstName(''); setAddApptLastName(''); setAddApptEmail('')
    setAddApptPetId(''); setAddApptPetName(''); setAddApptBreed(''); setAddApptWeight('')
    setAddApptVaccine('pending'); setAddApptClientData(null)
    setAddApptExtraPets([])
  }

  // Adds another dog (same client, same requested time) to this booking — up to 3
  // dogs total. Their real start times are computed together at submit time.
  const addExtraApptPet = () => {
    setAddApptExtraPets(prev => prev.length >= 2 ? prev : [...prev, { petId: '', petName: '', breed: '', weight: '', service: addApptService }])
  }
  const removeExtraApptPet = (idx: number) => {
    setAddApptExtraPets(prev => prev.filter((_, i) => i !== idx))
  }
  const updateExtraApptPet = (idx: number, patch: Partial<{ petId: string; petName: string; breed: string; weight: string; service: string }>) => {
    setAddApptExtraPets(prev => prev.map((p, i) => i === idx ? { ...p, ...patch } : p))
  }

  const submitQuickAddAppt = async () => {
    if (!addingApptSlot || !addApptPhone || (!addApptPetId && !addApptPetName)) return
    const blockedHit = blockedEntryFor(addApptPhone)
    if (blockedHit && !confirm(`🚫 This client is on the BLOCK LIST${blockedHit.reason ? `:\n“${blockedHit.reason}”` : '.'}\n\nBook anyway?`)) return
    const extras = addApptExtraPets.filter(p => p.petId || p.petName)
    setAddApptSaving(true)
    try {
      // For a single dog, keep the exact existing behavior: book right at the
      // requested slot. For 2-3 dogs booked together, first confirm every dog can
      // actually be fitted somewhere within 1 hour of the requested time against
      // real groomer capacity (existing bookings + each other) — then book each
      // dog at its own real assigned time, linked by a shared group_id so staff
      // see them together and can assign final staffing as a group.
      let groupId: string | null = null
      let assignedTimes: string[] = [addingApptSlot.time]

      if (extras.length > 0) {
        const dogsPayload = [
          { service: addApptService, size_tier: addApptWeight || null },
          ...extras.map(p => ({ service: p.service, size_tier: p.weight || null })),
        ]
        const feasRes = await fetch('/api/slots/group', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: addingApptSlot.date, dogs: dogsPayload }),
        })
        const feasData = await feasRes.json()
        const assignment = feasRes.ok ? feasData.assignments?.[addingApptSlot.time] : null
        if (!assignment) {
          showToast('⚠️ Not enough real groomer capacity for all dogs within 1 hour of this time — try a different time.')
          setAddApptSaving(false)
          return
        }
        assignedTimes = [...assignment]
          .sort((a: { index: number }, b: { index: number }) => a.index - b.index)
          .map((a: { start: string }) => a.start)
        groupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
      }

      const dogsToSubmit: { petId: string | null; petName: string; breed: string | null; weight: string | null; vaccineStatus: string; service: string }[] = [
        { petId: addApptPetId || null, petName: addApptPetName, breed: addApptBreed || null, weight: addApptWeight || null, vaccineStatus: addApptVaccine, service: addApptService },
        ...extras.map(p => ({ petId: p.petId || null, petName: p.petName, breed: p.breed || null, weight: p.weight || null, vaccineStatus: 'pending', service: p.service })),
      ]

      let anyNewClient = false
      for (let i = 0; i < dogsToSubmit.length; i++) {
        const dog = dogsToSubmit[i]
        const res = await fetch('/api/admin/appointments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: addApptPhone,
            clientName: `${addApptFirstName.trim()} ${addApptLastName.trim()}`.trim() || addApptClientName || addApptPhone,
            email: addApptEmail || null,
            petId: dog.petId,
            petName: dog.petName,
            breed: dog.breed,
            weight: dog.weight,
            vaccineStatus: dog.vaccineStatus,
            service: dog.service,
            date: addingApptSlot.date,
            time: assignedTimes[i] || addingApptSlot.time,
            groupId,
          }),
        })
        const data = await res.json()
        if (!data.success) {
          showToast('⚠️ ' + (data.error || 'Error adding appointment') + (i > 0 ? ` (dog ${i + 1})` : ''))
          setAddApptSaving(false)
          return
        }
        if (data.newClientCreated) anyNewClient = true
      }

      clearAddApptForm()
      if (anyNewClient) {
        // New client — send to New Client Intake so admin can complete their profile
        showToast('🆕 New client added! Complete their profile in New Client Intake.')
        setTab('intake')
        fetchAppointments('pending')
      } else {
        showToast(groupId ? `✓ ${dogsToSubmit.length} appointments added!` : '✓ Appointment added!')
        fetchCalendar()
      }
    } catch { showToast('⚠️ Error adding appointment') }
    finally { setAddApptSaving(false) }
  }

  const updateVaccineStatus = async (clientPhone: string, petId: string, status: string) => {
    setSavingVaccineId(petId)
    try {
      const res = await fetch(`/api/admin/pets/${petId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vaccine_status: status }),
      })
      const data = await res.json()
      if (data.success || !data.error) {
        setClients(prev => prev.map(c => c.phone === clientPhone
          ? { ...c, pets: c.pets.map(p => p.id === petId ? { ...p, vaccine_status: status } : p) }
          : c))
        setEditingVaccineId(null)
        showToast('Vaccine status updated!')
      } else {
        showToast('⚠️ Update failed')
      }
    } catch { showToast('⚠️ Update error') }
    finally { setSavingVaccineId(null) }
  }

  const WEIGHT_OPTIONS = [
    'Small (under 15 lbs)',
    'Medium (16–30 lbs)',
    'Large (31–50 lbs)',
    'XL (51–70 lbs)',
  ]

  const updatePetWeight = async (petId: string, weight: string, clientPhone?: string) => {
    setSavingWeightId(petId)
    try {
      const res = await fetch(`/api/admin/pets/${petId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weight }),
      })
      const data = await res.json()
      if (data.success || !data.error) {
        // Update clients list
        if (clientPhone) {
          setClients(prev => prev.map(c => c.phone === clientPhone
            ? { ...c, pets: c.pets.map(p => p.id === petId ? { ...p, weight } : p) }
            : c))
        }
        // Update appointment popup pet if it's the same pet
        setDetailAppt(prev => prev && prev.pets?.id === petId
          ? { ...prev, pets: { ...prev.pets!, weight } }
          : prev)
        // Update appointments list
        setAppointments(prev => prev.map(a => a.pets?.id === petId
          ? { ...a, pets: { ...a.pets!, weight } }
          : a))
        setEditingWeightId(null)
        setEditingApptWeight(false)
        showToast('✓ Weight updated')
      } else {
        showToast('⚠️ Failed to update weight')
      }
    } catch { showToast('⚠️ Update error') }
    finally { setSavingWeightId(null) }
  }

  const updatePetName = async (petId: string, name: string, clientPhone?: string) => {
    const trimmed = name.trim()
    if (!trimmed) { setEditingApptName(false); return }
    setSavingNameId(petId)
    try {
      const res = await fetch(`/api/admin/pets/${petId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      })
      const data = await res.json()
      if (data.success || !data.error) {
        if (clientPhone) {
          setClients(prev => prev.map(c => c.phone === clientPhone
            ? { ...c, pets: c.pets.map(p => p.id === petId ? { ...p, name: trimmed } : p) }
            : c))
        }
        setDetailAppt(prev => prev && prev.pets?.id === petId ? { ...prev, pets: { ...prev.pets!, name: trimmed } } : prev)
        setAppointments(prev => prev.map(a => a.pets?.id === petId ? { ...a, pets: { ...a.pets!, name: trimmed } } : a))
        setEditingApptName(false)
        showToast('✓ Pet name updated')
      } else {
        showToast('⚠️ Failed to update name')
      }
    } catch { showToast('⚠️ Update error') }
    finally { setSavingNameId(null) }
  }

  const deletePet = async (clientPhone: string, petId: string) => {
    setDeletingPetId(petId)
    try {
      const res = await fetch(`/api/admin/pets/${petId}`, { method: 'DELETE' })
      const data = await res.json()
      if (data.success) {
        setClients(prev => prev.map(c => c.phone === clientPhone
          ? { ...c, pets: c.pets.filter(p => p.id !== petId) }
          : c))
        showToast('Pet profile deleted.')
      } else {
        showToast('⚠️ Delete failed')
      }
    } catch { showToast('⚠️ Delete error') }
    finally { setDeletingPetId(null) }
  }

  const fetchVaccineRecords = useCallback(async (showAll?: boolean) => {
    setVaccineLoading(true)
    setVaccineError(null)
    try {
      const url = (showAll ?? vaccineShowAll) ? '/api/admin/vaccines?all=true' : '/api/admin/vaccines'
      const res = await fetch(url)
      const data = await res.json()
      if (data.error) { setVaccineError(data.error); return }
      const records = data.records ?? []
      setVaccineRecords(records)
      setVaccineCount(records.filter((r: VaccineRecord) => !r.verified).length)
      // Pre-fill per-row expiry values from existing pet data
      const map: Record<string, string> = {}
      records.forEach((r: VaccineRecord) => { if (r.pets?.id) map[r.pets.id] = r.pets.vaccine_expiry || '' })
      setRowExpiryValues(map)
    } catch (e) { setVaccineError(String(e)) }
    finally { setVaccineLoading(false) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaccineShowAll])

  const saveVaccineExpiry = async (petId: string, expiry: string) => {
    setSavingExpiry(true)
    try {
      const res = await fetch(`/api/admin/pets/${petId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vaccine_expiry: expiry || null }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      // Update local vaccine records list
      setVaccineRecords(prev => prev.map(r =>
        r.pets?.id === petId ? { ...r, pets: r.pets ? { ...r.pets, vaccine_expiry: expiry || null } : r.pets } : r
      ))
      // Update local clients list if loaded
      setClients(prev => prev.map(c => ({
        ...c,
        pets: c.pets.map(p => p.id === petId ? { ...p, vaccine_expiry: expiry || null } : p),
      })))
      setExpiryEditing(null)
      showToast(expiry ? `✓ Expiry set to ${new Date(expiry + 'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}` : '✓ Expiry cleared')
    } catch { showToast('⚠️ Failed to save expiry date') }
    finally { setSavingExpiry(false) }
  }

  const approveVaccineRecord = async (recordId: string) => {
    setApprovingId(recordId)
    try {
      const res = await fetch('/api/admin/vaccines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recordId }),
      })
      const data = await res.json()
      if (data.success) {
        setVaccineRecords(prev => prev.filter(r => r.id !== recordId))
        setVaccineCount(prev => Math.max(0, prev - 1))
        showToast('✓ Vaccine record approved!')
      } else {
        showToast('⚠️ Approval failed')
      }
    } catch { showToast('⚠️ Approval error') }
    finally { setApprovingId(null) }
  }

  const fetchSettings = useCallback(async () => {
    setSettingsLoading(true)
    const [sRes, bRes, staffRes, tagsRes] = await Promise.all([
      fetch('/api/admin/settings'),
      fetch('/api/admin/blocked-dates'),
      fetch('/api/admin/staff'),
      fetch('/api/admin/tags'),
    ])
    const sData = await sRes.json(); const bData = await bRes.json(); const staffData = await staffRes.json()
    try { const tagsData = await tagsRes.json(); setTags(tagsData.tags || []) } catch {/**/}
    const s = sData.settings || {}
    if (s.timezone) setTimezone(s.timezone)
    if (s.open_days) { try { setOpenDays(JSON.parse(s.open_days)) } catch {/**/} }
    if (s.special_open_dates) { try { setSpecialOpenDates(JSON.parse(s.special_open_dates)) } catch {/**/} }
    if (s.open_time) setOpenTime(s.open_time)
    if (s.close_time) setCloseTime(s.close_time)
    if (s.appointment_interval) setAppointmentInterval(parseInt(s.appointment_interval) as 15 | 30)
    if (s.services) {
      try {
        const loadedSvcs: ServiceDef[] = JSON.parse(s.services)
        // Merge tiers from service_pricing if this service doesn't have them yet (old format)
        let pricingMap: Record<string, { label: string; price: string }[]> = {}
        if (s.service_pricing) { try { pricingMap = JSON.parse(s.service_pricing) } catch {/**/} }
        setServices(loadedSvcs.map(svc => ({
          ...svc,
          // Normalize visible to explicit boolean so future saves always write true/false
          visible: svc.visible === false || (svc as {visible?:unknown}).visible === 'false' ? false : true,
          tiers: svc.tiers ?? pricingMap[svc.id] ?? DEFAULT_TIERS.map(t => ({...t})),
          category: inferServiceCategory(svc),
        })))
        // Also sync servicePricing state for detail panel compat
        if (s.service_pricing) {
          try {
            const loaded = JSON.parse(s.service_pricing)
            setServicePricing(prev => ({ ...prev, ...loaded }))
          } catch {/**/}
        }
      } catch {/**/}
    } else if (s.service_pricing) {
      try {
        const loaded = JSON.parse(s.service_pricing)
        setServicePricing(prev => ({ ...prev, ...loaded }))
      } catch {/**/}
    }
    setStaff(staffData.staff || [])
    setBlockedDates(bData.blocked_dates || [])
    setSettingsLoading(false)
  }, [])

  // Fetch payroll data (staff earnings, etc.)
  const fetchPayroll = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/staff')
      const data = await res.json()
      setStaff(data.staff || [])
    } catch { /* silent */ }
  }, [])

  // Generate payroll report based on date range and optional groomer filter
  const generatePayrollReport = useCallback(async (): Promise<PayrollReportData | null> => {
    if (!payrollStartDate || !payrollEndDate) {
      alert('Please select both start and end dates')
      return null
    }
    setActionLoading('payroll')
    setPayrollReport(null)
    try {
      const res = await fetch(`/api/admin/appointments?status=all`)
      const data = await res.json()
      const allAppts: any[] = data.appointments || []

      // Filter by date range and optional groomer. Deleted/cancelled appointments and
      // no-shows never happened as far as pay is concerned, so exclude both statuses.
      const appts = allAppts.filter((a: any) => {
        if (a.status === 'cancelled' || a.status === 'no_show') return false
        if (a.appointment_date < payrollStartDate || a.appointment_date > payrollEndDate) return false
        if (payrollSelectedGroomer && !sameStaff(a.assigned_groomer, payrollSelectedGroomer) && !sameStaff(a.helper_groomer, payrollSelectedGroomer)) return false
        return true
      })

      // Helper (partner) groomer: owner's commission/tip share on an appointment, and the cut the helper takes out of it.
      const ownerShare = (a: any) => {
        const m = a.assigned_groomer ? staff.find(s => sameStaff(s.name, a.assigned_groomer)) : null
        const d = a.appointment_date
        const comm = m ? commissionableAmount(parseFloat(a.payment_amount || '0'), parseFloat(a.discount_amount || '0'), a.discount_bearer) * ratesOn(m, d).commission / 100 : 0
        const tip = m ? parseFloat(a.tip_amount || '0') * ratesOn(m, d).tip / 100 : 0
        return { comm, tip, cut: helperCut(a, comm, tip) }
      }

      // ── Daily totals (all groomers combined for the filtered set) ──
      const byDate: Record<string, {appts: number; revenue: number; tips: number; commission: number; tipShare: number}> = {}
      appts.forEach((a: any) => {
        const d = a.appointment_date
        if (!byDate[d]) byDate[d] = { appts: 0, revenue: 0, tips: 0, commission: 0, tipShare: 0 }
        byDate[d].appts += 1
        if (a.payment_status === 'paid') {
          // revenue shown to staff is always the full pre-discount price; the
          // commission base depends on this appointment's discount_bearer
          // (see lib/commission.ts) and can differ from that revenue figure.
          const paymentAmount = parseFloat(a.payment_amount || '0')
          const discountAmount = parseFloat(a.discount_amount || '0')
          const rev = paymentAmount + discountAmount
          const commBase = commissionableAmount(paymentAmount, discountAmount, a.discount_bearer)
          const tip = parseFloat(a.tip_amount || '0')
          byDate[d].revenue += rev
          byDate[d].tips += tip
          // Look up this appointment's groomer rates
          const apptMember = a.assigned_groomer ? staff.find(s => sameStaff(s.name, a.assigned_groomer)) : null
          const cRate = apptMember ? ratesOn(apptMember, d).commission / 100 : 0
          const tRate = apptMember ? ratesOn(apptMember, d).tip / 100 : 0
          byDate[d].commission += commBase * cRate
          byDate[d].tipShare += tip * tRate
        }
      })
      const daily = Object.entries(byDate)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, v]) => ({ date, appts: v.appts, revenue: v.revenue, tips: v.tips, commission: v.commission, tipShare: v.tipShare }))

      // ── Hourly staff (pay type Hourly + an hourly rate): pay = clocked hours × rate, from the time clock ──
      const hourlyById: Record<string, { minutes: number; days: { date: string; minutes: number }[] }> = {}
      try {
        const tsRes = await fetch(`/api/admin/timesheet?from=${payrollStartDate}&to=${payrollEndDate}&_=${Date.now()}`, { cache: 'no-store' })
        const ts = await tsRes.json()
        ;(ts.report || []).forEach((r: any) => {
          hourlyById[r.staff_id] = { minutes: r.total_minutes || 0, days: (r.days || []).filter((d: any) => d.work_minutes > 0).map((d: any) => ({ date: d.date, minutes: d.work_minutes })) }
        })
      } catch { /* time clock unavailable — hourly pay shows as $0 */ }
      const hourlyRateOf = (m: any) => (m?.pay_type === 'hourly' && Number(m?.hourly_rate) > 0) ? Number(m.hourly_rate) : 0
      const hourlyFields = (m: any) => {
        const rate = hourlyRateOf(m)
        if (!rate) return {}
        const mins = hourlyById[m.id]?.minutes || 0
        // Same rule as the weekly Hourly Staff box: hours over 8 in a day at 1.5× (lib/hourlyPay.ts)
        return { hours: mins / 60, hourlyRate: rate, hourlyPay: hourlyPeriodPay(hourlyById[m.id]?.days || [], (dt: string) => hourlyRateOn(rate, m.hourly_rate_history, dt)).pay, /* each day at that day's rate */ hourlyDays: hourlyById[m.id]?.days || [] }
      }

      // ── Per-groomer totals for the period ──
      // Hourly staff (e.g. Amber) are paid weekly in their own section above — keep them out of this bi-weekly report.
      const groomersToShow = (payrollSelectedGroomer
        ? staff.filter(s => s.name === payrollSelectedGroomer)
        : staff).filter(s => !hourlyRateOf(s))

      const groomers = groomersToShow.map(member => {
        const memberAppts = appts.filter((a: any) => sameStaff(a.assigned_groomer, member.name))
        const helperJobsList = appts.filter((a: any) => sameStaff(a.helper_groomer, member.name) && !sameStaff(a.assigned_groomer, member.name) && a.payment_status === 'paid')
        const paidAppts = memberAppts.filter((a: any) => a.payment_status === 'paid')
        const revenue = paidAppts.reduce((s: number, a: any) => s + parseFloat(a.payment_amount || '0') + parseFloat(a.discount_amount || '0'), 0)
        const tips = memberAppts.reduce((s: number, a: any) => s + parseFloat(a.tip_amount || '0'), 0)
        // Commission / tip share use the rate in force on each appointment's date (rates can change mid-period).
        const commissionTotal = paidAppts.reduce((s: number, a: any) => s + commissionableAmount(parseFloat(a.payment_amount || '0'), parseFloat(a.discount_amount || '0'), a.discount_bearer) * ratesOn(member, a.appointment_date).commission / 100, 0)
        const tipShareTotal = memberAppts.reduce((s: number, a: any) => s + parseFloat(a.tip_amount || '0') * ratesOn(member, a.appointment_date).tip / 100, 0)
        const lastDay = (memberAppts.map((a: any) => a.appointment_date as string).sort().pop()) || ''
        // Helper adjustments: subtract what my helpers take from my own paid appointments, add what I earn helping others
        let helperOut = { comm: 0, tip: 0 }, helperIn = { comm: 0, tip: 0 }
        paidAppts.forEach((a: any) => { const c = ownerShare(a).cut; helperOut.comm += c.comm; helperOut.tip += c.tip })
        helperJobsList.forEach((a: any) => { const c = ownerShare(a).cut; helperIn.comm += c.comm; helperIn.tip += c.tip })
        return {
          name: member.name,
          helperJobs: helperJobsList.length,
          appts: memberAppts.length,
          revenue,
          tips,
          commission: commissionTotal - helperOut.comm + helperIn.comm,
          tipShare: tipShareTotal - helperOut.tip + helperIn.tip,
          commRate: ratesOn(member, lastDay || '9999-12-31').commission,
          // Rate changed mid-period → keep each date range so statements can list them
          rateSegments: (() => { const sg = rateSegments(member, memberAppts); return sg.length > 1 ? sg : undefined })(),
          tipRate: ratesOn(member, lastDay || '9999-12-31').tip,
          ...hourlyFields(member),
        }
      }).filter(g => g.appts > 0 || (g.helperJobs ?? 0) > 0 || (g.hourlyPay ?? 0) > 0 || payrollSelectedGroomer)

      // ── Per-groomer daily breakdown (for per-groomer PDF detail tables) ──
      const dailyByGroomer: Record<string, PayrollDailyRow[]> = {}
      const itemsByGroomer: Record<string, PayrollItemRow[]> = {}
      groomersToShow.forEach(member => {
        const mByDate: Record<string, {appts:number;revenue:number;tips:number;commission:number;tipShare:number}> = {}
        const memberItems: PayrollItemRow[] = []
        appts.filter((a: any) => sameStaff(a.assigned_groomer, member.name))
          .sort((a: any, b: any) => `${a.appointment_date} ${a.appointment_time || ''}`.localeCompare(`${b.appointment_date} ${b.appointment_time || ''}`))
          .forEach((a: any) => {
          const d = a.appointment_date
          const cRate = ratesOn(member, d).commission / 100
          const tRate = ratesOn(member, d).tip / 100
          if (!mByDate[d]) mByDate[d] = { appts: 0, revenue: 0, tips: 0, commission: 0, tipShare: 0 }
          mByDate[d].appts += 1
          let itAmount = 0, itComm = 0, itTip = 0
          if (a.payment_status === 'paid') {
            // revenue shown is always pre-discount; commission base depends
            // on this appointment's discount_bearer (lib/commission.ts).
            const paymentAmount = parseFloat(a.payment_amount || '0')
            const discountAmount = parseFloat(a.discount_amount || '0')
            const rev = paymentAmount + discountAmount
            const commBase = commissionableAmount(paymentAmount, discountAmount, a.discount_bearer)
            const tip = parseFloat(a.tip_amount || '0')
            mByDate[d].revenue += rev
            mByDate[d].tips += tip
            const cut = ownerShare(a).cut
            mByDate[d].commission += commBase * cRate - cut.comm
            mByDate[d].tipShare += tip * tRate - cut.tip
            itAmount = rev
            itComm = commBase * cRate - cut.comm
            itTip = tip * tRate - cut.tip
          }
          memberItems.push({
            date: d,
            dog: a.pets?.name || '—',
            breed: a.pets?.breed || '',
            service: serviceMap[a.service] ?? a.service ?? '',
            amount: itAmount, commission: itComm, tip: itTip, paid: a.payment_status === 'paid',
          })
        })
        // Helper income on other groomers' appointments
        appts.filter((a: any) => sameStaff(a.helper_groomer, member.name) && !sameStaff(a.assigned_groomer, member.name) && a.payment_status === 'paid').forEach((a: any) => {
          const d = a.appointment_date
          if (!mByDate[d]) mByDate[d] = { appts: 0, revenue: 0, tips: 0, commission: 0, tipShare: 0 }
          const cut = ownerShare(a).cut
          mByDate[d].commission += cut.comm
          mByDate[d].tipShare += cut.tip
          memberItems.push({ date: d, dog: `${a.pets?.name || '—'} (assist for ${a.assigned_groomer || '—'})`, breed: '', service: 'Assist', amount: 0, commission: cut.comm, tip: cut.tip, paid: true })
        })
        itemsByGroomer[member.name] = memberItems
        dailyByGroomer[member.name] = Object.entries(mByDate)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, v]) => ({ date, appts: v.appts, revenue: v.revenue, tips: v.tips, commission: v.commission, tipShare: v.tipShare }))
      })

      // Assist detail per groomer: who they paid ('by') and who they assisted ('for')
      const assistByGroomer: Record<string, PayrollAssistLine[]> = {}
      appts.filter((a: any) => a.helper_groomer && a.payment_status === 'paid').forEach((a: any) => {
        const cut = ownerShare(a).cut
        const amt = cut.comm + cut.tip
        const pet = (a.pets as { name?: string } | null)?.name ?? 'Pet'
        if (a.assigned_groomer) (assistByGroomer[canonicalStaffName(a.assigned_groomer, staff.map(s => s.name)) || ''] ||= []).push({ date: a.appointment_date, pet, kind: 'by', other: canonicalStaffName(a.helper_groomer, staff.map(s => s.name)) || '', amount: amt })
        ;(assistByGroomer[canonicalStaffName(a.helper_groomer, staff.map(s => s.name)) || ''] ||= []).push({ date: a.appointment_date, pet, kind: 'for', other: canonicalStaffName(a.assigned_groomer, staff.map(s => s.name)) || '—', amount: amt })
      })
      Object.values(assistByGroomer).forEach(l => l.sort((x, y) => x.date.localeCompare(y.date)))

      const report: PayrollReportData = { daily, groomers, dailyByGroomer, itemsByGroomer, assistByGroomer }
      setPayrollReport(report)
      setPayrollReportAt(new Date())
      return report
    } catch (e) {
      console.error(e)
      alert('Error generating payroll report')
      return null
    } finally {
      setActionLoading(null)
    }
  }, [payrollStartDate, payrollEndDate, payrollSelectedGroomer, staff])

  // Compute a bi-weekly payroll period (Sun→Sat, anchor 2026-05-24) and a default pay date
  const computePayrollPeriod = useCallback((which: 'next' | 'this' | 'last') => {
    const now = salonNow(); if (now.getHours() < 4) now.setDate(now.getDate() - 1)
    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const ANCHOR = new Date(2026, 4, 24), PERIOD = 14
    const days = Math.floor((now.getTime() - ANCHOR.getTime()) / 86400000)
    const periods = Math.floor(days / PERIOD)
    // "This Pay" = the most recently completed period (the one being paid now);
    // "Last Pay" = the period before that; "Next Pay" = the period currently in
    // progress (hasn't ended yet, so nothing to pay out on it yet).
    const offset = which === 'next' ? periods : which === 'last' ? periods - 2 : periods - 1
    const start = new Date(ANCHOR); start.setDate(ANCHOR.getDate() + offset * PERIOD)
    const end = new Date(start); end.setDate(start.getDate() + PERIOD - 1)
    // Default pay date: the first Friday after the period ends (period ends Sat → next Fri).
    const pay = new Date(end); do { pay.setDate(pay.getDate() + 1) } while (pay.getDay() !== 5)
    return { start: fmt(start), end: fmt(end), pay: fmt(pay) }
  }, [])

  // A calendar month for the Payroll tab: 'this' = current month, 'last' = previous month
  const computePayrollMonth = useCallback((which: 'this' | 'last') => {
    const now = salonNow(); if (now.getHours() < 4) now.setDate(now.getDate() - 1)
    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const m = now.getMonth() - (which === 'last' ? 1 : 0)
    const start = new Date(now.getFullYear(), m, 1)
    const end = new Date(now.getFullYear(), m + 1, 0)
    return { start: fmt(start), end: fmt(end) }
  }, [])

  // Pre-fill the most recently completed pay period (you run payroll after a
  // period ends), plus its default pay date, when entering the Payroll tab.
  useEffect(() => {
    if (tab !== 'payroll') return
    if (payrollStartDate && payrollEndDate) return
    const p = computePayrollPeriod('this')
    setPayrollStartDate(p.start); setPayrollEndDate(p.end)
    if (!payrollPayDate) setPayrollPayDate(p.pay)
  }, [tab, computePayrollPeriod, payrollStartDate, payrollEndDate, payrollPayDate])

  // Auto-generate the report when dates/groomer change, so export buttons stay available
  useEffect(() => {
    if (tab !== 'payroll') return
    if (!payrollStartDate || !payrollEndDate || !staff.length) return
    const t = setTimeout(() => { generatePayrollReport() }, 350)
    return () => clearTimeout(t)
  }, [tab, payrollStartDate, payrollEndDate, payrollSelectedGroomer, staff, generatePayrollReport])

  // Export payroll report to CSV
  const exportPayrollCSV = useCallback(() => {
    if (!payrollReport) return
    const groomerLabel = payrollSelectedGroomer || 'All Groomers'
    let csv = `Payroll Report: ${groomerLabel}\r\nPeriod: ${payrollStartDate} to ${payrollEndDate}\r\n\r\n`

    // Section 1: Daily transactions
    csv += 'DAILY TRANSACTIONS\r\n'
    csv += 'Date,Appointments,Revenue,Commission Earned,Tips Collected,Tip Share Earned\r\n'
    payrollReport.daily.forEach(r => {
      csv += `${r.date},${r.appts},$${r.revenue.toFixed(2)},$${r.commission.toFixed(2)},$${r.tips.toFixed(2)},$${r.tipShare.toFixed(2)}\r\n`
    })
    const dTotalAppts = payrollReport.daily.reduce((s, r) => s + r.appts, 0)
    const dTotalRev = payrollReport.daily.reduce((s, r) => s + r.revenue, 0)
    const dTotalTips = payrollReport.daily.reduce((s, r) => s + r.tips, 0)
    const dTotalComm = payrollReport.daily.reduce((s, r) => s + r.commission, 0)
    const dTotalTipShare = payrollReport.daily.reduce((s, r) => s + r.tipShare, 0)
    csv += `TOTAL,${dTotalAppts},$${dTotalRev.toFixed(2)},$${dTotalComm.toFixed(2)},$${dTotalTips.toFixed(2)},$${dTotalTipShare.toFixed(2)}\r\n\r\n`

    // Section 2: Groomer pay summary
    csv += 'GROOMER PAY SUMMARY\r\n'
    csv += 'Groomer,Appointments,Revenue,Commission Rate,Commission Earned,Tips Collected,Tip Share Rate,Tip Share Earned,Total Pay\r\n'
    payrollReport.groomers.forEach(g => {
      csv += `${g.name},${g.appts},$${g.revenue.toFixed(2)},${g.commRate}%,$${g.commission.toFixed(2)},$${g.tips.toFixed(2)},${g.tipRate}%,$${g.tipShare.toFixed(2)},$${(g.commission + g.tipShare + (g.hourlyPay || 0)).toFixed(2)}\r\n`
    })
    const gTotalComm = payrollReport.groomers.reduce((s, g) => s + g.commission, 0)
    const gTotalTipShare = payrollReport.groomers.reduce((s, g) => s + g.tipShare, 0)
    csv += `TOTAL,,,,,,,,$${(gTotalComm + gTotalTipShare + payrollReport.groomers.reduce((s, g) => s + (g.hourlyPay || 0), 0)).toFixed(2)}\r\n`

    const blob = new Blob([csv], { type: 'text/csv' })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `payroll-${payrollSelectedGroomer || 'all'}-${payrollStartDate}-to-${payrollEndDate}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
  }, [payrollReport, payrollStartDate, payrollEndDate, payrollSelectedGroomer])

  // Export payroll report to Excel (.xlsx)
  const exportPayrollExcel = useCallback(async () => {
    if (!payrollReport) return
    const XLSX = await import('xlsx')
    const groomerLabel = payrollSelectedGroomer || 'All Groomers'
    const filename = `payroll-${payrollSelectedGroomer || 'all'}-${payrollStartDate}-to-${payrollEndDate}.xlsx`

    // Sheet 1: Daily Transactions
    const dailyData = payrollReport.daily.map(r => ({
      'Date': r.date,
      'Appointments': r.appts,
      'Revenue ($)': r.revenue,
      'Commission Earned ($)': r.commission,
      'Tips Collected ($)': r.tips,
      'Tip Share Earned ($)': r.tipShare,
    }))
    // Totals row
    dailyData.push({
      'Date': 'TOTAL',
      'Appointments': payrollReport.daily.reduce((s, r) => s + r.appts, 0),
      'Revenue ($)': payrollReport.daily.reduce((s, r) => s + r.revenue, 0),
      'Commission Earned ($)': payrollReport.daily.reduce((s, r) => s + r.commission, 0),
      'Tips Collected ($)': payrollReport.daily.reduce((s, r) => s + r.tips, 0),
      'Tip Share Earned ($)': payrollReport.daily.reduce((s, r) => s + r.tipShare, 0),
    })

    // Sheet 2: Groomer Pay Summary
    const groomerData = payrollReport.groomers.map(g => ({
      'Groomer': g.name,
      'Appointments': g.appts,
      'Revenue ($)': g.revenue,
      [`Commission Rate`]: `${g.commRate}%`,
      'Commission Earned ($)': g.commission,
      'Tips Collected ($)': g.tips,
      [`Tip Share Rate`]: `${g.tipRate}%`,
      'Tip Share Earned ($)': g.tipShare,
      'Hourly Pay ($)': g.hourlyPay || 0,
      'Total Pay ($)': g.commission + g.tipShare + (g.hourlyPay || 0),
    }))
    // Totals row
    groomerData.push({
      'Groomer': 'TOTAL',
      'Appointments': payrollReport.groomers.reduce((s, g) => s + g.appts, 0),
      'Revenue ($)': payrollReport.groomers.reduce((s, g) => s + g.revenue, 0),
      'Commission Rate': '',
      'Commission Earned ($)': payrollReport.groomers.reduce((s, g) => s + g.commission, 0),
      'Tips Collected ($)': payrollReport.groomers.reduce((s, g) => s + g.tips, 0),
      'Tip Share Rate': '',
      'Tip Share Earned ($)': payrollReport.groomers.reduce((s, g) => s + g.tipShare, 0),
      'Hourly Pay ($)': payrollReport.groomers.reduce((s, g) => s + (g.hourlyPay || 0), 0),
      'Total Pay ($)': payrollReport.groomers.reduce((s, g) => s + g.commission + g.tipShare + (g.hourlyPay || 0), 0),
    })

    const wb = XLSX.utils.book_new()
    const ws1 = XLSX.utils.json_to_sheet(dailyData)
    const ws2 = XLSX.utils.json_to_sheet(groomerData)

    // Add a title row above each sheet
    XLSX.utils.sheet_add_aoa(ws1, [[`Payroll Report: ${groomerLabel}`], [`Period: ${payrollStartDate} to ${payrollEndDate}`], []], { origin: 'A1' })
    XLSX.utils.sheet_add_json(ws1, dailyData, { origin: 'A4', skipHeader: false })
    XLSX.utils.sheet_add_aoa(ws2, [[`Groomer Pay Summary: ${groomerLabel}`], [`Period: ${payrollStartDate} to ${payrollEndDate}`], []], { origin: 'A1' })
    XLSX.utils.sheet_add_json(ws2, groomerData, { origin: 'A4', skipHeader: false })

    XLSX.utils.book_append_sheet(wb, ws1, 'Daily Transactions')
    XLSX.utils.book_append_sheet(wb, ws2, 'Groomer Pay')
    XLSX.writeFile(wb, filename)
  }, [payrollReport, payrollStartDate, payrollEndDate, payrollSelectedGroomer])

  const fetchPayrollSent = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/payroll-statements', { cache: 'no-store' })
      const data = await res.json()
      setPayrollSent(Array.isArray(data.statements) ? data.statements : [])
    } catch { /* silent */ }
  }, [])

  const openSentStatement = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/admin/payroll-statements?id=${encodeURIComponent(id)}`, { cache: 'no-store' })
      const data = await res.json()
      if (data.url) window.open(data.url, '_blank')
      else alert(data.error || 'Could not open the PDF')
    } catch { alert('Could not open the PDF') }
  }, [])

  // Hourly staff (e.g. Amber): look up / save a weekly statement in the same payroll_statements table
  const findHourlySaved = useCallback((name: string, start: string, end: string) => {
    const r = payrollSent.find(x => x.groomer_name === name && x.period_start === start && x.period_end === end)
    return r ? { total: Number(r.total_pay) || 0, sent_at: r.sent_at, sent_by: r.sent_by } : null
  }, [payrollSent])
  const confirmHourlyPay = useCallback(async (a: HourlyConfirmArgs) => {
    let sentBy = 'Admin'
    try { const u = JSON.parse(readAuthRaw('admin') || 'null'); sentBy = u?.name || u?.username || 'Admin' } catch { /* ignore */ }
    const fd = new FormData()
    fd.append('groomer_name', a.name)
    fd.append('period_start', a.weekStart)
    fd.append('period_end', a.weekEnd)
    fd.append('pay_date', a.payDate)
    fd.append('total_pay', String(a.total))
    fd.append('summary', JSON.stringify(a.summary))
    fd.append('file', a.pdf, `payroll-${a.name.replace(/[^\w]+/g, '-')}-${a.weekStart}-to-${a.weekEnd}.pdf`)
    const res = await fetch('/api/admin/payroll-statements', { method: 'POST', headers: { 'x-actor-name': encodeURIComponent(sentBy) }, body: fd })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error || `Error ${res.status}`)
    await fetchPayrollSent()
  }, [fetchPayrollSent])

  const unsendStatement = useCallback(async (id: string, name: string) => {
    if (!confirm(`Un-send ${name}'s payroll statement? They will no longer see it.`)) return
    try {
      const res = await fetch(`/api/admin/payroll-statements?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!res.ok) { const j = await res.json().catch(() => ({})); alert(j.error || 'Could not un-send'); return }
      await fetchPayrollSent()
    } catch { alert('Could not un-send') }
  }, [fetchPayrollSent])

  // Export payroll report to per-groomer PDF statements (one file each; zipped if multiple).
  // When called with a groomer's name (string) it instead SENDS only that groomer's PDF to their dashboard.
  const exportPayrollPDF = useCallback(async (sendTo?: unknown) => {
    if (!payrollReport) return
    const only = typeof sendTo === 'string' ? sendTo : null
    // Re-load the latest appointments right before building the PDF, so the PDF
    // (and what's saved as "paid") always matches the screen — even if a payment,
    // tip or assist was edited on another device after this page was opened.
    const report = (await generatePayrollReport()) ?? payrollReport
    setActionLoading('payroll-pdf')
    if (only) setPayrollSendBusy(only)
    try {
      const { jsPDF } = await import('jspdf')
      const { patchCjkText } = await import('@/lib/pdfCjk') // Chinese names → drawn as images
      const JSZip = (await import('jszip')).default

      // ── Kokoni brand palette ──
      const BLUE: [number,number,number] = [28, 79, 149]
      const SKY: [number,number,number] = [70, 191, 191]
      const LIGHT: [number,number,number] = [216, 235, 253]
      const ORANGE: [number,number,number] = [242, 166, 90]
      const INK: [number,number,number] = [44, 44, 44]
      const GREY: [number,number,number] = [120, 120, 120]
      const LINE: [number,number,number] = [223, 232, 242]

      const money = (n: number) => '$' + (n || 0).toFixed(2)
      const fmtDate = (iso: string) => {
        const [y, m, d] = iso.split('-')
        return `${m}/${d}/${y.slice(2)}`
      }

      // Draw a donut chart (commission vs tip share) on an offscreen canvas, return PNG data URL
      const makeDonut = (commission: number, tipShare: number) => {
        const size = 420
        const cv = document.createElement('canvas')
        cv.width = size; cv.height = size
        const ctx = cv.getContext('2d')!
        const cx = size / 2, cy = size / 2, rOut = 175, rIn = 105
        const total = commission + tipShare
        const segs = total > 0
          ? [
              { val: commission, color: 'rgb(28,79,149)' },
              { val: tipShare, color: 'rgb(242,166,90)' },
            ]
          : [{ val: 1, color: 'rgb(216,235,253)' }]
        let start = -Math.PI / 2
        segs.forEach(s => {
          const frac = total > 0 ? s.val / total : 1
          const end = start + frac * Math.PI * 2
          ctx.beginPath()
          ctx.moveTo(cx, cy)
          ctx.arc(cx, cy, rOut, start, end)
          ctx.closePath()
          ctx.fillStyle = s.color
          ctx.fill()
          start = end
        })
        // punch the hole
        ctx.globalCompositeOperation = 'destination-out'
        ctx.beginPath(); ctx.arc(cx, cy, rIn, 0, Math.PI * 2); ctx.fill()
        ctx.globalCompositeOperation = 'source-over'
        // center label
        ctx.fillStyle = 'rgb(44,44,44)'
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.font = 'bold 30px Helvetica, Arial, sans-serif'
        ctx.fillText('Total Pay', cx, cy - 16)
        ctx.font = 'bold 40px Helvetica, Arial, sans-serif'
        ctx.fillText(money(total), cx, cy + 22)
        return cv.toDataURL('image/png')
      }

      type GRow = { rateSegments?:RateSegment[]; name:string; appts:number; revenue:number; tips:number; commission:number; tipShare:number; commRate:number; tipRate:number; hours?:number; hourlyRate?:number; hourlyPay?:number; hourlyDays?:{date:string;minutes:number}[] }

      // Load the branded cover image (public/payroll-cover.jpg) once, as a data URL
      const loadCover = async (): Promise<string | null> => {
        try {
          const res = await fetch('/payroll-cover.jpg')
          if (!res.ok) return null
          const blob = await res.blob()
          return await new Promise<string>((resolve, reject) => {
            const fr = new FileReader()
            fr.onload = () => resolve(fr.result as string)
            fr.onerror = reject
            fr.readAsDataURL(blob)
          })
        } catch { return null }
      }

      // Simple statement for hourly staff: clocked hours × hourly rate, one row per day worked
      const buildHourlyDoc = (g: GRow) => {
        const doc = patchCjkText(new jsPDF({ unit: 'pt', format: 'letter' }))
        const W = doc.internal.pageSize.getWidth()
        const H = doc.internal.pageSize.getHeight()
        const M = 48
        const rate = g.hourlyRate || 0
        const totalPay = g.commission + g.tipShare + (g.hourlyPay || 0)
        doc.setFillColor(...BLUE); doc.rect(0, 0, W, 96, 'F')
        doc.setFillColor(...SKY); doc.rect(0, 96, W, 6, 'F')
        doc.setTextColor(255, 255, 255)
        doc.setFont('helvetica', 'bold'); doc.setFontSize(24); doc.text('KOKONI', M, 50)
        doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text('Pet Grooming Salon', M, 68)
        doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('Payroll Statement', W - M, 50, { align: 'right' })
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...LIGHT)
        doc.text(`${fmtDate(payrollStartDate)} – ${fmtDate(payrollEndDate)}`, W - M, 64, { align: 'right' })
        if (payrollPayDate) { doc.setFontSize(9); doc.text(`Pay date: ${fmtDate(payrollPayDate)}`, W - M, 80, { align: 'right' }) }
        let y = 132
        doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.text(g.name, M, y)
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...GREY)
        doc.text(`Pay period: ${payrollStartDate} to ${payrollEndDate}${payrollPayDate ? `   ·   Pay date: ${payrollPayDate}` : ''}`, M, y + 16)
        const chipW = 190, chipH = 56, chipX = W - M - chipW, chipY = y - 18
        doc.setFillColor(...LIGHT); doc.roundedRect(chipX, chipY, chipW, chipH, 8, 8, 'F')
        doc.setTextColor(...BLUE); doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
        doc.text('TOTAL PAY THIS PERIOD', chipX + chipW / 2, chipY + 20, { align: 'center' })
        doc.setFont('helvetica', 'bold'); doc.setFontSize(22); doc.text(money(totalPay), chipX + chipW / 2, chipY + 44, { align: 'center' })
        y = 196
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK); doc.text('Pay Summary', M, y)
        y += 12
        const rowH = 24, tableW = W - M * 2
        const rows: [string, string][] = [['Hours worked (time clock)', (g.hours || 0).toFixed(2)], ['Hourly rate', money(rate)], ['Hourly pay', money(g.hourlyPay || 0)]]
        if (g.commission + g.tipShare > 0) rows.push(['Commission + tip share', money(g.commission + g.tipShare)])
        rows.forEach((r, i) => {
          const ry = y + i * rowH
          if (i % 2 === 0) { doc.setFillColor(247, 250, 254); doc.rect(M, ry, tableW, rowH, 'F') }
          doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...INK); doc.text(r[0], M + 12, ry + 16)
          doc.setFont('helvetica', 'bold'); doc.text(r[1], W - M - 12, ry + 16, { align: 'right' })
        })
        let dy = y + rows.length * rowH
        doc.setFillColor(...BLUE); doc.rect(M, dy, tableW, rowH + 4, 'F')
        doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11)
        doc.text('TOTAL PAY', M + 12, dy + 17); doc.text(money(totalPay), W - M - 12, dy + 17, { align: 'right' })
        dy += rowH + 36
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK); doc.text('Daily Hours', M, dy)
        dy += 14
        const header = (hy: number) => {
          doc.setFillColor(...SKY); doc.rect(M, hy, tableW, 22, 'F')
          doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9)
          doc.text('Date', M + 8, hy + 15); doc.text('Hours', W - M - 120, hy + 15, { align: 'right' }); doc.text('Pay', W - M - 8, hy + 15, { align: 'right' })
          return hy + 22
        }
        dy = header(dy)
        const days = g.hourlyDays || []
        days.forEach((d, i) => {
          if (dy > H - 70) { doc.addPage(); dy = header(M) }
          if (i % 2 === 1) { doc.setFillColor(247, 250, 254); doc.rect(M, dy, tableW, 22, 'F') }
          doc.setTextColor(...INK); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5)
          doc.text(fmtDate(d.date), M + 8, dy + 15)
          doc.text((d.minutes / 60).toFixed(2), W - M - 120, dy + 15, { align: 'right' })
          doc.text(money(d.minutes / 60 * rate), W - M - 8, dy + 15, { align: 'right' })
          dy += 22
        })
        if (days.length === 0) { doc.setTextColor(...GREY); doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.text('No clocked hours in this period.', M + 8, dy + 14) }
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

      const buildDoc = (g: GRow, coverUrl: string | null) => {
        if (g.hourlyPay != null) return buildHourlyDoc(g)
        const doc = patchCjkText(new jsPDF({ unit: 'pt', format: 'letter' }))
        const W = doc.internal.pageSize.getWidth()
        const H = doc.internal.pageSize.getHeight()
        const M = 48
        const totalPay = g.commission + g.tipShare + (g.hourlyPay || 0)
        const custTipRate = g.revenue > 0 ? (g.tips / g.revenue) * 100 : 0
        const hasCover = !!coverUrl

        // ── Page 1: branded cover with this groomer's name on the orange banner ──
        if (coverUrl) {
          doc.addImage(coverUrl, 'JPEG', 0, 0, W, H)
          // Orange "Groomer Wylie" pill: measured bounds (fractions of page) + exact fill color
          const bx0 = 0.4608 * W, bx1 = 0.9307 * W
          const by0 = 0.7985 * H, by1 = 0.8510 * H
          const rad = (by1 - by0) / 2
          // Cover the baked-in name with the pill's flat fill, staying inside the rounded ends
          doc.setFillColor(252, 199, 123)
          doc.rect(bx0 + rad, by0, (bx1 - rad) - (bx0 + rad), by1 - by0, 'F')
          // Write the correct groomer name, centered, auto-shrunk to fit
          const cleanName = g.name.replace(/^groomer\s+/i, '').trim()
          const label = `Groomer ${cleanName}`
          const maxW = (bx1 - bx0) - rad * 2 - 10
          doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255)
          let fs = 18
          doc.setFontSize(fs)
          while (doc.getTextWidth(label) > maxW && fs > 9) { fs -= 0.5; doc.setFontSize(fs) }
          doc.text(label, (bx0 + bx1) / 2, (by0 + by1) / 2 + fs * 0.35, { align: 'center' })
          doc.addPage()
        }

        // ── Header band ──
        doc.setFillColor(...BLUE)
        doc.rect(0, 0, W, 96, 'F')
        doc.setFillColor(...SKY)
        doc.rect(0, 96, W, 6, 'F')
        doc.setTextColor(255, 255, 255)
        doc.setFont('helvetica', 'bold'); doc.setFontSize(24)
        doc.text('KOKONI', M, 50)
        doc.setFont('helvetica', 'normal'); doc.setFontSize(11)
        doc.text('Pet Grooming Salon', M, 68)
        doc.setFont('helvetica', 'bold'); doc.setFontSize(15)
        doc.text('Payroll Statement', W - M, 50, { align: 'right' })
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10)
        doc.setTextColor(...LIGHT)
        doc.text(`${fmtDate(payrollStartDate)} – ${fmtDate(payrollEndDate)}`, W - M, 64, { align: 'right' })
        if (payrollPayDate) {
          doc.setFontSize(9)
          doc.text(`Pay date: ${fmtDate(payrollPayDate)}`, W - M, 80, { align: 'right' })
        }

        // ── Groomer name + total pay banner ──
        let y = 132
        doc.setTextColor(...INK)
        doc.setFont('helvetica', 'bold'); doc.setFontSize(20)
        doc.text(g.name, M, y)
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...GREY)
        doc.text(`Pay period: ${payrollStartDate} to ${payrollEndDate}${payrollPayDate ? `   ·   Pay date: ${payrollPayDate}` : ''}`, M, y + 16)

        // total pay chip (right)
        const chipW = 190, chipH = 56, chipX = W - M - chipW, chipY = y - 18
        doc.setFillColor(...LIGHT)
        doc.roundedRect(chipX, chipY, chipW, chipH, 8, 8, 'F')
        doc.setTextColor(...BLUE)
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
        doc.text('TOTAL PAY THIS PERIOD', chipX + chipW / 2, chipY + 20, { align: 'center' })
        doc.setFont('helvetica', 'bold'); doc.setFontSize(22)
        doc.text(money(totalPay), chipX + chipW / 2, chipY + 44, { align: 'center' })

        // ── Customer tip rate callout (performance signal) ──
        const calY = 178, calH = 48, calW = W - M * 2
        doc.setFillColor(235, 248, 248)
        doc.roundedRect(M, calY, calW, calH, 8, 8, 'F')
        doc.setFillColor(...SKY)
        doc.roundedRect(M, calY, 5, calH, 2, 2, 'F')
        doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(11)
        doc.text('Customer Tip Rate', M + 18, calY + 21)
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GREY)
        doc.text('Tips as a share of service revenue this period (tips ÷ revenue) — a sign of happy clients.', M + 18, calY + 38)
        doc.setTextColor(...SKY); doc.setFont('helvetica', 'bold'); doc.setFontSize(26)
        doc.text(`${custTipRate.toFixed(0)}%`, W - M - 18, calY + 33, { align: 'right' })

        // ── Pay summary table ──
        y = 252
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK)
        doc.text('Pay Summary', M, y)
        y += 12
        const rows: [string, string][] = [
          ['Appointments completed', String(g.appts)],
          ['Revenue generated (paid)', money(g.revenue)],
          [`Commission rate`, `${g.commRate}%`],
          ['Commission earned', money(g.commission)],
          ['Tips collected', money(g.tips)],
          ['Customer tip rate (tips / revenue)', `${custTipRate.toFixed(0)}%`],
          [`Tip share rate (your cut of tips)`, `${g.tipRate}%`],
          ['Tip share earned', money(g.tipShare)],
        ]
        // Rate changed during this period → list each date range at its own rate
        const segs = g.rateSegments && g.rateSegments.length > 1 ? g.rateSegments : null
        if (segs) {
          const cLabel = rateChangeLabel(segs, 'commission')
          const ci = rows.findIndex(r => r[0] === 'Commission rate')
          if (cLabel && ci >= 0) {
            rows[ci] = ['Commission rate (changed this period)', cLabel]
            rows.splice(ci + 1, 0, ...segs.map(sg => [`      ${shortMD(sg.from)}–${shortMD(sg.to)}: ${money(sg.revenue)} × ${sg.commission}%`, money(sg.commissionEarned)] as [string, string]))
          }
          const tLabel = rateChangeLabel(segs, 'tip')
          const ti = rows.findIndex(r => r[0].startsWith('Tip share rate'))
          if (tLabel && ti >= 0) {
            rows[ti] = ['Tip share rate (changed this period)', tLabel]
            rows.splice(ti + 1, 0, ...segs.map(sg => [`      ${shortMD(sg.from)}–${shortMD(sg.to)}: ${money(sg.tips)} tips × ${sg.tip}%`, money(sg.tipEarned)] as [string, string]))
          }
        }
        // Assist (already netted into commission / tip share above) — spelled out so it's easy to follow
        const assistAll = report.assistByGroomer?.[g.name] || []
        const assistOut = assistAll.filter(l => l.kind === 'by').reduce((t, l) => t + l.amount, 0)
        const assistIn = assistAll.filter(l => l.kind === 'for').reduce((t, l) => t + l.amount, 0)
        if (assistOut > 0) rows.push(['Assist paid to others (deducted above)', `-${money(assistOut)}`])
        if (assistIn > 0) rows.push(['Assist earned from others (included above)', `+${money(assistIn)}`])
        const rowH = 24, tableW = W - M * 2
        rows.forEach((r, i) => {
          const ry = y + i * rowH
          if (i % 2 === 0) { doc.setFillColor(247, 250, 254); doc.rect(M, ry, tableW, rowH, 'F') }
          doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...INK)
          doc.text(r[0], M + 12, ry + 16)
          doc.setFont('helvetica', 'bold')
          doc.text(r[1], W - M - 12, ry + 16, { align: 'right' })
        })
        let yEnd = y + rows.length * rowH
        // total pay row
        doc.setFillColor(...BLUE)
        doc.rect(M, yEnd, tableW, rowH + 4, 'F')
        doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11)
        doc.text('TOTAL PAY (commission + tip share)', M + 12, yEnd + 17)
        doc.text(money(totalPay), W - M - 12, yEnd + 17, { align: 'right' })
        yEnd += rowH + 4

        // ── Pay breakdown donut ──
        y = yEnd + 28
        if (y + 170 > H - 50) { doc.addPage(); y = M + 10 } // extra rows (e.g. a rate change) can push the chart off page 1
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK)
        doc.text('Pay Breakdown', M, y)
        const donut = makeDonut(g.commission, g.tipShare)
        const dSize = 150
        doc.addImage(donut, 'PNG', M, y + 10, dSize, dSize)
        // legend
        const lx = M + dSize + 30
        let ly = y + 36
        const legend: [string, string, [number,number,number]][] = [
          ['Commission', money(g.commission), BLUE],
          ['Tip share', money(g.tipShare), ORANGE],
        ]
        legend.forEach(([label, val, col]) => {
          doc.setFillColor(...col)
          doc.roundedRect(lx, ly - 9, 12, 12, 2, 2, 'F')
          doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(10)
          doc.text(label, lx + 20, ly)
          doc.setFont('helvetica', 'normal'); doc.setTextColor(...GREY)
          doc.text(val, lx + 20, ly + 15)
          ly += 40
        })

        // ── Daily detail table (one row per dog, like the Unicorn statement) ──
        const items = report.itemsByGroomer?.[g.name] || []
        let dy = y + dSize + 36
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK)
        doc.text('Daily Detail', M, dy)
        dy += 14
        const cDate = M + 6
        const cDog = M + 92
        const cSvc = M + 210
        const cAmt = W - M - 168   // right
        const cComm = W - M - 78   // right
        const cTip = W - M - 6     // right
        const svcMaxW = cAmt - 48 - cSvc
        // jsPDF's built-in font can't draw CJK / fancy characters (garbles the whole string) --
        // swap look-alikes for ASCII and drop anything outside the font's range.
        const PDF_CHAR_MAP: Record<string, string> = { '【': '[', '】': ']', '〔': '[', '〕': ']', '（': '(', '）': ')', '↳': '-' }
        const PDF_SAFE_EXTRA = /[–—‘’“”•… -ÿ]/
        const pdfSafe = (text: string) => {
          if (!text) return ''
          let out = ''
          for (const ch of text) {
            if (PDF_CHAR_MAP[ch]) { out += PDF_CHAR_MAP[ch]; continue }
            const code = ch.codePointAt(0) || 0
            if (code < 0x2000 || PDF_SAFE_EXTRA.test(ch) || code >= 0x2e80) out += ch // CJK kept: patchCjkText draws it
          }
          return out
        }
        const fit = (rawText: string, maxW: number) => {
          const text = pdfSafe(rawText)
          if (!text) return ''
          doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
          if (doc.getTextWidth(text) <= maxW) return text
          let t = text
          while (t.length > 1 && doc.getTextWidth(t + '…') > maxW) t = t.slice(0, -1)
          return t + '…'
        }
        const drawDailyHeader = (hy: number) => {
          doc.setFillColor(...SKY)
          doc.rect(M, hy, W - M * 2, 22, 'F')
          doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9)
          doc.text('Date', cDate, hy + 15)
          doc.text('Dog', cDog, hy + 15)
          doc.text('Service', cSvc, hy + 15)
          doc.text('Amount', cAmt, hy + 15, { align: 'right' })
          doc.text('Comm.', cComm, hy + 15, { align: 'right' })
          doc.text('Tip', cTip, hy + 15, { align: 'right' })
          return hy + 22
        }
        dy = drawDailyHeader(dy)
        const drH = 26
        let prevDate = '', groupIdx = -1
        // Assist rows are appended after the groomer's own rows — sort by date so each lands on its day
        ;[...items].sort((a, b) => a.date.localeCompare(b.date)).forEach((it) => {
          if (dy > H - 70) { doc.addPage(); dy = M; prevDate = ''; dy = drawDailyHeader(dy) }
          const newDate = it.date !== prevDate
          if (newDate) groupIdx += 1
          if (groupIdx % 2 === 1) { doc.setFillColor(247, 250, 254); doc.rect(M, dy, W - M * 2, drH, 'F') }
          if (newDate) {
            doc.setTextColor(...BLUE); doc.setFont('helvetica', 'bold'); doc.setFontSize(9)
            doc.text(fmtDate(it.date), cDate, dy + 16)
          }
          // Assist rows: "多米 (assist for Wylie Shen)" → dog name on top, "Assist for Wylie Shen" underneath
          const am = it.service === 'Assist' ? /^(.*) \((assist for .*)\)$/.exec(it.dog || '') : null
          const dogName = fit(am ? am[1] : (it.dog || '—'), cSvc - cDog - 14) || '—'
          const sub = am ? 'A' + am[2].slice(1) : it.breed
          doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5)
          doc.text(dogName, cDog, dy + (sub ? 12 : 16))
          if (sub) {
            const subText = fit(sub, cSvc - cDog - 6)
            doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GREY)
            doc.text(subText, cDog, dy + 21)
          }
          doc.setTextColor(...INK); doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
          doc.text(fit(it.service || '', svcMaxW), cSvc, dy + 16)
          doc.text(money(it.amount), cAmt, dy + 16, { align: 'right' })
          doc.text(money(it.commission), cComm, dy + 16, { align: 'right' })
          doc.text(money(it.tip), cTip, dy + 16, { align: 'right' })
          prevDate = it.date
          dy += drH
        })
        if (items.length === 0) {
          doc.setTextColor(...GREY); doc.setFont('helvetica', 'italic'); doc.setFontSize(9)
          doc.text('No appointments in this period.', cDate, dy + 14); dy += drH
        } else {
          if (dy > H - 70) { doc.addPage(); dy = M }
          doc.setFillColor(...LIGHT); doc.rect(M, dy, W - M * 2, drH, 'F')
          doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5)
          doc.text('SUBTOTAL', cDate, dy + 16)
          doc.setFont('helvetica', 'normal')
          const nAppts = items.filter(it => it.service !== 'Assist').length
          doc.text(`${nAppts} appointment${nAppts === 1 ? '' : 's'}`, cDog, dy + 16)
          doc.setFont('helvetica', 'bold')
          doc.text(money(items.reduce((t, it) => t + it.amount, 0)), cAmt, dy + 16, { align: 'right' })
          doc.text(money(items.reduce((t, it) => t + it.commission, 0)), cComm, dy + 16, { align: 'right' })
          doc.text(money(items.reduce((t, it) => t + it.tip, 0)), cTip, dy + 16, { align: 'right' })
          dy += drH
        }

        // ── Assist detail (who this person paid / assisted) ──
        const assistLines = report.assistByGroomer?.[g.name] || []
        if (assistLines.length > 0) {
          dy += 18
          if (dy > H - 90) { doc.addPage(); dy = M }
          doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK)
          doc.text('Assist (already included above)', M, dy)
          dy += 16
          assistLines.forEach(l => {
            if (dy > H - 70) { doc.addPage(); dy = M }
            doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...INK)
            doc.text(`${fmtDate(l.date)}  ·  ${l.pet}  ·  ${l.kind === 'by' ? 'Assist by' : 'Assist for'} ${l.other}`, M + 8, dy)
            doc.text(`${l.kind === 'by' ? '-' : '+'}${money(l.amount)}`, W - M - 8, dy, { align: 'right' })
            dy += 16
          })
        }

        // ── Footer on every statement page (skip the cover) ──
        const pageCount = doc.getNumberOfPages()
        const firstContentPage = hasCover ? 2 : 1
        const contentPages = pageCount - (hasCover ? 1 : 0)
        for (let p = firstContentPage; p <= pageCount; p++) {
          doc.setPage(p)
          doc.setDrawColor(...LINE); doc.setLineWidth(0.5)
          doc.line(M, H - 42, W - M, H - 42)
          doc.setTextColor(...GREY); doc.setFont('helvetica', 'normal'); doc.setFontSize(8)
          doc.text('Kokoni Pet Grooming Salon  ·  Every cut, made with care.', M, H - 28)
          const num = hasCover ? p - 1 : p
          doc.text(`Generated ${new Date().toLocaleDateString()}  ·  Page ${num} of ${contentPages}`, W - M, H - 28, { align: 'right' })
        }
        return doc
      }

      const groomersWithData = report.groomers.filter(g => g.appts > 0 || (g.helperJobs ?? 0) > 0 || (g.hourlyPay ?? 0) > 0 || payrollSelectedGroomer)
      if (!only && groomersWithData.length === 0) { alert('No groomer data to export.'); return }

      const coverUrl = await loadCover()
      const safe = (s: string) => s.replace(/[^a-z0-9]+/gi, '-')
      const triggerDownload = (blob: Blob, filename: string) => {
        const url = window.URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url; link.download = filename
        document.body.appendChild(link); link.click(); document.body.removeChild(link)
        window.URL.revokeObjectURL(url)
      }

      if (only) {
        const g = report.groomers.find(x => x.name === only)
        if (!g) { alert('No data for that groomer in this report.'); return }
        const doc = buildDoc(g, coverUrl)
        const assistAll = report.assistByGroomer?.[g.name] || []
        const summary = {
          appts: g.appts, revenue: g.revenue, commission: g.commission, tips: g.tips, tipShare: g.tipShare,
          commRate: g.commRate, tipRate: g.tipRate,
          hours: g.hours, hourlyRate: g.hourlyRate, hourlyPay: g.hourlyPay,
          assistOut: assistAll.filter(l => l.kind === 'by').reduce((t, l) => t + l.amount, 0),
          assistIn: assistAll.filter(l => l.kind === 'for').reduce((t, l) => t + l.amount, 0),
        }
        let sentBy = 'Admin'
        try { const a = JSON.parse(readAuthRaw('admin') || 'null'); sentBy = a?.name || a?.username || 'Admin' } catch { /* ignore */ }
        const fd = new FormData()
        fd.append('groomer_name', g.name)
        fd.append('period_start', payrollStartDate)
        fd.append('period_end', payrollEndDate)
        fd.append('pay_date', payrollPayDate || '')
        fd.append('total_pay', String(Math.round((g.commission + g.tipShare + (g.hourlyPay || 0)) * 100) / 100))
        fd.append('summary', JSON.stringify(summary))
        fd.append('file', doc.output('blob'), `payroll-${safe(g.name)}-${payrollStartDate}-to-${payrollEndDate}.pdf`)
        const res = await fetch('/api/admin/payroll-statements', { method: 'POST', headers: { 'x-actor-name': encodeURIComponent(sentBy) }, body: fd })
        const j = await res.json().catch(() => ({}))
        if (!res.ok) { alert(`Could not send: ${j.error || res.status}`); return }
        await fetchPayrollSent()
        return
      }

      if (groomersWithData.length === 1) {
        const g = groomersWithData[0]
        const doc = buildDoc(g, coverUrl)
        triggerDownload(doc.output('blob'), `payroll-${safe(g.name)}-${payrollStartDate}-to-${payrollEndDate}.pdf`)
      } else {
        const zip = new JSZip()
        groomersWithData.forEach(g => {
          const doc = buildDoc(g, coverUrl)
          zip.file(`payroll-${safe(g.name)}-${payrollStartDate}-to-${payrollEndDate}.pdf`, doc.output('blob'))
        })
        const blob = await zip.generateAsync({ type: 'blob' })
        triggerDownload(blob, `payroll-pdfs-${payrollStartDate}-to-${payrollEndDate}.zip`)
      }
    } catch (e) {
      console.error(e)
      alert(only ? 'Error sending payroll statement' : 'Error generating payroll PDFs')
    } finally {
      setActionLoading(null)
      setPayrollSendBusy(null)
    }
  }, [payrollReport, generatePayrollReport, payrollStartDate, payrollEndDate, payrollPayDate, payrollSelectedGroomer, fetchPayrollSent])

  const fetchCashierLogins = useCallback(async () => {
    try {
      const res = await fetch('/api/cashier/login')
      const data = await res.json()
      setCashierLogins(data.logins || [])
    } catch { /* silent */ }
  }, [])

  const fetchReports = useCallback(async (range?: 'week' | 'month' | 'all') => {
    setReportsLoading(true)
    try {
      // Fetch all appointments (no status filter) for reports
      const res = await fetch('/api/admin/appointments?status=all')
      const data = await res.json()
      setReportsAppts(data.appointments || [])
    } catch { /* silent */ }
    setReportsLoading(false)
  }, [])

  // Helper function to get button text based on loading state
  const getButtonText = (baseText: string, loadingKey: string, isLoading: boolean) => {
    if (!isLoading) return baseText
    if (actionLoading === loadingKey) return `⏳ ${baseText}...`
    return baseText
  }

  // Helper to check if specific action is loading
  const isActionLoading = (loadingKey: string) => actionLoading === loadingKey

  // ── Sound helpers ─────────────────────────────────────────────────────────
  const getCtx = useCallback(async () => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume()
    }
    return audioCtxRef.current
  }, [])

  // 🐶 Real dog bark — plays uploaded audio file
  const playBark = useCallback(async () => {
    try {
      const audio = new Audio('/dog-bark.mp3')
      audio.volume = 0.8
      await audio.play()
    } catch (e) { console.warn('Bark sound error:', e) }
  }, [])

  // 🔔 Urgent doorbell — groomer confirmed (same sound as the new-text alert)
  const playChime = useCallback(async () => {
    try {
      const ctx = await getCtx()
      const master = ctx.createGain()
      master.gain.value = 0.9
      master.connect(ctx.destination)
      const notes = [
        { freq: 1046.5, at: 0 },
        { freq: 1318.5, at: 0.11 },
        { freq: 1046.5, at: 0.32 },
        { freq: 1318.5, at: 0.43 },
      ]
      const partials: [number, number, number][] = [
        [1, 0.45, 0.45],
        [2, 0.2, 0.3],
        [3, 0.1, 0.2],
        [4.2, 0.05, 0.12],
      ]
      notes.forEach(({ freq, at }) => {
        partials.forEach(([ratio, level, decay]) => {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = 'sine'
          osc.frequency.value = freq * ratio
          const start = ctx.currentTime + at
          gain.gain.setValueAtTime(0.0001, start)
          gain.gain.exponentialRampToValueAtTime(level, start + 0.01)
          gain.gain.exponentialRampToValueAtTime(0.0001, start + decay)
          osc.connect(gain); gain.connect(master)
          osc.start(start)
          osc.stop(start + decay + 0.05)
        })
      })
    } catch (e) { console.warn('Chime sound error:', e) }
  }, [getCtx])

  // 🕐 Clock in — bright ascending two-note "welcome" tone
  const playClockIn = useCallback(async () => {
    try {
      const ctx = await getCtx()
      const notes = [659.25, 880] // E5 → A5
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.value = freq
        gain.gain.setValueAtTime(0, ctx.currentTime + i * 0.13)
        gain.gain.linearRampToValueAtTime(0.5, ctx.currentTime + i * 0.13 + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.13 + 0.45)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(ctx.currentTime + i * 0.13)
        osc.stop(ctx.currentTime + i * 0.13 + 0.5)
      })
    } catch (e) { console.warn('Clock-in sound error:', e) }
  }, [getCtx])

  // 🕐 Clock out — softer descending two-note "goodbye" tone
  const playClockOut = useCallback(async () => {
    try {
      const ctx = await getCtx()
      const notes = [659.25, 440] // E5 → A4
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.value = freq
        gain.gain.setValueAtTime(0, ctx.currentTime + i * 0.13)
        gain.gain.linearRampToValueAtTime(0.4, ctx.currentTime + i * 0.13 + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.13 + 0.45)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(ctx.currentTime + i * 0.13)
        osc.stop(ctx.currentTime + i * 0.13 + 0.5)
      })
    } catch (e) { console.warn('Clock-out sound error:', e) }
  }, [getCtx])

  const fetchPendingCount = useCallback(async () => {
    try {
      // Check new client requests (pending)
      const res = await fetch('/api/admin/appointments?status=pending')
      const data = await res.json()
      const count = (data.appointments || []).length
      if (prevPendingCountRef.current !== null && count > prevPendingCountRef.current) {
        playBark()
      }
      prevPendingCountRef.current = count
      setPendingCount(count)
      setIntakeCount((data.appointments || []).filter((x: { is_new_client?: boolean }) => x.is_new_client !== false).length)

      // Check for new groomer confirmations (confirmed appointments)
      const res2 = await fetch('/api/admin/appointments?status=upcoming')
      const data2 = await res2.json()
      const appts: Appointment[] = data2.appointments || []
      const nowConfirmed = new Set(appts.filter(a => a.groomer_confirmed).map(a => a.id))
      const prevConfirmed = confirmedGroomerIdsRef.current
      const hasNew = [...nowConfirmed].some(id => !prevConfirmed.has(id))
      if (prevConfirmed.size > 0 && hasNew) playChime()
      confirmedGroomerIdsRef.current = nowConfirmed
    } catch { /* silent */ }
  }, [playBark, playChime])

  // Poll staff clock-in/out status — plays a sound the moment a NEW punch
  // shows up (comparing each staff member's latest punch time against what
  // we saw last poll), so the front desk hears it without watching a screen.
  const fetchClockEvents = useCallback(async () => {
    try {
      const res = await fetch('/api/clock/status')
      const data = await res.json()
      const rows: { id: string; last_action: string | null; last_punched_at: string | null }[] = data.staff || []
      const prev = prevPunchesRef.current
      if (prev) {
        for (const r of rows) {
          if (!r.last_punched_at) continue
          if (prev.get(r.id) === r.last_punched_at) continue
          if (r.last_action === 'clock_in') playClockIn()
          else if (r.last_action === 'clock_out') playClockOut()
        }
      }
      prevPunchesRef.current = new Map(
        rows.filter(r => r.last_punched_at).map(r => [r.id, r.last_punched_at as string])
      )
    } catch { /* silent */ }
  }, [playClockIn, playClockOut])

  useEffect(() => {
    if (!authed) return
    if (tab === 'calendar') { fetchCalendar(); fetchSettings() }
    else if (tab === 'clients' || tab === 'not_opted_in' || tab === 'recall') fetchClients()
    else if (tab === 'vaccines') fetchVaccineRecords()
    else if (tab === 'payroll') { fetchPayroll(); fetchPayrollSent() }
    else if (tab === 'settings') fetchSettings()
    else if (tab === 'reviews') {
      const fetchReviewSettings = async () => {
        try {
          const res = await fetch('/api/admin/reviews/settings')
          const data = await res.json()
          setReviewSettings(data)
          setReviewSettingsEdit(data)
        } catch (error) {
          console.error('Error fetching review settings:', error)
        }
      }
      fetchReviewSettings()
      return
    }
    else if (tab === 'today') { fetchSettings() }
    else if (tab === 'grooming') {
      const fetchGrooming = async () => {
        setGroomingLoading(true)
        try {
          const res = await fetch('/api/admin/appointments?status=today')
          const data = await res.json()
          setGroomingAppts((data.appointments || []).filter((a: Appointment) => a.status !== 'cancelled'))
        } catch { setGroomingAppts([]) }
        setGroomingLoading(false)
      }
      fetchGrooming()
      const iv = setInterval(async () => {
        try {
          const res = await fetch('/api/admin/appointments?status=today')
          const data = await res.json()
          const fresh = (data.appointments || []).filter((a: Appointment) => a.status !== 'cancelled')
          setGroomingAppts(fresh)
          // Also update the open detail panel if it's showing one of these appointments
          setDetailAppt(prev => {
            if (!prev) return prev
            const updated = fresh.find((a: Appointment) => a.id === prev.id)
            return updated ?? prev
          })
        } catch {}
      }, 30000) // was 20000ms; eased off to reduce steady DB load
      return () => clearInterval(iv)
    }
    else if (tab === 'requests') {
      fetchAppointments('requests')
      const iv = setInterval(() => fetchAppointments('requests'), 30000) // was 20000ms; eased off to reduce steady DB load
      return () => clearInterval(iv)
    }
    else if (tab === 'intake') fetchAppointments('pending')
    else if (tab === 'checkout') fetchAppointments('today')
    else if (tab === 'cashier') {
      fetchReports()
      fetchCashierLogins()
      const iv = setInterval(() => fetchReports(), 25000) // was 15000ms; eased off to reduce steady DB load
      return () => clearInterval(iv)
    }
    else if (tab === 'reports') { fetchReports(); fetchPayroll() }
    else if (tab === 'deleted_noshow') { fetchNoShowAppts(); fetchDeletedAppts() }
    else if (tab === 'blocklist') fetchBlocklist()
  }, [authed, tab, fetchCalendar, fetchClients, fetchVaccineRecords, fetchPayroll, fetchPayrollSent, fetchSettings, fetchAppointments, fetchReports, fetchCashierLogins, calendarMonth, fetchNoShowAppts, fetchDeletedAppts])

  // Poll pending count every 30s so badge always stays current
  useEffect(() => {
    if (!authed) return
    fetchPendingCount()
    const interval = setInterval(fetchPendingCount, 30_000)
    return () => clearInterval(interval)
  }, [authed, fetchPendingCount])

  useEffect(() => {
    if (!authed) return
    fetchClockEvents()
    const interval = setInterval(fetchClockEvents, 30_000)
    return () => clearInterval(interval)
  }, [authed, fetchClockEvents])

  // Load vaccine count on auth so badge shows immediately
  useEffect(() => {
    if (!authed) return
    fetch('/api/admin/vaccines')
      .then(r => r.json())
      .then(d => setVaccineCount((d.records ?? []).length))
      .catch(() => {})
  }, [authed])

  // Load clients on auth so the "Not Opted In" badge shows immediately,
  // without requiring a visit to the Pet Parents or Not Opted In tab first.
  useEffect(() => {
    if (!authed) return
    fetchClients()
  }, [authed, fetchClients])

  // Load staff + service prices on auth so detail panel works from any tab
  useEffect(() => {
    if (!authed) return
    fetch('/api/admin/staff')
      .then(r => r.json())
      .then(d => setStaff(d.staff || []))
      .catch(() => {})
    // Load services/pricing so tier buttons always show correct prices
    fetch('/api/admin/settings')
      .then(r => r.json())
      .then(d => {
        const s = d.settings || {}
        let loadedSvcs = services
        if (s.services) {
          try { loadedSvcs = JSON.parse(s.services) } catch {}
        }
        let pricingMap: Record<string, {label:string;price:string}[]> = {}
        if (s.service_pricing) {
          try { pricingMap = JSON.parse(s.service_pricing) } catch {}
        }
        setServices(loadedSvcs.map((svc: ServiceDef) => ({
          ...svc,
          visible: svc.visible === false || (svc as {visible?:unknown}).visible === 'false' ? false : true,
          tiers: svc.tiers ?? pricingMap[svc.id] ?? DEFAULT_TIERS.map(t => ({...t})),
          category: inferServiceCategory(svc),
        })))
        if (s.open_time) setOpenTime(s.open_time)
        if (s.close_time) setCloseTime(s.close_time)
      })
      .catch(() => {})
  }, [authed])

  // Keep pending count in sync — only count truly pending (not confirmed) appointments
  useEffect(() => {
    if (tab === 'requests') {
      setPendingCount(appointments.filter(a => a.status === 'pending').length)
    } else if (tab === 'intake') {
      setPendingCount(appointments.length)
      setIntakeCount(appointments.filter(x => x.is_new_client !== false).length)
    }
  }, [tab, appointments])

  const handleAction = async (id: string, action: 'confirm'|'decline'|'start'|'complete'|'no-show'|'cancel-today') => {
    setActionLoading(id+action)
    try {
      const res = await fetch(`/api/admin/appointments/${id}`, { method:'PATCH', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action }) })
      const data = await res.json()
      if (data.success) {
        const msg = action==='confirm' ? 'Confirmed! SMS sent.' : action==='decline' ? 'Declined.' : action==='start' ? 'Checked in!' : action==='no-show' ? 'Marked as no-show.' : action==='cancel-today' ? 'Appointment cancelled.' : 'Marked complete!'
        showToast(msg)
        if (tab==='today'||tab==='checkout') fetchAppointments('today')
        else if (tab==='requests') fetchAppointments('requests')
        else if (tab==='intake') fetchAppointments('pending')
        refreshCalDayAppts()
      }
    } catch { showToast('Something went wrong.') }
    setActionLoading(null)
  }

  // ── Auth gate ────────────────────────────────────────────────────────────
  // Real login now happens on /login (username + password against the staff
  // table). If we get here unauthenticated, we're just mid-redirect there.
  if (!authed) return (
    <div className="min-h-screen bg-white flex items-center justify-center p-6">
      {!checkingAuth && (
        <div className="flex flex-col items-center">
          <Image src="/logo.png" alt="Kokoni" width={140} height={140} className="mb-4" />
          <p className="text-sm text-gray-400">Redirecting to login…</p>
        </div>
      )}
    </div>
  )

  // Staff calendar widget — the Wylie/Mia day schedule grid. Embedded in both Recent
  // Confirmed and Pending Request (per Semira's request), reading from calDayAppts so it
  // never conflicts with whatever Pending Request's own tables are showing.
  // Distinct banner colors per groomer column so e.g. Wylie vs. Mia pop out
  // at a glance instead of blending into the same gray header. Cycles if
  // there are more groomers than colors. bg/border pair share a hue so the
  // 2px bottom border reads as a clear accent instead of fighting bg-gray-200.
  const STAFF_BANNER_COLORS = [
    { bg: 'bg-sky-100', border: 'border-b-sky-400', text: 'text-sky-800' },
    { bg: 'bg-violet-100', border: 'border-b-violet-400', text: 'text-violet-800' },
    { bg: 'bg-amber-100', border: 'border-b-amber-400', text: 'text-amber-800' },
    { bg: 'bg-emerald-100', border: 'border-b-emerald-400', text: 'text-emerald-800' },
    { bg: 'bg-rose-100', border: 'border-b-rose-400', text: 'text-rose-800' },
    { bg: 'bg-teal-100', border: 'border-b-teal-400', text: 'text-teal-800' },
  ]

  // Distinct colors per SERVICE so e.g. Asian Fusion vs. Simply Cute pop out on the
  // Staff Schedule grid at a glance instead of every appointment looking the same.
  // Looked up by the service's position in Settings (stable as long as services
  // aren't reordered); falls back to a simple hash of the service id for anything
  // not found there, so a custom/legacy service still gets a consistent color.
  const SERVICE_BLOCK_COLORS = [
    { bg: 'bg-sky-50', border: 'border-sky-300', text: 'text-sky-800' },
    { bg: 'bg-violet-50', border: 'border-violet-300', text: 'text-violet-800' },
    { bg: 'bg-amber-50', border: 'border-amber-300', text: 'text-amber-800' },
    { bg: 'bg-emerald-50', border: 'border-emerald-300', text: 'text-emerald-800' },
    { bg: 'bg-rose-50', border: 'border-rose-300', text: 'text-rose-800' },
    { bg: 'bg-teal-50', border: 'border-teal-300', text: 'text-teal-800' },
  ]
  const serviceBlockColor = (serviceId: string) => {
    const idx = services.findIndex(s => s.id === serviceId)
    const key = idx >= 0 ? idx : Array.from(serviceId).reduce((h, ch) => h + ch.charCodeAt(0), 0)
    return SERVICE_BLOCK_COLORS[key % SERVICE_BLOCK_COLORS.length]
  }

  const renderStaffCalendar = (showConfirmedList: boolean = true) => {
            const dayStr = todayViewDate
            const isTodayCal = dayStr === salonDayStr()
            const shiftCal = (days: number) => { const d = new Date(dayStr + 'T12:00:00'); d.setDate(d.getDate() + days); setTodayViewDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) }
            const calLabel = new Date(dayStr + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
            const CAL_DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
            const calDow = new Date(dayStr + 'T12:00:00').getDay()
            const calDayName = CAL_DAY_NAMES[calDow]
            const storeClosedToday = blockedDates.some(bd => bd.date === dayStr) || (!openDays.includes(calDow) && !specialOpenDates.includes(dayStr))

            const CAL_START = 8 * 60, CAL_END = 19 * 60, CAL_PX = 1.6
            const fmtCalMin = (mins: number) => {
              let h = Math.floor(mins / 60), m = mins % 60
              const ap = h >= 12 ? 'PM' : 'AM'
              let h12 = h % 12; if (h12 === 0) h12 = 12
              return `${h12}:${m.toString().padStart(2, '0')} ${ap}`
            }

            const groomers = staff.filter(s => s.is_active && s.role === 'groomer')

            // Real per-appointment block length: look up the actual service (and, when
            // it's size-tiered, the matching size) from Settings' duration field, so the
            // calendar reflects e.g. "Asian Fusion = 1.5h" instead of a flat guess.
            // Falls back to 45 min for any service/tier that hasn't had a duration set yet.
            const parseDurationStr = (s?: string | null): number | null => {
              if (!s) return null
              const hMatch = s.match(/(\d+(?:\.\d+)?)\s*h/i)
              if (hMatch) return Math.round(parseFloat(hMatch[1]) * 60)
              const mMatch = s.match(/(\d+)\s*m/i)
              if (mMatch) return parseInt(mMatch[1])
              const num = parseFloat(s)
              return isNaN(num) ? null : Math.round(num)
            }
            const serviceDurationMin = (serviceId: string, sizeTier?: string | null): number => {
              const svc = services.find(sv => sv.id === serviceId)
              // A "single price" service (no per-size tiers) stores its duration directly on
              // the service object instead of inside `tiers` — fall back to that before the
              // generic 45-min default, matching /api/slots' calculation.
              if (!svc?.tiers?.length) return parseDurationStr(svc?.duration) ?? 45
              const tier = svc.tiers.find(t => t.label === sizeTier) || svc.tiers[0]
              return parseDurationStr(tier?.duration) ?? 45
            }

            const workFor = (s: StaffMember): { start: number; end: number } | null => {
              if (storeClosedToday) return null
              if (s.days_off?.includes(dayStr)) return null
              const special = s.special_hours?.[dayStr]
              if (special?.start && special?.end) {
                const [sh, sm] = special.start.split(':').map(Number)
                const [eh, em] = special.end.split(':').map(Number)
                if (isNaN(sh) || isNaN(eh)) return null
                return { start: sh * 60 + (sm || 0), end: eh * 60 + (em || 0) }
              }
              const wh = s.work_hours?.[calDayName]
              if (!wh?.start || !wh?.end) return null
              const [sh, sm] = wh.start.split(':').map(Number)
              const [eh, em] = wh.end.split(':').map(Number)
              if (isNaN(sh) || isNaN(eh)) return null
              const start = sh * 60 + (sm || 0), end = eh * 60 + (em || 0)
              if (end <= start) return null
              return { start, end }
            }

            const dayAppts = calDayAppts.filter(a => a.appointment_date === dayStr && a.status !== 'cancelled')
            const unassignedAppts = dayAppts.filter(a => a.status === 'confirmed' && !a.assigned_groomer && !a.assigned_bather)
            // Confirmed, staff assigned, groomer confirmed — fully ready to happen. Moved here
            // from Pending Request's "Confirmed & Scheduled" section since these don't need any
            // more action; this is where the day's already-settled schedule actually lives.
            const dayFullyConfirmedAppts = dayAppts.filter(a =>
              a.status === 'confirmed' && (a.assigned_groomer || a.assigned_bather) && a.groomer_confirmed
            )
            const nowMinCal = (() => { const n = new Date(); return n.getHours() * 60 + n.getMinutes() })()
            // Other dogs from the same client booked together — see group_id on Appointment.
            const groupSiblingNames = (appt: Appointment): string[] =>
              appt.group_id
                ? dayAppts.filter(a => a.group_id === appt.group_id && a.id !== appt.id).map(a => a.pets?.name).filter((n): n is string => !!n)
                : []

            return (
              <div>
                <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                  <div className="flex items-center gap-2">
                    <button onClick={() => shiftCal(-1)} className="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-lg">‹</button>
                    <div className="relative">
                      <span className="text-base font-bold text-gray-800">{isTodayCal ? 'Today' : calLabel}</span>
                      {!isTodayCal && <span className="block text-[11px] text-gray-400 -mt-0.5">{calLabel}</span>}
                      <input type="date" value={dayStr}
                        onChange={e => e.target.value && setTodayViewDate(e.target.value)}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full" title="Pick a date" />
                    </div>
                    <button onClick={() => shiftCal(1)} className="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-lg">›</button>
                  </div>
                  {!isTodayCal && (
                    <button onClick={() => setTodayViewDate(salonDayStr())}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-sky-600 text-white hover:bg-sky-700">Jump to Today</button>
                  )}
                </div>

                {calDayLoading && <p className="text-gray-400 text-sm">Loading...</p>}

                {!calDayLoading && (
                  <>
                    {/* Confirmed & Scheduled — shown above the day's staff calendar so the
                        already-settled schedule (confirmed, staff assigned, groomer confirmed)
                        is visible before the grid. Hidden when embedded in Pending Request,
                        which already lists these. */}
                    {showConfirmedList && dayFullyConfirmedAppts.length > 0 && (
                      <div className="mt-5">
                        <p className="text-xs font-bold uppercase tracking-widest text-emerald-600 mb-2">Confirmed &amp; Scheduled</p>
                        <div className="bg-white rounded-2xl border border-emerald-100 overflow-hidden">
                          <div className="overflow-x-auto"><div className="min-w-[520px]">
                          <div className="px-5 py-3 border-b border-gray-100 bg-emerald-50 grid grid-cols-6 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                            <span>Date</span><span>Time</span><span>Pet</span><span>Owner</span><span>Service</span><span>Status</span>
                          </div>
                          {dayFullyConfirmedAppts.map(appt => (
                            <div key={appt.id} onClick={() => openApptDetail(appt)} className="px-5 py-3 border-b border-gray-50 grid grid-cols-6 items-center hover:bg-emerald-50/50 cursor-pointer">
                              <span className="text-sm font-semibold text-gray-800">{formatDate(appt.appointment_date)}</span>
                              <span className="text-sm text-gray-600">{appt.appointment_time}</span>
                              <div className="flex items-center gap-2">
                                {appt.pets?.photo_url
                                  ? <img src={appt.pets.photo_url} className="w-7 h-7 rounded-full object-cover" alt="" />
                                  : <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-xs">🐶</div>}
                                <span className="text-sm">{appt.pets?.name}</span>{appt.is_new_client && <span className="text-amber-500" title="First-time client">⭐</span>}
                          {appt.group_id && groupSiblingNames(appt).length > 0 && (
                            <span className="text-[10px] font-semibold text-violet-600 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded-full whitespace-nowrap" title="Booked together, same client">
                              👥 +{groupSiblingNames(appt).join(', ')}
                            </span>
                          )}
                          {(appt as { promo_code?: string | null }).promo_code && (
                            <span className="text-[10px] font-bold text-pink-700 bg-pink-50 border border-pink-200 px-1.5 py-0.5 rounded-full whitespace-nowrap" title="Booked with a promo link">
                              🎟️ {(appt as { promo_code?: string | null }).promo_code}
                            </span>
                          )}
                              </div>
                              <div>
                                <p className="text-sm font-medium text-gray-800">{appt.clients?.name}</p>
                                <p className="text-xs text-gray-400">{appt.clients?.phone}</p>
                              </div>
                              <span className="text-sm text-gray-500">{serviceMap[appt.service] ?? appt.service}</span>
                              <div className="flex flex-col gap-1">
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-1 rounded-full w-fit">✓ Confirmed</span>
                                {appt.assigned_groomer && <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 bg-sky-100 px-2 py-1 rounded-full w-fit">✂️ {firstName(appt.assigned_groomer)} ✓</span>}
                                {false && appt.assigned_bather && <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 bg-sky-100 px-2 py-1 rounded-full w-fit">🛁 {firstName(appt.assigned_bather)} ✓</span>}
                              </div>
                            </div>
                          ))}
                          </div></div>
                        </div>
                      </div>
                    )}

                    {unassignedAppts.length > 0 ? (
                      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-4">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-xs font-bold uppercase tracking-widest text-amber-700">⚠️ Confirmed — Needs Staff</p>
                          <span className="text-xs font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">{unassignedAppts.length}</span>
                        </div>
                        <div className="flex gap-2 overflow-x-auto pb-1">
                          {unassignedAppts.map(a => (
                            <div key={a.id} className={`flex-shrink-0 min-w-[160px] bg-white border rounded-xl px-3 py-2 ${staffCalSelectingId === a.id ? 'ring-2 ring-amber-400 border-amber-300' : 'border-amber-200'}`}>
                              <p className="text-xs font-bold text-amber-700">{a.appointment_time}</p>
                              <p className="text-xs font-semibold text-gray-700 truncate">{a.pets?.name ?? 'Pet'}{a.is_new_client && ' ⭐'} · {serviceMap[a.service] ?? a.service}</p>
                              <button
                                onClick={() => setStaffCalSelectingId(prev => prev === a.id ? null : a.id)}
                                disabled={staffCalAssigning === a.id}
                                className={`mt-1.5 w-full text-xs font-bold px-2 py-1 rounded-lg transition-colors ${staffCalSelectingId === a.id ? 'bg-amber-500 text-white' : 'bg-amber-100 text-amber-700 hover:bg-amber-200'}`}>
                                {staffCalAssigning === a.id ? 'Saving…' : staffCalSelectingId === a.id ? 'Pick staff below →' : 'Assign →'}
                              </button>
                            </div>
                          ))}
                        </div>
                        {staffCalSelectingId && (
                          <p className="text-xs font-semibold text-amber-700 mt-2">👆 Click a staff member&apos;s column below to assign.</p>
                        )}
                      </div>
                    ) : (
                      <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-3 mb-4 text-sm font-semibold text-emerald-700">
                        ✓ All confirmed appointments have staff assigned.
                      </div>
                    )}

                    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                      <div className="overflow-x-auto">
                        <div className="grid" style={{ gridTemplateColumns: `56px repeat(${groomers.length || 1}, minmax(200px, 1fr))`, minWidth: `${56 + (groomers.length || 1) * 200}px` }}>
                          <div className="sticky top-0 bg-gray-50 border-b border-r border-gray-200 z-10"></div>
                          {groomers.map((s, colIdx) => {
                            const w = workFor(s)
                            const isEditingHours = editingHoursStaffId === s.id
                            const hasOverrideToday = !!s.special_hours?.[dayStr]
                            const staffColor = STAFF_BANNER_COLORS[colIdx % STAFF_BANNER_COLORS.length]
                            return (
                              <div key={s.id} className={`sticky top-0 border-b-2 border-r border-gray-200 z-10 text-center py-2 px-2 ${staffColor.bg} ${staffColor.border}`}>
                                <p className={`text-xs font-bold ${staffColor.text}`}>{firstName(s.name)}</p>
                                {isEditingHours ? (
                                  <div className="mt-1 flex flex-col items-center gap-1">
                                    <div className="flex items-center gap-1">
                                      <input type="time" value={editHoursStart} onChange={e => setEditHoursStart(e.target.value)}
                                        className="text-[10px] border border-gray-300 rounded px-1 py-0.5 w-[68px]" />
                                      <span className="text-[10px] text-gray-400">–</span>
                                      <input type="time" value={editHoursEnd} onChange={e => setEditHoursEnd(e.target.value)}
                                        className="text-[10px] border border-gray-300 rounded px-1 py-0.5 w-[68px]" />
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <button onClick={() => saveTodaysHours(s.id, dayStr, editHoursStart, editHoursEnd)} disabled={savingHours}
                                        className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-60">
                                        {savingHours ? '…' : 'Save'}
                                      </button>
                                      {hasOverrideToday && (
                                        <button onClick={() => resetTodaysHours(s.id, dayStr)} disabled={savingHours}
                                          className="text-[10px] font-semibold px-2 py-0.5 rounded bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-60">
                                          Reset
                                        </button>
                                      )}
                                      <button onClick={() => setEditingHoursStaffId(null)} disabled={savingHours}
                                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded text-gray-400 hover:text-gray-600">
                                        ✕
                                      </button>
                                    </div>
                                  </div>
                                ) : storeClosedToday ? (
                                  <p className="text-[10px] font-semibold text-rose-500">Store Closed</p>
                                ) : (
                                  <button
                                    onClick={() => {
                                      setEditingHoursStaffId(s.id)
                                      setEditHoursStart(w ? minToHHMM(w.start) : '09:00')
                                      setEditHoursEnd(w ? minToHHMM(w.end) : '17:00')
                                    }}
                                    className={`text-[10px] font-semibold hover:underline ${w ? 'text-gray-400' : 'text-rose-500'}`}>
                                    {w ? `${fmtCalMin(w.start)} – ${fmtCalMin(w.end)}` : 'Off Today'}{hasOverrideToday && ' ✎'}
                                  </button>
                                )}
                              </div>
                            )
                          })}

                          <div className="relative border-r border-gray-200" style={{ height: `${(CAL_END - CAL_START) * CAL_PX}px` }}>
                            {Array.from({ length: Math.floor((CAL_END - CAL_START) / 60) + 1 }).map((_, i) => {
                              const mins = CAL_START + i * 60
                              return (
                                <div key={i} className="absolute right-1 text-[10px] text-gray-400" style={{ top: `${(mins - CAL_START) * CAL_PX - 6}px` }}>
                                  {fmtCalMin(mins)}
                                </div>
                              )
                            })}
                          </div>

                          {groomers.map(s => {
                            const w = workFor(s)
                            const colHeight = (CAL_END - CAL_START) * CAL_PX
                            const colAppts = dayAppts.filter(a => sameStaff(a.assigned_groomer, s.name))
                            const pickable = staffCalSelectingId !== null && !!w
                            return (
                              <div key={s.id}
                                onClick={() => { if (pickable) quickAssignStaff(staffCalSelectingId as string, s.name) }}
                                className={`relative border-r border-gray-200 ${pickable ? 'cursor-pointer bg-amber-50/40 hover:bg-amber-50' : ''}`}
                                style={{ height: `${colHeight}px` }}>
                                {Array.from({ length: Math.floor((CAL_END - CAL_START) / 60) + 1 }).map((_, i) => (
                                  <div key={i} className="absolute left-0 right-0 border-t border-gray-100" style={{ top: `${i * 60 * CAL_PX}px` }} />
                                ))}
                                {!w ? (
                                  <div className="absolute inset-0" style={{ background: 'repeating-linear-gradient(45deg,#f9fafb,#f9fafb 6px,#f3f4f6 6px,#f3f4f6 12px)' }} />
                                ) : (
                                  <>
                                    {w.start > CAL_START && <div className="absolute left-0 right-0 top-0" style={{ height: `${(w.start - CAL_START) * CAL_PX}px`, background: 'repeating-linear-gradient(45deg,#f9fafb,#f9fafb 6px,#f3f4f6 6px,#f3f4f6 12px)' }} />}
                                    {w.end < CAL_END && <div className="absolute left-0 right-0" style={{ top: `${(w.end - CAL_START) * CAL_PX}px`, height: `${(CAL_END - w.end) * CAL_PX}px`, background: 'repeating-linear-gradient(45deg,#f9fafb,#f9fafb 6px,#f3f4f6 6px,#f3f4f6 12px)' }} />}
                                  </>
                                )}
                                {(() => {
                                  // One groomer can't actually be in two places at once, but shifting a
                                  // later appointment's DISPLAYED time to right after an earlier one ends
                                  // was misleading -- it showed a time the appointment was never actually
                                  // booked at. Overlapping appointments for the same staff member are
                                  // real (e.g. two dogs from the same family) and fine to show
                                  // side-by-side at their true times, so lay overlapping ones out in
                                  // side-by-side lanes instead of ever changing anyone's displayed time.
                                  // Dogs booked together (same group_id) at the same time with this same
                                  // groomer collapse into ONE block listing both dogs; each stays its own
                                  // appointment underneath.
                                  const groupedAppts = colAppts.reduce((acc: (typeof colAppts)[], a) => {
                                    const g = a.group_id
                                      ? acc.find(x => x[0].group_id === a.group_id && x[0].appointment_time === a.appointment_time)
                                      : undefined
                                    if (g) g.push(a); else acc.push([a])
                                    return acc
                                  }, [])
                                  const timed = groupedAppts.map(([a, ...mates]) => {
                                    const d = parseApptTime(a.appointment_date, a.appointment_time)
                                    const startMin = d.getHours() * 60 + d.getMinutes()
                                    // One groomer does the dogs back to back, so the block is the SUM of
                                    // each dog's own service time.
                                    const dur = [a, ...mates].reduce((s, d) => s + serviceDurationMin(d.service, (d as { size_tier?: string | null }).size_tier), 0)
                                    return { a, mates, startMin, dur, endMin: startMin + dur, isAssist: false as boolean }
                                  })
                                  // Jobs where this groomer is the ASSIST for someone else's dog — shown in their column too
                                  // (never grouped with their own dogs), styled differently so they can't be mistaken for their own.
                                  dayAppts
                                    .filter(a => a.helper_groomer && sameStaff(a.helper_groomer, s.name) && !sameStaff(a.assigned_groomer, s.name))
                                    .forEach(a => {
                                      const d = parseApptTime(a.appointment_date, a.appointment_time)
                                      const startMin = d.getHours() * 60 + d.getMinutes()
                                      const dur = serviceDurationMin(a.service, (a as { size_tier?: string | null }).size_tier)
                                      timed.push({ a, mates: [], startMin, dur, endMin: startMin + dur, isAssist: true })
                                    })
                                  timed.sort((x, y) => x.startMin - y.startMin)

                                  type TimedItem = typeof timed[number]
                                  const laidOut: (TimedItem & { lane: number; laneCount: number })[] = []
                                  let cluster: TimedItem[] = []
                                  let clusterEnd = -Infinity
                                  const flushCluster = () => {
                                    if (cluster.length === 0) return
                                    // Greedy interval coloring: give each appointment the first lane whose
                                    // last occupant has already ended by this one's start, else a new lane.
                                    const laneEnds: number[] = []
                                    const withLanes = cluster.map(item => {
                                      let lane = laneEnds.findIndex(end => end <= item.startMin)
                                      if (lane === -1) { lane = laneEnds.length; laneEnds.push(item.endMin) }
                                      else { laneEnds[lane] = item.endMin }
                                      return { ...item, lane }
                                    })
                                    const laneCount = laneEnds.length
                                    withLanes.forEach(item => laidOut.push({ ...item, laneCount }))
                                    cluster = []
                                    clusterEnd = -Infinity
                                  }
                                  timed.forEach(item => {
                                    if (cluster.length > 0 && item.startMin >= clusterEnd) flushCluster()
                                    cluster.push(item)
                                    clusterEnd = Math.max(clusterEnd, item.endMin)
                                  })
                                  flushCluster()

                                  return laidOut.map(({ a, mates, startMin, dur, lane, laneCount, isAssist }) => {
                                    const top = (startMin - CAL_START) * CAL_PX
                                    const h = dur * CAL_PX
                                    const isDone = a.status === 'completed' || !!a.checked_out_at
                                    const isCheckedIn = !!a.checked_in_at && !a.checked_out_at
                                    // Color = service (so different services are easy to tell apart at a
                                    // glance); a dashed border marks an appointment that hasn't checked in yet.
                                    const svcColor = serviceBlockColor(a.service)
                                    const cls = isAssist
                                      ? 'bg-red-50 border-red-400 text-red-800 border-2 border-dashed'
                                      : `${svcColor.bg} ${svcColor.border} ${svcColor.text} ${isDone || isCheckedIn ? 'border-solid' : 'border-dashed'}`
                                    const widthPct = 100 / laneCount
                                    return (
                                      <div key={a.id}
                                        onClick={(e) => { e.stopPropagation(); openApptDetail(a) }}
                                        className={`absolute rounded-lg border px-1.5 py-1 text-[10px] leading-tight overflow-hidden cursor-pointer ${cls}`}
                                        style={{
                                          top: `${Math.max(top, 0)}px`, height: `${Math.max(h - 2, 20)}px`,
                                          left: `calc(${lane * widthPct}% + 2px)`,
                                          width: `calc(${widthPct}% - 4px)`,
                                          ...(isAssist ? { backgroundImage: 'repeating-linear-gradient(135deg, rgba(239,68,68,0.12) 0 6px, transparent 6px 12px)' } : {}),
                                        }}
                                        title={`${[a, ...mates].map(d => d.pets?.name ?? '').join(' + ')} · ${serviceMap[a.service] ?? a.service} · ${fmtCalMin(startMin)}–${fmtCalMin(startMin + dur)}`}>
                                        {isAssist && <p className="font-bold truncate text-[9px] uppercase tracking-wide">🤝 Assist · for {a.assigned_groomer || '—'}{a.helper_status === 'pending' ? ' (pending)' : ''}</p>}
                                        <p className="font-bold truncate">
                                          {[a, ...mates].map((d, di) => (
                                            <span key={d.id}>
                                              {di > 0 && <span className="font-normal opacity-60"> + </span>}
                                              <span onClick={mates.length > 0 ? (e) => { e.stopPropagation(); openApptDetail(d) } : undefined}
                                                className={mates.length > 0 ? 'hover:underline' : ''}>
                                                {d.pets?.name ?? 'Pet'}{d.is_new_client && ' ⭐'}
                                              </span>
                                              {!isAssist && d.helper_groomer && (
                                                <span className="ml-1 font-semibold text-red-600 whitespace-nowrap" title={`Assist: ${d.helper_groomer}${d.helper_status === 'pending' ? ' (pending)' : ''}`}>
                                                  🤝 {d.helper_groomer.split(' ')[0]}{d.helper_status === 'pending' ? '?' : ''}
                                                </span>
                                              )}
                                            </span>
                                          ))}
                                        </p>
                                        <p className="truncate opacity-80">{fmtCalMin(startMin)}–{fmtCalMin(startMin + dur)}</p>
                                        <p className="truncate opacity-80">
                                          {mates.length > 0
                                            ? [a, ...mates].map(d => serviceMap[d.service] ?? d.service).filter((s, i, arr) => arr.indexOf(s) === i).join(' / ')
                                            : (serviceMap[a.service] ?? a.service)}
                                        </p>
                                      </div>
                                    )
                                  })
                                })()}
                                {isTodayCal && nowMinCal >= CAL_START && nowMinCal <= CAL_END && (
                                  <div className="absolute left-0 right-0 border-t-2 border-rose-500 z-10" style={{ top: `${(nowMinCal - CAL_START) * CAL_PX}px` }}>
                                    <div className="w-2 h-2 rounded-full bg-rose-500 -mt-1 -ml-1" />
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                    {groomers.length === 0 && <p className="text-sm text-gray-400 mt-3">No active groomers configured.</p>}
                  </>
                )}
              </div>
            )
  }

  // ── Dashboard ──────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-100 flex">
      {/* Toast */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-gray-800 text-white px-5 py-2.5 rounded-full text-sm shadow-lg">{toast}</div>
      )}

      {/* ── Add Appointment Modal ──────────────────────────────────────────── */}
      {addingApptSlot && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={clearAddApptForm} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="bg-sky-50 border-b border-sky-100 px-6 py-4 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-sky-800 text-base">New Appointment</h3>
                <p className="text-sm text-sky-600 mt-0.5">
                  {new Date(addingApptSlot.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                  {' · '}
                  {(() => {
                    const [h, m] = addingApptSlot.time.split(':')
                    const hour = parseInt(h), period = hour >= 12 ? 'PM' : 'AM'
                    return `${hour % 12 || 12}:${m} ${period}`
                  })()}
                </p>
              </div>
              <button onClick={clearAddApptForm}
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-sky-100 text-sky-500 text-xl font-light">×</button>
            </div>

            {/* Body — scrollable */}
            <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1">

              {/* ── CLIENT ── */}
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Client Phone</label>
                <div className="flex items-center gap-2">
                  <input type="tel" value={addApptPhone}
                    onChange={e => {
                      const val = e.target.value
                      setAddApptPhone(val)
                      // Auto-lookup as soon as 10 digits are entered (no need to tab out)
                      if (val.replace(/\D/g, '').length >= 10) lookupClientByPhone(val)
                    }}
                    onBlur={() => { if (addApptPhone.replace(/\D/g,'').length >= 7) lookupClientByPhone(addApptPhone) }}
                    placeholder="(555) 000-0000" autoFocus
                    className="flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300" />
                  {addApptPhoneLooking && <span className="text-xs text-gray-400">Looking up…</span>}
                </div>
                {addApptClientData ? (
                  <p className="text-sm font-semibold text-emerald-600 mt-1.5">✓ Existing client: {addApptClientData.name}</p>
                ) : addApptPhone.length >= 10 && !addApptPhoneLooking ? (
                  <div className="mt-2 p-3 bg-amber-50 border border-amber-100 rounded-xl space-y-2">
                    <p className="text-xs font-semibold text-amber-700">🆕 New client — fill in details:</p>
                    <div className="grid grid-cols-2 gap-2">
                      <input type="text" value={addApptFirstName} onChange={e => setAddApptFirstName(e.target.value)}
                        placeholder="First name *"
                        className="border border-amber-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                      <input type="text" value={addApptLastName} onChange={e => setAddApptLastName(e.target.value)}
                        placeholder="Last name"
                        className="border border-amber-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                    </div>
                    <input type="email" value={addApptEmail} onChange={e => setAddApptEmail(e.target.value)}
                      placeholder="Email address (optional)"
                      className="w-full border border-amber-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                  </div>
                ) : null}
              </div>

              {/* ── PET ── */}
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Pet</label>
                {addApptClientData && addApptClientData.pets.length > 0 ? (
                  <>
                    <select value={addApptPetId}
                      onChange={e => {
                        const pet = addApptClientData.pets.find(p => p.id === e.target.value)
                        setAddApptPetId(e.target.value)
                        setAddApptPetName(pet?.name || '')
                      }}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300">
                      <option value="">Select a pet…</option>
                      {addApptClientData.pets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    {/* Option to add a new pet for existing client */}
                    {!addApptPetId && (
                      <div className="mt-2 p-3 bg-gray-50 border border-gray-100 rounded-xl space-y-2">
                        <p className="text-xs text-gray-500 font-medium">Or add a new pet:</p>
                        <input type="text" value={addApptPetName} onChange={e => setAddApptPetName(e.target.value)}
                          placeholder="Pet name"
                          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300" />
                        {addApptPetName && (
                          <div className="grid grid-cols-2 gap-2">
                            <BreedInput value={addApptBreed} onChange={setAddApptBreed}
                              className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 w-full" />
                            <select value={addApptWeight} onChange={e => setAddApptWeight(e.target.value)}
                              className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white">
                              <option value="">Size / Weight</option>
                              {WEIGHT_OPTIONS.map(w => <option key={w} value={w}>{w}</option>)}
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-2">
                    <input type="text" value={addApptPetName} onChange={e => setAddApptPetName(e.target.value)}
                      placeholder="Pet name *"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300" />
                    {addApptPetName && (
                      <div className="grid grid-cols-2 gap-2">
                        <BreedInput value={addApptBreed} onChange={setAddApptBreed}
                          className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 w-full" />
                        <select value={addApptWeight} onChange={e => setAddApptWeight(e.target.value)}
                          className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white">
                          <option value="">Size / Weight</option>
                          {WEIGHT_OPTIONS.map(w => <option key={w} value={w}>{w}</option>)}
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* ── ADDITIONAL DOGS (group booking) ── same client, same requested time */}
              {addApptExtraPets.map((extra, idx) => (
                <div key={idx} className="p-3 bg-violet-50 border border-violet-100 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-violet-700 uppercase tracking-wide">Dog {idx + 2} (same client, same time)</span>
                    <button onClick={() => removeExtraApptPet(idx)}
                      className="text-violet-400 hover:text-violet-600 text-lg leading-none">×</button>
                  </div>
                  {addApptClientData && addApptClientData.pets.length > 0 && (
                    <select value={extra.petId}
                      onChange={e => {
                        const pet = addApptClientData.pets.find(p => p.id === e.target.value)
                        updateExtraApptPet(idx, { petId: e.target.value, petName: pet?.name || '' })
                      }}
                      className="w-full border border-violet-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-300">
                      <option value="">Select a pet…</option>
                      {addApptClientData.pets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  )}
                  {(!addApptClientData || addApptClientData.pets.length === 0 || !extra.petId) && (
                    <input type="text" value={extra.petName}
                      onChange={e => updateExtraApptPet(idx, { petName: e.target.value, petId: '' })}
                      placeholder="Pet name *"
                      className="w-full border border-violet-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300" />
                  )}
                  {!extra.petId && extra.petName && (
                    <div className="grid grid-cols-2 gap-2">
                      <BreedInput value={extra.breed} onChange={(v: string) => updateExtraApptPet(idx, { breed: v })}
                        className="border border-violet-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300 w-full" />
                      <select value={extra.weight} onChange={e => updateExtraApptPet(idx, { weight: e.target.value })}
                        className="border border-violet-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300 bg-white">
                        <option value="">Size / Weight</option>
                        {WEIGHT_OPTIONS.map(w => <option key={w} value={w}>{w}</option>)}
                      </select>
                    </div>
                  )}
                  <select value={extra.service} onChange={e => updateExtraApptPet(idx, { service: e.target.value })}
                    className="w-full border border-violet-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-300">
                    {services.filter(s => inferServiceCategory(s) === 'main').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              ))}
              {addApptExtraPets.length < 2 && (
                <button onClick={addExtraApptPet}
                  className="w-full text-sm font-medium text-violet-600 hover:text-violet-700 border border-dashed border-violet-300 rounded-xl py-2 hover:bg-violet-50">
                  + Add another dog (same client, same time)
                </button>
              )}
              {addApptExtraPets.length > 0 && (
                <p className="text-xs text-gray-500">
                  We'll fit each dog into real groomer capacity within 1 hour of{' '}
                  {(() => {
                    const [h, m] = addingApptSlot.time.split(':')
                    const hour = parseInt(h), period = hour >= 12 ? 'PM' : 'AM'
                    return `${hour % 12 || 12}:${m} ${period}`
                  })()} — exact start times are confirmed when you add the appointment.
                </p>
              )}

              {/* ── VACCINE RECORDS ── (only when new pet) */}
              {!addApptPetId && (
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">💉 Vaccine Records</label>
                  <select value={addApptVaccine} onChange={e => setAddApptVaccine(e.target.value)}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300">
                    <option value="pending">⚠️ Not yet — request at appointment</option>
                    <option value="text">📱 Will send via text</option>
                    <option value="email">📧 Will send via email</option>
                    <option value="verified">✓ Already have on file</option>
                  </select>
                  {addApptVaccine === 'pending' && (
                    <p className="text-xs text-amber-600 mt-1">Pet will appear in Vaccine Records tab as pending.</p>
                  )}
                  {(addApptVaccine === 'text' || addApptVaccine === 'email') && (
                    <p className="text-xs text-sky-600 mt-1">Pet will be flagged — remind client to submit records before appointment.</p>
                  )}
                </div>
              )}

              {/* ── SERVICE ── */}
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Service</label>
                <select value={addApptService} onChange={e => setAddApptService(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300">
                  {services.filter(s => inferServiceCategory(s) === 'main').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 pb-5 pt-3 border-t border-gray-100 flex gap-3 shrink-0">
              <button onClick={submitQuickAddAppt}
                disabled={addApptSaving || !addApptPhone || (!addApptPetId && !addApptPetName) || addApptExtraPets.some(p => !p.petId && !p.petName)}
                className="flex-1 bg-sky-500 hover:bg-sky-600 disabled:opacity-40 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors">
                {addApptSaving ? 'Adding…' : 'Add Appointment'}
              </button>
              <button onClick={clearAddApptForm}
                className="px-5 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 font-medium">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Inline Reschedule Modal (Today tab Late rows) ──────────────────── */}
      {inlineRescheduleAppt && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setInlineRescheduleAppt(null)} />
          <div className="relative bg-white rounded-t-3xl w-full max-w-lg px-5 pt-5 pb-8 shadow-2xl">
            {/* Header */}
            <div className="flex items-center gap-3 mb-4">
              {inlineRescheduleAppt.pets?.photo_url
                ? <img src={inlineRescheduleAppt.pets.photo_url} className="w-12 h-12 rounded-2xl object-cover flex-shrink-0" alt="" />
                : <div className="w-12 h-12 rounded-2xl bg-amber-100 flex items-center justify-center text-2xl flex-shrink-0">🐶</div>}
              <div>
                <p className="font-black text-gray-800">{inlineRescheduleAppt.pets?.name}{inlineRescheduleAppt.is_new_client && ' ⭐'} <span className="text-gray-400 font-normal text-sm">· {inlineRescheduleAppt.clients?.name}</span></p>
                <p className="text-sm text-gray-500">{serviceMap[inlineRescheduleAppt.service] ?? inlineRescheduleAppt.service} · {inlineRescheduleAppt.appointment_time}</p>
              </div>
              <button onClick={() => setInlineRescheduleAppt(null)} className="ml-auto text-gray-300 hover:text-gray-500 text-2xl leading-none">✕</button>
            </div>

            {/* Date picker */}
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">New Date</p>
            <input
              type="date"
              value={inlineRescheduleDate}
              min={new Date().toISOString().split('T')[0]}
              className="w-full border-2 border-gray-200 rounded-xl px-4 py-2.5 text-base focus:outline-none focus:border-amber-400 mb-4"
              onChange={async e => {
                const d = e.target.value
                setInlineRescheduleDate(d)
                setInlineRescheduleTime('')
                if (!d) { setInlineRescheduleSlots([]); return }
                setInlineRescheduleLoading(true)
                try {
                  const r = await fetch(`/api/slots?date=${d}&t=${Date.now()}`)
                  const data = await r.json()
                  setInlineRescheduleSlots(Array.isArray(data.slots) ? data.slots : [])
                } catch { setInlineRescheduleSlots([]) }
                setInlineRescheduleLoading(false)
              }}
            />

            {/* Time slots */}
            {inlineRescheduleDate && (
              <>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5">Available Times</p>
                {inlineRescheduleLoading ? (
                  <p className="text-sm text-gray-400 text-center py-3">Checking availability…</p>
                ) : inlineRescheduleSlots.length === 0 ? (
                  <p className="text-sm text-gray-400 text-center py-3">No available slots for this date.</p>
                ) : (
                  <div className="grid grid-cols-4 gap-2 mb-4 max-h-40 overflow-y-auto">
                    {inlineRescheduleSlots.map(t => (
                      <button key={t} onClick={() => setInlineRescheduleTime(t)}
                        className={`py-2 rounded-xl text-xs font-semibold border-2 transition-all ${inlineRescheduleTime === t ? 'bg-amber-500 text-white border-amber-500' : 'border-gray-200 text-gray-700 hover:border-amber-300'}`}>
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Confirm */}
            <button
              disabled={!inlineRescheduleDate || !inlineRescheduleTime || inlineRescheduleSaving}
              onClick={async () => {
                if (!inlineRescheduleAppt || !inlineRescheduleDate || !inlineRescheduleTime) return
                setInlineRescheduleSaving(true)
                try {
                  const res = await fetch(`/api/admin/appointments/${inlineRescheduleAppt.id}`, {
                    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'reschedule', appointment_date: inlineRescheduleDate, appointment_time: inlineRescheduleTime }),
                  })
                  const d = await res.json()
                  if (d.success) {
                    setAppointments(prev => prev.map(a => a.id === inlineRescheduleAppt!.id
                      ? { ...a, appointment_date: inlineRescheduleDate, appointment_time: inlineRescheduleTime, status: 'pending', groomer_confirmed: false }
                      : a))
                    showToast('✓ Rescheduled!')
                    setInlineRescheduleAppt(null)
                  } else {
                    showToast('⚠️ Reschedule failed')
                  }
                } catch { showToast('⚠️ Error') }
                setInlineRescheduleSaving(false)
              }}
              className="w-full py-3.5 rounded-2xl font-black text-base text-white shadow-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-40 transition-colors active:scale-95"
            >
              {inlineRescheduleSaving ? 'Saving…' : `✓ Confirm Reschedule${inlineRescheduleTime ? ` · ${inlineRescheduleTime}` : ''}`}
            </button>
          </div>
        </div>
      )}

      {/* ── Appointment Detail Slide-Over ─────────────────────────────────── */}
      {detailAppt && (
        <>
          {/* Backdrop */}
          <div className="fixed inset-0 bg-black/30 z-40" onClick={() => { closeDetailAppt(); setEditingApptWeight(false); setChangingService(false); setShowRescheduleInputs(false) }} />
          {/* Panel */}
          <div className="fixed right-0 top-0 bottom-0 w-full md:w-[480px] bg-white z-50 shadow-2xl flex flex-col overflow-hidden">
            {/* Header */}
            <div className={`px-5 py-4 border-b border-gray-100 ${
              detailAppt.service==='simply_cute' ? 'bg-sky-50' :
              detailAppt.service==='bath_brush'  ? 'bg-teal-50' :
              detailAppt.service==='asian_fusion'? 'bg-pink-50' : 'bg-gray-50'}`}>
              {detailApptBackStack.length > 0 && (
                <button
                  onClick={goBackDetailAppt}
                  className="flex items-center gap-1 text-xs font-semibold text-sky-700 bg-sky-100 hover:bg-sky-200 rounded-full px-2.5 py-1 mb-2 transition-colors"
                >
                  ← Back to {detailApptBackStack[detailApptBackStack.length - 1].pets?.name ?? 'previous'} appointment
                </button>
              )}
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-3">
                  {detailAppt.pets?.photo_url
                    ? <img onClick={() => setPhotoZoom({ url: detailAppt.pets!.photo_url!, name: detailAppt.pets?.name })} src={detailAppt.pets.photo_url} className="cursor-zoom-in w-11 h-11 rounded-full object-cover border-2 border-white shadow" alt="" />
                    : <div className="w-11 h-11 rounded-full bg-white flex items-center justify-center text-2xl shadow">🐶</div>}
                  {photoZoom && typeof document !== 'undefined' && createPortal(
                    <div className="fixed inset-0 z-[400] bg-black/80 flex flex-col items-center justify-center p-4 cursor-zoom-out" onClick={() => setPhotoZoom(null)}>
                      <img src={photoZoom.url} alt="" className="max-w-full max-h-[85vh] rounded-2xl object-contain shadow-2xl" />
                      {photoZoom.name && <p className="mt-3 text-white text-lg font-semibold">{photoZoom.name}</p>}
                      <button className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/20 text-white text-xl" onClick={() => setPhotoZoom(null)}>✕</button>
                    </div>, document.body)}
                  <div>
                    <p className="font-bold text-gray-800 text-lg leading-tight">
                      {canOpenProfile && detailAppt.clients?.phone
                        ? <button type="button" title="打開狗狗檔案 Open pet profile" className="text-left hover:text-sky-700 hover:underline"
                            onClick={() => openPetProfile(detailClient?.phone ?? detailAppt.clients!.phone, detailAppt.pets?.id)}>{detailAppt.pets?.name}</button>
                        : detailAppt.pets?.name}{detailAppt.is_new_client && ' ⭐'}
                    </p>
                    <p className="text-xs text-gray-500">{detailAppt.pets?.breed} · {detailAppt.clients?.name}</p>
                  </div>
                </div>
                <button onClick={() => { closeDetailAppt(); setEditingApptWeight(false); setChangingService(false); setShowRescheduleInputs(false) }} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-200 text-gray-500 text-xl">×</button>
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className={`text-xs px-2.5 py-1 rounded-full font-semibold ${
                  detailAppt.service==='simply_cute' ? 'bg-sky-200 text-sky-800' :
                  detailAppt.service==='bath_brush'  ? 'bg-teal-200 text-teal-800' :
                  detailAppt.service==='asian_fusion'? 'bg-pink-200 text-pink-800' : 'bg-indigo-100 text-indigo-700'}`}>
                  {services.find(s => s.id === detailAppt.service)?.name ?? serviceMap[detailAppt.service] ?? detailAppt.service}
                </span>
                <span className="text-xs text-gray-500">{formatDate(detailAppt.appointment_date)} · {detailAppt.appointment_time}</span>
                {(detailAppt as { promo_code?: string | null }).promo_code && (
                  <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-pink-100 text-pink-700 border border-pink-200 whitespace-nowrap" title="Booked with a promo link — the coupon is pre-selected at checkout">
                    🎟️ {(detailAppt as { promo_code?: string | null }).promo_code}
                  </span>
                )}
                <span className={`ml-auto text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[detailAppt.status]??'bg-gray-100 text-gray-500'}`}>{detailAppt.status}</span>
              </div>
              {/* Dogs booked together (same group_id): each is its own appointment, so switch
                  between them here to assign each dog its own groomer. */}
              {detailAppt.group_id && (() => {
                const seen = new Set<string>()
                const sibs = [...appointments, ...calendarAppts, ...calDayAppts].filter(a => {
                  if (a.id === detailAppt.id || a.group_id !== detailAppt.group_id || a.appointment_date !== detailAppt.appointment_date || seen.has(a.id)) return false
                  seen.add(a.id); return true
                })
                if (sibs.length === 0) return null
                return (
                  <div className="mt-3">
                    <p className="text-[11px] font-semibold text-gray-500 mb-1">🐾 Booked together 一起預約 — tap a dog to assign its own groomer 點選狗狗可分別指派美容師</p>
                    <div className="flex flex-wrap gap-1.5">
                      {[detailAppt, ...sibs].map(d => {
                        const cur = d.id === detailAppt.id
                        return (
                          <button key={d.id} onClick={cur ? undefined : () => openApptDetail(d)} disabled={cur}
                            className={`text-xs px-2.5 py-1 rounded-full border font-semibold ${cur ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-sky-700 border-sky-300 hover:bg-sky-50'}`}>
                            {d.pets?.name ?? 'Pet'} · ✂️ {d.assigned_groomer ? d.assigned_groomer.split(' ')[0] : '—'}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}
            </div>

            {/* Tabs */}
            <div className="flex border-b border-gray-100 bg-white">
              {([
                { key: 'appt',     label: '📋 Appointment' },
                { key: 'customer', label: '👤 Customer' },
                { key: 'payment',  label: '📖 History' },
                { key: 'future',   label: '📅 Future' },
                { key: 'notes',    label: '📝 Customer Notes 客人備註' },
              ] as const).map(t => (
                <button key={t.key} onClick={() => setDetailTab(t.key)}
                  className={`flex-1 text-xs py-2.5 font-medium border-b-2 transition-colors ${detailTab===t.key ? 'border-sky-500 text-sky-700' : 'border-transparent text-gray-400 hover:text-gray-600'}`}>
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tab content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">

              {/* ── APPOINTMENT TAB ──────────────────────── */}
              {detailTab === 'appt' && (
                <>
                  {/* ── Appointment confirmation actions (pending only) ── */}
                  {detailAppt.status === 'pending' && (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                      <p className="text-xs font-semibold text-amber-600 uppercase tracking-wide mb-3">⏳ Pending Request</p>
                      <div className="flex gap-2">
                        <button onClick={() => detailHandleAction('confirm')} disabled={!!detailActionLoading}
                          className="flex-1 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-bold rounded-xl disabled:opacity-50">
                          {detailActionLoading==='confirm' ? '…' : '✓ Confirm'}
                        </button>
                        <button onClick={() => detailHandleAction('decline')} disabled={!!detailActionLoading}
                          className="flex-1 py-2.5 bg-rose-500 hover:bg-rose-600 text-white text-sm font-bold rounded-xl disabled:opacity-50">
                          {detailActionLoading==='decline' ? '…' : '✕ Decline'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ── Assign Staff ── */}
                  <div className="bg-gray-50 rounded-2xl p-4">
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Assign Staff</p>
                      <button onClick={saveStaffAssignment} disabled={savingStaff}
                        className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${savingStaff ? 'bg-gray-200 text-gray-500' : 'bg-sky-600 hover:bg-sky-700 text-white'}`}>
                        {savingStaff ? 'Saving…' : 'Save Staff'}
                      </button>
                    </div>
                    {(() => {
                      const apptDate = detailAppt.appointment_date
                      // Admin accounts are dashboard-only logins, not assignable groomers/bathers.
                      const activeStaff = staff.filter(s => s.is_active && s.role !== 'admin')
                      const isOff = (s: StaffMember | undefined) => {
                        // Groomer may not be in the active list (e.g. switched to Off) — don't crash.
                        if (!s) return false
                        if (s.days_off?.includes(apptDate)) return true
                        // Store is closed this day of the week — nobody's actually working,
                        // regardless of what's saved in days_off / work_hours.
                        const [y, mo, d] = apptDate.split('-').map(Number)
                        const dow = new Date(y, mo - 1, d).getDay()
                        return !openDays.includes(dow) && !specialOpenDates.includes(apptDate)
                      }

                      const StaffPicker = ({ icon, label, value, onChange }: { icon: string; label: string; value: string; onChange: (v: string) => void }) => (
                        <div>
                          <p className="text-xs text-gray-500 mb-2">{icon} {label}</p>
                          <div className="flex flex-wrap gap-1.5">
                            <button onClick={() => onChange('')}
                              className={`text-xs px-2.5 py-1 rounded-lg border transition-colors ${!value ? 'bg-gray-200 text-gray-700 border-gray-300 font-semibold' : 'bg-white text-gray-400 border-gray-200 hover:bg-gray-50'}`}>
                              None
                            </button>
                            {activeStaff.map(s => {
                              const off = isOff(s)
                              const selected = value === s.name
                              return (
                                <button key={s.id} onClick={() => onChange(selected ? '' : s.name)}
                                  className={`text-xs px-2.5 py-1 rounded-lg border transition-colors flex items-center gap-1 ${
                                    selected
                                      ? off ? 'bg-red-100 text-red-700 border-red-300 font-semibold'
                                             : 'bg-sky-100 text-sky-700 border-sky-300 font-semibold'
                                      : off ? 'bg-white text-red-400 border-red-200 hover:bg-red-50'
                                             : 'bg-white text-gray-600 border-gray-200 hover:bg-sky-50'
                                  }`}>
                                  {s.first_name || s.name.split(' ')[0]}
                                  {off && <span title="Day off">🚫</span>}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )

                      const offWarnings = [
                        detailGroomer && isOff(activeStaff.find(s => s.name === detailGroomer)) ? `✂️ ${firstName(detailGroomer)} is off that day` : null,
                        detailBather  && isOff(activeStaff.find(s => s.name === detailBather))  ? `🛁 ${firstName(detailBather)} is off that day`  : null,
                      ].filter(Boolean)

                      return (
                        <div className="space-y-3">
                          <StaffPicker icon="✂️" label="Groomer" value={detailGroomer} onChange={setDetailGroomer} />
                          {offWarnings.length > 0 && (
                            <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2 space-y-0.5">
                              {offWarnings.map(w => <p key={w} className="text-xs font-semibold text-red-600">⚠️ {w}</p>)}
                            </div>
                          )}
                        </div>
                      )
                    })()}
                    {assistInfo(detailAppt) && (() => {
                      const i = assistInfo(detailAppt)!
                      return (
                        <div className={`mt-3 rounded-xl border px-3 py-2 ${i.pending ? 'bg-amber-50 border-amber-200' : 'bg-emerald-50 border-emerald-200'}`}>
                          <p className="text-xs font-bold uppercase tracking-widest text-amber-600">🤝 Assist</p>
                          <p className="text-sm font-semibold text-gray-800 mt-0.5">
                            {i.name}{' '}
                            <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${i.pending ? 'text-amber-700 bg-amber-100' : 'text-emerald-700 bg-emerald-100'}`}>
                              {i.pending ? '⏳ Waiting for confirmation' : '✓ Confirmed'}
                            </span>
                          </p>
                          <p className="text-xs text-gray-500 mt-0.5">{i.terms}</p>
                          <p className="text-xs text-gray-700 mt-0.5">
                            {i.estimate != null ? <>Assist pay: <span className="font-bold">${i.estimate.toFixed(2)}</span> (taken from {firstName(detailAppt.assigned_groomer)}&apos;s earnings){i.pending ? ' — not counted until confirmed' : ''}</> : 'Assist pay: calculated once the client has paid'}
                          </p>
                        </div>
                      )
                    })()}
                    {(detailAppt.assigned_groomer || detailAppt.assigned_bather) && (
                      <p className="text-xs text-gray-400 mt-2">
                        Saved: {detailAppt.assigned_groomer ? `✂️ ${firstName(detailAppt.assigned_groomer)}` : ''}
                      </p>
                    )}
                    {staff.filter(s => s.is_active).length === 0 && (
                      <p className="text-xs text-amber-600 mt-2">⚠️ No active staff — add staff in Settings first</p>
                    )}
                  </div>

                  {/* ── Grooming Pipeline (view-only — controlled by kiosk & grooming board) ── */}
                  {detailAppt.status !== 'pending' && detailAppt.status !== 'cancelled' && (() => {
                    const gs = detailAppt.grooming_status   // null = not checked in yet
                    if (!gs) return (
                      <div className="bg-gray-50 rounded-2xl p-4 flex items-center gap-3">
                        <span className="text-xl">🚶</span>
                        <div>
                          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Grooming Status</p>
                          <p className="text-sm text-gray-400 mt-0.5">Not checked in yet</p>
                        </div>
                        <span className="ml-auto text-xs text-gray-400 italic">Updated by kiosk &amp; groomer</span>
                      </div>
                    )
                    const curIdx = GROOMING_STAGE_ORDER.indexOf(gs)
                    const curStage = GROOMING_STAGES[curIdx] || GROOMING_STAGES[0]
                    const isDone = gs === 'done'
                    return (
                      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                        {/* Header */}
                        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
                          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Grooming Status</p>
                          <span className="text-xs text-gray-400 italic">Updated by kiosk &amp; groomer</span>
                        </div>

                        {/* Stage pills — view only */}
                        <div className="px-4 pt-4 pb-2 flex items-center gap-1 flex-wrap">
                          {GROOMING_STAGES.map((s, i) => {
                            const isPast = curIdx > i
                            const isCur  = curIdx === i
                            return (
                              <div key={s.id} className="flex items-center gap-1">
                                <div className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border-2 ${
                                  isCur  ? `${s.bg} ${s.border} ${s.text} shadow-sm scale-105` :
                                  isPast ? 'bg-gray-100 border-gray-200 text-gray-400' :
                                           'bg-gray-50 border-gray-100 text-gray-300'
                                }`}>
                                  <span>{s.icon}</span>
                                  <span className="hidden sm:inline">{s.label}</span>
                                </div>
                                {i < 4 && <span className="text-gray-200 text-xs">›</span>}
                              </div>
                            )
                          })}
                        </div>

                        {/* Current stage label + time + grooming duration */}
                        <div className="px-4 pb-4 space-y-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-xs font-bold px-2 py-1 rounded-lg ${curStage.bg} ${curStage.text}`}>
                              {curStage.icon} {curStage.label}
                            </span>
                            {detailAppt.grooming_status_updated_at && (
                              <span className="text-xs text-gray-400">
                                since {new Date(detailAppt.grooming_status_updated_at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:SALON_TZ})}
                              </span>
                            )}
                            {isDone && (
                              <span className="text-xs font-bold text-pink-600 ml-auto">🎉 Pet has gone home!</span>
                            )}
                          </div>
                          {/* Grooming duration — shown when groomer has started */}
                          {detailAppt.grooming_started_at && (
                            <div className="flex items-center gap-2 bg-sky-50 border border-sky-100 rounded-xl px-3 py-2">
                              <span className="text-base">✂️</span>
                              <div>
                                <p className="text-xs font-semibold text-sky-700">
                                  Grooming started at {new Date(detailAppt.grooming_started_at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:SALON_TZ})}
                                </p>
                                {(() => {
                                  const dur = groomingDuration(detailAppt.grooming_started_at, detailAppt.grooming_finished_at)
                                  return gs !== 'done' && dur ? (
                                    <p className="text-xs text-sky-500">Working for {dur}</p>
                                  ) : gs === 'done' && dur ? (
                                    <p className="text-xs text-sky-500">Took {dur} total</p>
                                  ) : null
                                })()}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })()}

                  {/* ── Health Check Detail ─────────────────── */}
                  {detailAppt.health_check && (() => {
                    const hc = detailAppt.health_check as any
                    const SECTIONS = [
                      { key: 'eyes',  emoji: '👁️', label: 'Eyes',         labelZh: '眼睛' },
                      { key: 'ears',  emoji: '👂', label: 'Ears',         labelZh: '耳朵' },
                      { key: 'nose',  emoji: '👃', label: 'Nose',         labelZh: '鼻子' },
                      { key: 'mouth', emoji: '😬', label: 'Mouth / Teeth',labelZh: '嘴巴/牙齒' },
                      { key: 'paws',  emoji: '🐾', label: 'Paw Pads',     labelZh: '腳掌' },
                      { key: 'skin',  emoji: '🧴', label: 'Skin & Coat',  labelZh: '皮膚/毛髮' },
                    ]
                    const isNewFormat = SECTIONS.some(s => Array.isArray(hc[s.key]))
                    const cleared: string[] = Array.isArray(hc.cleared_sections) ? hc.cleared_sections : []
                    const totalIssues = SECTIONS.reduce((sum, s) => {
                      const val = hc[s.key]
                      if (isNewFormat) return sum + (Array.isArray(val) ? val.length : 0)
                      return sum + (val === false ? 1 : 0)
                    }, 0)
                    const allNormal = isNewFormat ? (cleared.length === 6 && totalIssues === 0)
                      : SECTIONS.every(s => hc[s.key] === true)
                    return (
                      <div className="bg-sky-50 border border-sky-100 rounded-2xl p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-sky-700 uppercase tracking-wide">🩺 Initial Health Check</p>
                          {detailAppt.health_check_completed_at && (
                            <span className="text-xs text-sky-400">{new Date(detailAppt.health_check_completed_at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:SALON_TZ})}</span>
                          )}
                        </div>
                        {allNormal ? (
                          <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-xl px-3 py-2">
                            <span>✅</span>
                            <div>
                              <p className="text-xs font-bold text-green-700">All Normal — No Issues Found</p>
                              <p className="text-xs text-green-500">一切正常，沒有發現問題</p>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {SECTIONS.map(s => {
                              const val = hc[s.key]
                              const issues: string[] = isNewFormat
                                ? (Array.isArray(val) ? val : [])
                                : (val === false ? [s.label] : [])
                              const isCleared = isNewFormat ? cleared.includes(s.key) : val === true
                              if (isCleared && issues.length === 0) {
                                return (
                                  <div key={s.key} className="flex items-center gap-2 text-xs text-green-600">
                                    <span>{s.emoji}</span>
                                    <span className="font-medium">{s.label}</span>
                                    <span className="text-green-400">· Normal ✓</span>
                                  </div>
                                )
                              }
                              if (issues.length > 0) {
                                return (
                                  <div key={s.key} className="bg-rose-50 border border-rose-100 rounded-xl px-3 py-2">
                                    <p className="text-xs font-semibold text-rose-700">{s.emoji} {s.label} <span className="text-rose-400">/ {s.labelZh}</span></p>
                                    <ul className="mt-1 space-y-0.5">
                                      {issues.map((iss: string) => (
                                        <li key={iss} className="text-xs text-rose-600">⚠️ {iss.replace(/_/g,' ')}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )
                              }
                              return null
                            })}
                          </div>
                        )}
                        {hc.groomer_notes_english && (
                          <div className="bg-white border border-rose-100 rounded-xl px-3 py-2 space-y-0.5">
                            <p className="text-xs font-semibold text-rose-600">🏥 Health Concerns / 健康狀況</p>
                            <p className="text-xs text-gray-600">{hc.groomer_notes_english}</p>
                            {hc.groomer_notes_chinese && <p className="text-xs text-gray-400">{hc.groomer_notes_chinese}</p>}
                          </div>
                        )}
                      </div>
                    )
                  })()}

                  {/* ── Quality Check Detail ─────────────────── */}
                  {detailAppt.grooming_quality && (() => {
                    const q = detailAppt.grooming_quality as any
                    const ITEMS = [
                      { key: 'nails_trimmed', oldKey: 'nails_trimmed', emoji: '✂️', en: 'Nails Trimmed',  zh: '剪指甲' },
                      { key: 'ears_cleaned',  oldKey: 'ears_cleaned',  emoji: '👂', en: 'Ears Cleaned',   zh: '清耳朵' },
                      { key: 'tangles_free',  oldKey: 'coat_brushed',  emoji: '🪮', en: 'Tangles Free',   zh: '無毛結' },
                      { key: 'sanitary_trim', oldKey: 'bath_completed',emoji: '🧼', en: 'Sanitary Trim',  zh: '衛生修剪' },
                      { key: 'paw_pad_trim',  oldKey: 'paw_pads_cleared',emoji:'🐾', en: 'Paw Pad Trim', zh: '腳掌修剪' },
                      { key: 'perfume_spray', oldKey: 'styling_finished',emoji:'🌸', en: 'Perfume Spray', zh: '噴香水' },
                    ]
                    const doneCount = ITEMS.filter(i => q[i.key] || q[i.oldKey]).length
                    const allDone = doneCount === ITEMS.length
                    return (
                      <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">🎯 Grooming Quality Check</p>
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${allDone ? 'bg-emerald-200 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>{doneCount}/{ITEMS.length}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {ITEMS.map(item => {
                            const done = q[item.key] || q[item.oldKey]
                            return (
                              <div key={item.key} className={`flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs ${done ? 'bg-white border border-emerald-200 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>
                                <span>{item.emoji}</span>
                                <div>
                                  <p className="font-medium leading-tight">{item.en} {done ? '✓' : ''}</p>
                                  <p className="text-xs opacity-70">{item.zh}</p>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                        {q.customer_note_english && (
                          <div className="bg-white border border-emerald-100 rounded-xl px-3 py-2 space-y-0.5">
                            <p className="text-xs font-semibold text-emerald-600">💌 Note to Customer</p>
                            <p className="text-xs text-gray-600">{q.customer_note_english}</p>
                            {q.customer_note_traditional && <p className="text-xs text-gray-400">{q.customer_note_traditional}</p>}
                          </div>
                        )}
                      </div>
                    )
                  })()}

                  {/* Groomer's diary note for this visit — read-only here. Only the
                      groomer can write/edit this note (from the groomer dashboard);
                      admin/desk and admin/mobile just display it, blank if empty. */}
                  {(() => {
                    const q = (detailAppt.grooming_quality as any) || {}
                    const hasNote = !!(q.groomer_diary || q.groomer_diary_english)
                    return (
                      <div className="bg-purple-50 border border-purple-100 rounded-xl px-3 py-2 space-y-1.5">
                        <p className="text-xs font-semibold text-purple-600">📓 Groomer Notes / 美容師工作日記</p>
                        {hasNote ? (
                          <>
                            <p className="text-xs text-gray-600 mt-0.5">{q.groomer_diary_english || q.groomer_diary}</p>
                            {q.groomer_diary_traditional && q.groomer_diary_traditional !== (q.groomer_diary_english || q.groomer_diary) && (
                              <p className="text-xs text-gray-400">{q.groomer_diary_traditional}</p>
                            )}
                            {q.groomer_diary_author && (
                              <p className="text-[11px] text-purple-300">— {q.groomer_diary_author}</p>
                            )}
                          </>
                        ) : (
                          <p className="text-xs text-gray-400 italic">No note yet</p>
                        )}
                      </div>
                    )
                  })()}

                  {/* Supervisor note for this visit — admin's own note, separate from the
                      groomer's diary above. Admin can add/edit this any time. */}
                  {(() => {
                    const q = (detailAppt.grooming_quality as any) || {}
                    const hasNote = !!q.supervisor_note
                    return (
                      <div className="bg-sky-50 border border-sky-100 rounded-xl px-3 py-2 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-sky-600">👔 Supervisor Note / 店長備註</p>
                          {!editingApptSupervisor && (
                            <button
                              onClick={() => { setEditingApptSupervisor(true); setApptSupervisorDraft(q.supervisor_note || '') }}
                              className="text-xs font-semibold text-sky-600 hover:text-sky-700 px-2 py-0.5 rounded hover:bg-sky-100"
                            >✏️ {hasNote ? 'Edit' : 'Add'}</button>
                          )}
                        </div>
                        {editingApptSupervisor ? (
                          <div className="space-y-2">
                            <textarea
                              autoFocus
                              value={apptSupervisorDraft}
                              onChange={e => setApptSupervisorDraft(e.target.value)}
                              className="w-full border border-sky-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-300 resize-none bg-white"
                              rows={3}
                            />
                            <div className="flex gap-2">
                              <button
                                onClick={() => setEditingApptSupervisor(false)}
                                className="flex-1 py-1.5 text-xs font-semibold text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50 bg-white"
                              >Cancel</button>
                              <button
                                onClick={saveApptSupervisor}
                                disabled={savingApptSupervisor}
                                className="flex-1 py-1.5 bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                              >{savingApptSupervisor ? 'Saving…' : '💾 Save'}</button>
                            </div>
                          </div>
                        ) : hasNote ? (
                          <>
                            <p className="text-xs text-gray-600 mt-0.5">{q.supervisor_note}</p>
                            {q.supervisor_note_author && (
                              <p className="text-[11px] text-sky-300">— {q.supervisor_note_author}</p>
                            )}
                          </>
                        ) : (
                          <p className="text-xs text-gray-400 italic">No note yet</p>
                        )}
                      </div>
                    )
                  })()}

                  {/* ── Service & Pricing card ───────────────── */}
                  {(() => {
                    const svcDef = services.find(s => s.id === detailAppt.service)
                    const svcName = svcDef?.name ?? serviceMap[detailAppt.service] ?? detailAppt.service
                    const tiers = (svcDef?.tiers ?? servicePricing[detailAppt.service] ?? []).filter(t => t.label)
                    const hasPrices = tiers.some(t => t.price)
                    const addOnTotal = detailAddOns.reduce((sum, a) => sum + (parseFloat(a.price) || 0), 0)
                    const baseAmt = parseFloat(detailBasePrice) || 0
                    const subtotalAmt = baseAmt + addOnTotal
                    const selectedCoupon = availableCoupons.find(c => c.id === detailCouponId) ?? null
                    const selectedCoupon2 = selectedCoupon ? (availableCoupons.find(c => c.id === detailCouponId2) ?? null) : null
                    const couponStack = stackedCoupons([selectedCoupon, selectedCoupon2], subtotalAmt)
                    const discountAmt = selectedCoupon ? couponStack.amount : 0
                    const grandTotal = Math.round((subtotalAmt - discountAmt) * 100) / 100
                    // A 100%-off coupon (e.g. Collab) brings the total to $0 — that's
                    // still a real, saveable total, not "no size picked yet".
                    const coveredByCoupon = grandTotal <= 0 && subtotalAmt > 0 && discountAmt > 0
                    const canSaveTotal = grandTotal > 0 || coveredByCoupon
                    const addOnPriority = ['flea shampoo', 'hand stripping']
                    const otherServices = services.filter(s => s.id !== detailAppt.service && inferServiceCategory(s) === 'addon').slice().sort((a, b) => {
                      const ai = addOnPriority.indexOf((a.name ?? '').trim().toLowerCase())
                      const bi = addOnPriority.indexOf((b.name ?? '').trim().toLowerCase())
                      if (ai !== -1 && bi !== -1) return ai - bi
                      if (ai !== -1) return -1
                      if (bi !== -1) return 1
                      return 0
                    })
                    return (
                      <div className={`rounded-2xl p-4 border ${
                        detailAppt.payment_status === 'paid'
                          ? 'bg-emerald-50 border-emerald-100'
                          : 'bg-white border-gray-200'
                      }`}>
                        {/* Header */}
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-gray-800">{svcName}</p>
                            {changingService ? (
                              <div className="flex items-center gap-1.5">
                                <select
                                  defaultValue=""
                                  onChange={async e => {
                                    const newSvcId = e.target.value
                                    if (!newSvcId || !detailAppt) return
                                    setSavingServiceChange(true)
                                    const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
                                      method: 'PATCH',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ action: 'change-service', service: newSvcId }),
                                    })
                                    if (res.ok) {
                                      const resData = await res.json().catch(() => ({}))
                                      const priceCleared = resData?.cleared_price !== false
                                      setDetailAppt(prev => prev ? { ...prev, service: newSvcId, ...(priceCleared ? { payment_amount: null, size_tier: null } : {}) } : prev)
                                      setAppointments(prev => prev.map(a => a.id === detailAppt.id ? { ...a, service: newSvcId, ...(priceCleared ? { payment_amount: null, size_tier: null } : {}) } : a))
                                      setDetailBasePrice('')
                                      setDetailBaseTier('')
                                      setTotalSaved(false)
                                      showToast(priceCleared ? '✓ Service updated — pick a size below and Save Total' : '✓ Service updated')
                                    } else {
                                      showToast('⚠️ Failed to update service')
                                    }
                                    setSavingServiceChange(false)
                                    setChangingService(false)
                                  }}
                                  className="text-xs border border-sky-300 rounded-lg px-2 py-1 bg-white focus:outline-none focus:ring-2 focus:ring-sky-300">
                                  <option value="" disabled>Select service…</option>
                                  {services.filter(s => s.visible !== false && inferServiceCategory(s) === 'main').map(s => (
                                    <option key={s.id} value={s.id}>{s.name}</option>
                                  ))}
                                </select>
                                <button onClick={() => setChangingService(false)}
                                  className="text-xs text-gray-400 hover:text-gray-600">✕</button>
                              </div>
                            ) : (
                              <button onClick={() => setChangingService(true)}
                                className="text-xs text-gray-400 hover:text-sky-600 font-medium border border-gray-200 hover:border-sky-300 px-2 py-0.5 rounded-lg transition-colors">
                                {savingServiceChange ? '…' : '🔄 Change'}
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {detailAppt.payment_status === 'paid'
                              ? <span className="text-xs bg-emerald-100 text-emerald-700 font-semibold px-2.5 py-1 rounded-full">✓ Paid{detailAppt.payment_amount ? ` · $${detailAppt.payment_amount}` : ''}</span>
                              : <span className="text-xs bg-amber-100 text-amber-700 font-semibold px-2.5 py-1 rounded-full">Unpaid</span>
                            }
                            <button
                              onClick={() => {
                                if (!detailEditTiersMode) {
                                  setDetailEditTiers(tiers.map(t => ({...t})))
                                  setDetailEditTiersMode(true)
                                } else {
                                  setDetailEditTiersMode(false)
                                }
                              }}
                              className="text-xs text-gray-400 hover:text-sky-600 font-medium transition-colors">
                              {detailEditTiersMode ? 'Cancel' : '✏️ Edit'}
                            </button>
                          </div>
                        </div>

                        {/* Main service tier selector */}
                        {detailEditTiersMode ? (
                          /* ── Edit mode: editable price inputs ── */
                          <>
                            <p className="text-xs text-gray-400 mb-2">Edit prices for {svcName} ↓</p>
                            <div className="grid grid-cols-2 gap-1.5 mb-2">
                              {detailEditTiers.map((tier, i) => (
                                <div key={i} className="flex items-center justify-between bg-sky-50 border border-sky-200 rounded-xl px-3 py-2.5">
                                  <span className="text-xs font-medium text-sky-700">{tier.label.split(' ')[0]}</span>
                                  <div className="flex items-center gap-1">
                                    <span className="text-xs text-sky-400">$</span>
                                    <input
                                      type="number" min="0" step="1"
                                      value={tier.price}
                                      onChange={e => setDetailEditTiers(prev => prev.map((t, j) => j === i ? {...t, price: e.target.value} : t))}
                                      className="w-14 text-sm font-bold text-sky-800 bg-transparent focus:outline-none text-right"
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                            <button
                              disabled={savingTiers}
                              onClick={async () => {
                                setSavingTiers(true)
                                const updatedServices = services.map(s =>
                                  s.id === detailAppt.service
                                    ? { ...s, tiers: detailEditTiers }
                                    : s
                                )
                                setServices(updatedServices)
                                // Save to API
                                await fetch('/api/admin/settings', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ key: 'services', value: JSON.stringify(updatedServices) }) })
                                const pricingMap: Record<string, {label:string;price:string}[]> = {}
                                updatedServices.forEach(svc => { if (svc.tiers) pricingMap[svc.id] = svc.tiers })
                                await fetch('/api/admin/settings', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ key: 'service_pricing', value: JSON.stringify(pricingMap) }) })
                                setSavingTiers(false)
                                setDetailEditTiersMode(false)
                                showToast('✓ Prices saved!')
                              }}
                              className={`w-full py-2 rounded-xl text-sm font-bold transition-colors mb-3 ${savingTiers ? 'bg-gray-200 text-gray-500' : 'bg-sky-600 hover:bg-sky-700 text-white'}`}>
                              {savingTiers ? 'Saving…' : '💾 Save Prices'}
                            </button>
                          </>
                        ) : (
                          /* ── Normal mode: select tier + custom input ── */
                          <>
                            {tiers.length > 0 && (
                              <>
                                {!detailBaseTier && !detailBasePrice && (
                                  <p className="text-xs font-semibold text-amber-600 bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-1.5 mb-2">
                                    👇 Pick a size, then scroll down and tap Save Total to set the price for {svcName}.
                                  </p>
                                )}
                                <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2">Select Size</p>
                                <div className={`grid gap-2 mb-3 ${tiers.length <= 2 ? 'grid-cols-2' : tiers.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                                  {tiers.map((tier, i) => {
                                    const explicitMatch = !!detailBaseTier && detailBaseTier === tier.label && !!tier.price
                                    // On a reopened appointment the chosen tier label isn't saved.
                                    // If the price uniquely matches one tier, highlight that tier too.
                                    const uniquePriceMatch = !!tier.price && !detailBaseTier && detailBasePrice === tier.price
                                      && tiers.filter(t => t.price === tier.price).length === 1
                                    const isSelected = explicitMatch || uniquePriceMatch
                                    return (
                                      <button key={i}
                                        onClick={() => { if (tier.price) { setDetailBasePrice(isSelected ? '' : tier.price); setDetailBaseTier(isSelected ? '' : tier.label); setTotalSaved(false) } }}
                                        disabled={!tier.price}
                                        className={`flex flex-col items-center justify-center rounded-2xl py-3.5 px-2 border-2 transition-all active:scale-95 ${
                                          isSelected
                                            ? 'bg-emerald-500 border-emerald-500 shadow-md'
                                            : tier.price
                                              ? 'bg-white border-gray-200 hover:border-emerald-300 hover:bg-emerald-50'
                                              : 'bg-gray-50 border-gray-100 opacity-40 cursor-default'
                                        }`}>
                                        <span className={`text-xs font-semibold leading-tight text-center ${isSelected ? 'text-emerald-100' : 'text-gray-500'}`}>
                                          {tier.label}
                                        </span>
                                        <span className={`text-2xl font-black leading-tight mt-0.5 ${isSelected ? 'text-white' : tier.price ? 'text-gray-800' : 'text-gray-300'}`}>
                                          {tier.price ? `$${tier.price}` : '—'}
                                        </span>
                                        {tier.duration && (
                                          <span className={`text-[10px] leading-none mt-0.5 ${isSelected ? 'text-emerald-100' : 'text-gray-400'}`}>
                                            ⏱ {tier.duration}
                                          </span>
                                        )}
                                      </button>
                                    )
                                  })}
                                </div>
                              </>
                            )}
                            {!hasPrices && tiers.length > 0 && (
                              <p className="text-xs text-amber-500 mb-2">⚠️ No prices set — tap ✏️ Edit to add prices</p>
                            )}
                            {/* Custom price input */}
                            <div className={`flex items-center rounded-2xl border-2 overflow-hidden mb-3 transition-all ${
                              detailBasePrice && !detailBaseTier
                                ? 'border-emerald-400 bg-emerald-50'
                                : 'border-gray-200 bg-gray-50'
                            }`}>
                              <span className={`text-base font-black px-4 py-3 border-r-2 ${
                                detailBasePrice && !detailBaseTier
                                  ? 'border-emerald-300 text-emerald-600'
                                  : 'border-gray-200 text-gray-400'
                              }`}>$</span>
                              <input
                                type="text" inputMode="numeric" pattern="[0-9]*"
                                placeholder={tiers.length > 0 ? 'or enter custom…' : 'enter price…'}
                                value={detailBaseTier ? '' : detailBasePrice}
                                onChange={e => { const v = e.target.value.replace(/[^0-9.]/g, ''); setDetailBasePrice(v); setDetailBaseTier(''); setTotalSaved(false) }}
                                onFocus={() => { if (detailBaseTier) { setDetailBasePrice(''); setDetailBaseTier(''); setTotalSaved(false) } }}
                                className={`flex-1 text-xl font-black py-3 px-4 bg-transparent focus:outline-none placeholder:text-gray-300 ${
                                  detailBasePrice && !detailBaseTier ? 'text-emerald-700' : 'text-gray-700'
                                }`}
                              />
                            </div>
                          </>
                        )}

                        {/* ── Add-on Services ── */}
                        {(otherServices.length > 0 || detailAddOns.length > 0) && (
                          <div className="border-t border-gray-100 pt-3 mt-1 mb-3">
                            <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2">Add-on Services</p>

                            {/* Selected add-ons */}
                            {detailAddOns.length > 0 && (
                              <div className="space-y-2 mb-2">
                                {detailAddOns.map(addon => (
                                  <div key={addon.id} className="flex items-center gap-2 bg-sky-50 border-2 border-sky-200 rounded-2xl px-4 py-2.5">
                                    <span className="text-sm font-bold text-sky-800 flex-1">{addon.name}</span>
                                    <div className="flex items-center rounded-xl border-2 border-sky-300 bg-white overflow-hidden">
                                      <span className="text-sm font-black px-3 py-1.5 border-r-2 border-sky-200 text-sky-500">$</span>
                                      <input
                                        type="number" min="0" step="1"
                                        value={addon.price}
                                        onChange={e => setDetailAddOns(prev => prev.map(a => a.id === addon.id ? { ...a, price: e.target.value } : a))}
                                        className="w-14 text-base font-black text-sky-700 bg-transparent focus:outline-none text-center py-1.5 px-2"
                                      />
                                    </div>
                                    <button onClick={() => setDetailAddOns(prev => prev.filter(a => a.id !== addon.id))}
                                      className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 text-rose-400 hover:text-rose-600 flex items-center justify-center text-sm font-bold transition-colors">✕</button>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Available add-on chips */}
                            <div className="flex flex-wrap gap-1.5 mb-2">
                              {otherServices
                                .filter(s => !detailAddOns.find(a => a.id === s.id))
                                .map(s => {
                                  const label = s.name || serviceMap[s.id] || s.id
                                  const defaultPrice = s.tiers?.find(t => t.price)?.price ?? ''
                                  const priceSuffix = defaultPrice && !/\$/.test(label) ? ` · $${defaultPrice}` : ''
                                  return (
                                    <button key={s.id}
                                      onClick={() => {
                                        setDetailAddOns(prev => [...prev, { id: s.id, name: label, price: defaultPrice }])
                                      }}
                                      className="text-xs bg-white border-2 border-gray-200 hover:border-sky-300 hover:bg-sky-50 text-gray-600 hover:text-sky-700 px-3 py-1.5 rounded-full font-semibold transition-colors">
                                      + {label}{priceSuffix}
                                    </button>
                                  )
                                })
                              }
                            </div>

                            {/* Custom add-on */}
                            <div className="flex gap-1.5">
                              <input
                                value={detailAddonDraft.text}
                                onChange={e => setDetailAddonDraft(prev => ({ ...prev, text: e.target.value }))}
                                onKeyDown={e => {
                                  if (e.key === 'Enter' && detailAddonDraft.text.trim()) {
                                    setDetailAddOns(prev => [...prev, { id: Date.now().toString(), name: detailAddonDraft.text.trim(), price: detailAddonDraft.price }])
                                    setDetailAddonDraft({ text: '', price: '' })
                                  }
                                }}
                                placeholder="Custom add-on…"
                                className="flex-1 border border-gray-200 rounded-xl px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300"
                              />
                              <input
                                value={detailAddonDraft.price}
                                onChange={e => { const v = e.target.value.replace(/[^0-9.]/g, ''); setDetailAddonDraft(prev => ({ ...prev, price: v })) }}
                                placeholder="$" type="text" inputMode="numeric"
                                className="w-14 border border-gray-200 rounded-xl px-2 py-1.5 text-sm text-center bg-white focus:outline-none focus:ring-2 focus:ring-sky-300"
                              />
                              <button
                                onClick={() => {
                                  if (!detailAddonDraft.text.trim()) return
                                  setDetailAddOns(prev => [...prev, { id: Date.now().toString(), name: detailAddonDraft.text.trim(), price: detailAddonDraft.price }])
                                  setDetailAddonDraft({ text: '', price: '' })
                                }}
                                disabled={!detailAddonDraft.text.trim()}
                                className="px-3 py-1.5 bg-sky-500 text-white text-sm font-bold rounded-xl disabled:opacity-40">+</button>
                            </div>
                          </div>
                        )}

                        {/* Discount code selector (shared with groomer; first-visit-only gated) */}
                        {subtotalAmt > 0 && (
                          <div className={`rounded-2xl border-2 overflow-hidden mb-3 ${detailCouponId ? 'border-pink-300 bg-pink-50' : 'border-gray-200 bg-gray-50'}`}>
                            <div className="flex items-center px-4 py-2.5 gap-3">
                              <span className="text-sm">🎟️</span>
                              <select
                                value={detailCouponId ?? ''}
                                onChange={e => { setDetailCouponId(e.target.value || null); setDetailCouponId2(null); setTotalSaved(false) }}
                                className={`flex-1 text-sm font-semibold bg-transparent focus:outline-none ${detailCouponId ? 'text-pink-700' : 'text-gray-400'}`}
                              >
                                <option value="">Apply discount…</option>
                                {availableCoupons.map(c => {
                                  const blocked = !!c.first_visit_only && detailHasPriorPaid === true
                                  return (
                                    <option key={c.id} value={c.id} disabled={blocked}>
                                      {c.name} — {c.discount_type === 'percent' ? `${c.discount_value}% off` : `$${c.discount_value} off`}{blocked ? ' · first visit only' : ''}
                                    </option>
                                  )
                                })}
                              </select>
                              {detailCouponId && (
                                <button onClick={() => { setDetailCouponId(null); setDetailCouponId2(null); setTotalSaved(false) }} className="text-pink-400 hover:text-pink-600 text-lg leading-none">✕</button>
                              )}
                            </div>
                            {detailCouponId && (
                              <div className="flex items-center px-4 py-2.5 gap-3 border-t border-pink-200">
                                <span className="text-sm">➕</span>
                                <select
                                  value={detailCouponId2 ?? ''}
                                  onChange={e => { setDetailCouponId2(e.target.value || null); setTotalSaved(false) }}
                                  className={`flex-1 text-sm font-semibold bg-transparent focus:outline-none ${detailCouponId2 ? 'text-pink-700' : 'text-gray-400'}`}
                                >
                                  <option value="">Add a second coupon (optional)…</option>
                                  {availableCoupons.map(c => {
                                    const diffBearer = (c.discount_bearer || 'store') !== (selectedCoupon?.discount_bearer || 'store')
                                    const blocked = (!!c.first_visit_only && detailHasPriorPaid === true) || diffBearer
                                    return (
                                      <option key={c.id} value={c.id} disabled={blocked}>
                                        {c.name} — {c.discount_type === 'percent' ? `${c.discount_value}% off` : `$${c.discount_value} off`}{c.first_visit_only && detailHasPriorPaid === true ? ' · first visit only' : diffBearer ? ' · different "who pays"' : ''}
                                      </option>
                                    )
                                  })}
                                </select>
                                {detailCouponId2 && (
                                  <button onClick={() => { setDetailCouponId2(null); setTotalSaved(false) }} className="text-pink-400 hover:text-pink-600 text-lg leading-none">✕</button>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Total breakdown */}
                        {(detailBasePrice || detailAddOns.length > 0) && (
                          <div className="bg-gray-50 rounded-2xl border border-gray-100 px-4 py-3 mb-3 space-y-1.5">
                            {detailBasePrice && (
                              <div className="flex justify-between items-center text-sm">
                                <span className="text-gray-500">{svcName}</span>
                                <span className="font-bold text-gray-700">${detailBasePrice}</span>
                              </div>
                            )}
                            {detailAddOns.map(a => (
                              <div key={a.id} className="flex justify-between items-center text-sm">
                                <span className="text-gray-500">{a.name}</span>
                                <span className="font-bold text-gray-700">${a.price || '0'}</span>
                              </div>
                            ))}
                            {discountAmt > 0 && (
                              <div className="flex justify-between items-center text-sm">
                                <span className="text-pink-500 font-semibold">🎟️ {couponStack.label ?? 'Discount'}</span>
                                <span className="font-bold text-pink-500">−${discountAmt.toFixed(2)}</span>
                              </div>
                            )}
                            <div className="flex justify-between items-center pt-2 border-t border-gray-200">
                              <span className="font-bold text-gray-800">Total</span>
                              <div className="text-right">
                                {discountAmt > 0 && subtotalAmt > 0 && <span className="text-xs text-gray-400 line-through mr-2">${subtotalAmt.toFixed(2)}</span>}
                                <span className={`text-xl font-black ${totalSaved && grandTotal > 0 ? 'text-emerald-600' : discountAmt > 0 ? 'text-pink-600' : 'text-gray-700'}`}>${grandTotal.toFixed(2)}</span>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Save Total button */}
                        <button
                          disabled={!canSaveTotal || savingPayment}
                          onClick={async () => {
                            if (!detailAppt || !canSaveTotal) return
                            const amount = grandTotal.toString()
                            setDetailPayAmount(amount)
                            // Card/Zelle/Venmo/Check are collected immediately, so saving
                            // the total marks the appointment paid. Cash keeps its current
                            // status (it may still be pending collection).
                            const effectiveStatus = detailPayMethod === 'cash' ? detailPayStatus : 'paid'
                            if (effectiveStatus !== detailPayStatus) setDetailPayStatus(effectiveStatus)
                            setSavingPayment(true)
                            try {
                              const res = await fetch(`/api/admin/appointments/${detailAppt.id}`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  action: 'record-payment', payment_amount: amount, payment_method: detailPayMethod, payment_status: effectiveStatus, addons: detailAddOns,
                                  discount_label: selectedCoupon ? couponStack.label : null,
                                  discount_percent: selectedCoupon ? couponStack.percent : null,
                                  discount_amount: discountAmt > 0 ? discountAmt.toFixed(2) : null,
                                  // Who absorbs this discount for commission purposes (lib/commission.ts).
                                  discount_bearer: discountAmt > 0 ? (selectedCoupon ? couponStack.bearer : 'store') : null,
                                  size_tier: detailBaseTier || null,
                                }),
                              })
                              const data = await res.json()
                              if (data.success) {
                                const addonNotes = detailAddOns.map((a: { id: string; name: string; price: string }) => ({ id: a.id, text: a.name, price: a.price, is_addon: true as const, author: 'system', created_at: new Date().toISOString() }))
                                const nonAddonNotes = (detailAppt.notes_list ?? []).filter((n: { is_addon?: boolean }) => !n.is_addon)
                                const dLabel = selectedCoupon ? couponStack.label : null
                                const dPct = selectedCoupon ? couponStack.percent : null
                                const dAmt = discountAmt > 0 ? discountAmt.toFixed(2) : null
                                const dBearer = discountAmt > 0 ? (selectedCoupon ? couponStack.bearer : 'store') : null
                                setDetailAppt(prev => prev ? { ...prev, payment_amount: amount, payment_method: detailPayMethod, payment_status: effectiveStatus, status: effectiveStatus === 'paid' ? 'completed' : prev.status, size_tier: detailBaseTier || null, discount_label: dLabel, discount_percent: dPct, discount_amount: dAmt, discount_bearer: dBearer, notes_list: [...nonAddonNotes, ...addonNotes] } as typeof prev : prev)
                                setAppointments(prev => prev.map(a => a.id === detailAppt.id ? { ...a, payment_amount: amount, payment_method: detailPayMethod, payment_status: effectiveStatus, size_tier: detailBaseTier || null, discount_label: dLabel, discount_percent: dPct, discount_amount: dAmt, discount_bearer: dBearer } as typeof a : a))
                                setTotalSaved(true)
                                showToast('✓ Total saved!')
                              }
                            } catch {/**/}
                            finally { setSavingPayment(false) }
                          }}
                          className={`w-full py-2.5 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 ${totalSaved && canSaveTotal ? 'bg-gray-400 hover:bg-emerald-500' : 'bg-emerald-500 hover:bg-emerald-600'}`}>
                          {savingPayment ? '⏳ Saving…' : canSaveTotal ? (totalSaved ? `✓ Total · $${grandTotal}` : `💾 Save Total · $${grandTotal}`) : 'Select a size first'}
                        </button>
                      </div>
                    )
                  })()}

                  {/* Pet details */}
                  <div className="bg-gray-50 rounded-2xl p-4 space-y-2">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Pet</p>
                    <div className="flex items-center gap-3">
                      {detailAppt.pets?.photo_url
                        ? <img onClick={() => setPhotoZoom({ url: detailAppt.pets!.photo_url!, name: detailAppt.pets?.name })} src={detailAppt.pets.photo_url} className="cursor-zoom-in w-14 h-14 rounded-full object-cover border-2 border-white" alt="" />
                        : <div className="w-14 h-14 rounded-full bg-sky-100 flex items-center justify-center text-3xl">🐶</div>}
                      <div className="flex-1 min-w-0">
                        {editingApptName ? (
                          <div className="flex items-center gap-1 mb-0.5">
                            <input autoFocus value={petNameDraft} onChange={e => setPetNameDraft(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter' && detailAppt.pets?.id) updatePetName(detailAppt.pets.id, petNameDraft); if (e.key === 'Escape') setEditingApptName(false) }}
                              className="font-bold text-gray-800 border border-sky-300 rounded-lg px-2 py-0.5 w-40 focus:outline-none focus:ring-1 focus:ring-sky-400" />
                            <button onClick={() => detailAppt.pets?.id && updatePetName(detailAppt.pets.id, petNameDraft)}
                              disabled={!petNameDraft.trim() || savingNameId === detailAppt.pets?.id}
                              className="text-xs bg-sky-600 text-white px-2 py-0.5 rounded-lg disabled:opacity-40 hover:bg-sky-700">
                              {savingNameId === detailAppt.pets?.id ? '…' : 'Save'}
                            </button>
                            <button onClick={() => setEditingApptName(false)} className="text-xs text-gray-400 hover:text-gray-600">✕</button>
                          </div>
                        ) : (
                          <button onClick={() => { setEditingApptName(true); setPetNameDraft(detailAppt.pets?.name || '') }}
                            className="flex items-center gap-1 font-bold text-gray-800 hover:text-sky-600 group">
                            <span>{detailAppt.pets?.name}{detailAppt.is_new_client && ' ⭐'}</span>
                            <span className="opacity-0 group-hover:opacity-100 text-gray-400 text-xs font-normal">✏️</span>
                          </button>
                        )}
                        {/* Breed + editable weight */}
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          {detailAppt.pets?.breed && <span className="text-xs text-gray-500">{detailAppt.pets.breed}</span>}
                          {detailAppt.pets?.breed && <span className="text-xs text-gray-300">·</span>}
                          {editingApptWeight ? (
                            <div className="flex items-center gap-1 flex-wrap">
                              {apptWeightDraft === '__custom__' ? (
                                <>
                                  <input autoFocus type="text" value={customWeightText} onChange={e => setCustomWeightText(e.target.value)}
                                    placeholder="e.g. 52 lbs"
                                    className="text-xs border border-sky-300 rounded-lg px-2 py-0.5 w-28 bg-white focus:outline-none focus:ring-1 focus:ring-sky-400"
                                    onKeyDown={e => { if (e.key === 'Enter' && customWeightText.trim() && detailAppt.pets?.id) updatePetWeight(detailAppt.pets.id, customWeightText.trim()) }} />
                                  <button onClick={() => setApptWeightDraft('')} className="text-xs text-gray-400 hover:text-gray-600">← back</button>
                                  <button onClick={() => { if (customWeightText.trim() && detailAppt.pets?.id) updatePetWeight(detailAppt.pets.id, customWeightText.trim()) }}
                                    disabled={!customWeightText.trim() || savingWeightId === detailAppt.pets?.id}
                                    className="text-xs bg-sky-600 text-white px-2 py-0.5 rounded-lg disabled:opacity-40">
                                    {savingWeightId === detailAppt.pets?.id ? '…' : 'Save'}
                                  </button>
                                </>
                              ) : (
                                <>
                                  <select value={apptWeightDraft} onChange={e => { setApptWeightDraft(e.target.value); if (e.target.value === '__custom__') setCustomWeightText('') }}
                                    className="text-xs border border-sky-300 rounded-lg px-1.5 py-0.5 bg-white focus:outline-none focus:ring-1 focus:ring-sky-400">
                                    <option value="">— select —</option>
                                    {WEIGHT_OPTIONS.map(w => <option key={w} value={w}>{w}</option>)}
                                    <option value="__custom__">✏️ Custom…</option>
                                  </select>
                                  <button onClick={() => detailAppt.pets?.id && updatePetWeight(detailAppt.pets.id, apptWeightDraft)}
                                    disabled={!apptWeightDraft || savingWeightId === detailAppt.pets?.id}
                                    className="text-xs bg-sky-600 text-white px-2 py-0.5 rounded-lg disabled:opacity-40 hover:bg-sky-700">
                                    {savingWeightId === detailAppt.pets?.id ? '…' : 'Save'}
                                  </button>
                                </>
                              )}
                              <button onClick={() => { setEditingApptWeight(false); setCustomWeightText('') }} className="text-xs text-gray-400 hover:text-gray-600">✕</button>
                            </div>
                          ) : (
                            <button onClick={() => { setEditingApptWeight(true); const w = detailAppt.pets?.weight || ''; setApptWeightDraft(WEIGHT_OPTIONS.includes(w) ? w : w ? '__custom__' : ''); setCustomWeightText(!WEIGHT_OPTIONS.includes(w) ? w : '') }}
                              className="flex items-center gap-1 text-xs text-gray-500 hover:text-sky-600 group">
                              <span>{detailAppt.pets?.weight || <span className="text-gray-300 italic">no weight</span>}</span>
                              <span className="opacity-0 group-hover:opacity-100 text-gray-400 text-xs">✏️</span>
                            </button>
                          )}
                        </div>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium mt-1 inline-block ${
                          detailAppt.pets?.vaccine_status==='verified' ? 'bg-green-100 text-green-700' :
                          detailAppt.pets?.vaccine_status==='email_sent' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-600'}`}>
                          {detailAppt.pets?.vaccine_status==='verified'?'✓ Vaccinated':detailAppt.pets?.vaccine_status==='email_sent'?'Records Pending':'No Records'}
                        </span>
                        {/* Tags — same picker used on the Pet Parents page, just wired
                            to this appointment's pet so it's reachable from the Calendar
                            popup too, not only from Pet Parents. */}
                        {detailAppt.pets?.id && (
                          <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                            {detailPetTags.map(t => (
                              <TagPill
                                key={t.id}
                                tag={t}
                                onRemove={async () => {
                                  await fetch('/api/admin/pet-tags', {
                                    method: 'DELETE', headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ pet_id: detailAppt.pets!.id, tag_id: t.id }),
                                  })
                                  setDetailPetTags(prev => prev.filter(x => x.id !== t.id))
                                }}
                              />
                            ))}
                            <TagPicker
                              petId={detailAppt.pets.id}
                              currentTags={detailPetTags}
                              onChange={setDetailPetTags}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* Appointment info */}
                  <div className="bg-gray-50 rounded-2xl p-4 grid grid-cols-2 gap-3 text-sm">
                    <div><span className="text-xs text-gray-400 block">Date</span><p className="font-medium text-gray-700">{formatDate(detailAppt.appointment_date)}</p></div>
                    <div><span className="text-xs text-gray-400 block">Time</span><p className="font-medium text-gray-700">{detailAppt.appointment_time}</p></div>
                    <div><span className="text-xs text-gray-400 block">Booked On</span><p className="font-medium text-gray-700">{new Date(detailAppt.created_at).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</p></div>
                    {detailAppt.confirmed_at && <div><span className="text-xs text-gray-400 block">Confirmed</span><p className="font-medium text-gray-700">{new Date(detailAppt.confirmed_at).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</p></div>}
                  </div>

                </>
              )}

              {/* ── CUSTOMER TAB ─────────────────────────── */}
              {detailTab === 'customer' && (() => {
                // Use full client record if loaded, fall back to data already on the appointment
                const clientName  = detailClient?.name  ?? detailAppt.clients?.name  ?? '—'
                const clientPhone = detailClient?.phone ?? detailAppt.clients?.phone ?? detailAppt.client_phone
                const clientEmail = detailClient?.email ?? detailAppt.clients?.email ?? null
                const clientAddr  = detailClient?.address ?? null
                const clientSince = detailClient?.created_at ?? null
                const pickups     = detailClient?.authorized_pickups ?? []
                // Pets: prefer full record, else build a 1-item list from appointment's pets join
                const pets: { id: string; name: string; breed: string | null; weight: string | null; vaccine_status: string; vaccine_expiry: string | null; photo_url: string | null }[] =
                  detailClient?.pets ?? (detailAppt.pets ? [{ id: detailAppt.pet_id ?? '__appt__', ...detailAppt.pets }] : [])

                const vcBadge = (vs: string) => ({
                  color: vs === 'approved' ? 'bg-emerald-100 text-emerald-700'
                    : vs === 'expired'   ? 'bg-red-100 text-red-700'
                    : vs === 'pending'   ? 'bg-amber-100 text-amber-700'
                    : vs === 'text_only' ? 'bg-sky-100 text-sky-700'
                    : 'bg-gray-100 text-gray-500',
                  label: vs === 'approved'  ? '✓ Verified'
                    : vs === 'expired'   ? '⚠️ Expired'
                    : vs === 'pending'   ? '⏳ Pending'
                    : vs === 'text_only' ? '📱 Text only'
                    : vs || '—',
                })

                return (
                  <>
                    {detailClientLoading && (
                      <p className="text-xs text-gray-400 text-center py-1">Loading full record…</p>
                    )}

                    {/* Contact */}
                    <div className="bg-gray-50 rounded-2xl p-4 space-y-2">
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Contact</p>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div><span className="text-xs text-gray-400 block">Name</span><p className="font-medium text-gray-700">{clientName}</p></div>
                        <div><span className="text-xs text-gray-400 block">Phone</span><p className="font-medium text-gray-700">{clientPhone}</p></div>
                        <div><span className="text-xs text-gray-400 block">Email</span><p className="font-medium text-gray-700">{clientEmail || '—'}</p></div>
                        <div><span className="text-xs text-gray-400 block">Address</span><p className="font-medium text-gray-700">{clientAddr || '—'}</p></div>
                        {clientSince && (
                          <div className="col-span-2"><span className="text-xs text-gray-400 block">Member Since</span><p className="font-medium text-gray-700">{new Date(clientSince).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})}</p></div>
                        )}
                      </div>
                    </div>

                    {/* Authorized pickups */}
                    {pickups.length > 0 && (
                      <div className="bg-gray-50 rounded-2xl p-4">
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Authorized Pickup People</p>
                        <div className="flex flex-wrap gap-2">
                          {pickups.map(p => (
                            <div key={p.id} className="flex items-center gap-1.5 bg-sky-50 border border-sky-100 rounded-full px-3 py-1 text-sm">
                              <span className="font-medium text-sky-800">{p.name}</span>
                              {p.relationship && <span className="text-sky-400">· {p.relationship}</span>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Dogs & Vaccines */}
                    {pets.length > 0 && (
                      <div className="bg-gray-50 rounded-2xl p-4">
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Dogs & Vaccines</p>
                          <button
                            onClick={() => { setDetailAppt(null); setTab('vaccines') }}
                            className="text-xs text-violet-600 hover:text-violet-700 font-semibold flex items-center gap-1">
                            💉 All Records →
                          </button>
                        </div>
                        <div className="space-y-2">
                          {pets.map(p => {
                            const { color, label } = vcBadge(p.vaccine_status)
                            const profilePhone = detailClient?.phone ?? detailAppt.clients?.phone
                            return (
                              <button key={p.id} type="button" disabled={!canOpenProfile || !profilePhone} onClick={() => openPetProfile(profilePhone!, p.id)}
                                className="group w-full text-left bg-white rounded-xl p-2.5 flex items-center gap-3 enabled:hover:ring-2 enabled:hover:ring-sky-300 transition-shadow">
                                {p.photo_url
                                  ? <img src={p.photo_url} className="w-10 h-10 rounded-full object-cover flex-shrink-0" alt="" />
                                  : <div className="w-10 h-10 rounded-full bg-sky-100 flex items-center justify-center text-base flex-shrink-0">🐶</div>
                                }
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-semibold text-gray-800">{p.name}</span>
                                    {p.breed && <span className="text-xs text-gray-400 truncate">{p.breed}</span>}
                                  </div>
                                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${color}`}>{label}</span>
                                    {p.vaccine_expiry && (
                                      <span className="text-xs text-gray-400">
                                        Exp: {new Date(p.vaccine_expiry + 'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              {canOpenProfile && profilePhone && <span className="text-xs font-semibold text-sky-700 whitespace-nowrap group-hover:underline">檔案 Profile →</span>}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {detailClient && (
                      <p className="text-xs text-gray-400 text-center">{detailClient.appointments.length} total appointment{detailClient.appointments.length!==1?'s':''}</p>
                    )}
                  </>
                )
              })()}

              {/* ── HISTORY TAB ──────────────────────────── */}
              {detailTab === 'payment' && (
                <>
                  {/* ── This Visit Payment ── */}
                  <div className="rounded-2xl border border-gray-100 overflow-hidden">
                    <div className="bg-gray-50 px-4 py-3 border-b border-gray-100">
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">This Visit — Payment</p>
                    </div>
                    {(detailAppt.payment_amount || detailAppt.payment_method || detailAppt.payment_status === 'paid') ? (
                      <div className="divide-y divide-gray-50">
                        <div className="flex items-center gap-4 px-4 py-4 bg-white">
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center text-lg flex-shrink-0 ${detailAppt.payment_status === 'paid' ? 'bg-emerald-100' : 'bg-amber-100'}`}>
                            {detailAppt.payment_status === 'paid' ? '✓' : '⏳'}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className={`text-base font-bold ${detailAppt.payment_status === 'paid' ? 'text-emerald-700' : 'text-amber-600'}`}>
                              {detailAppt.payment_amount ? `$${detailAppt.payment_amount}` : 'Amount not recorded'}
                            </p>
                            <p className="text-xs text-gray-400 mt-0.5">{formatDate(detailAppt.appointment_date)}</p>
                          </div>
                          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${detailAppt.payment_status === 'paid' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                            {detailAppt.payment_status === 'paid' ? '✓ Paid' : 'Unpaid'}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 divide-x divide-gray-50">
                          <div className="px-4 py-3 bg-white">
                            <p className="text-xs text-gray-400 mb-1">Method</p>
                            <p className="text-sm font-semibold text-gray-700">
                              {detailAppt.payment_method === 'cash' ? '💵 Cash' : detailAppt.payment_method === 'card' ? '💳 Card' : detailAppt.payment_method === 'venmo' ? '📱 Venmo' : detailAppt.payment_method === 'zelle' ? '🔵 Zelle' : detailAppt.payment_method === 'check' ? '📝 Check' : detailAppt.payment_method || '—'}
                            </p>
                          </div>
                          <div className="px-4 py-3 bg-white">
                            <p className="text-xs text-gray-400 mb-1">Tip</p>
                            <p className="text-sm font-semibold text-emerald-700">{detailAppt.tip_amount ? `$${detailAppt.tip_amount}` : '—'}</p>
                          </div>
                          <div className="px-4 py-3 bg-white">
                            <p className="text-xs text-gray-400 mb-1">Service</p>
                            <p className="text-sm font-semibold text-gray-700 truncate">{services.find(s => s.id === detailAppt.service)?.name ?? serviceMap[detailAppt.service] ?? detailAppt.service}</p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="px-4 py-5 bg-white text-center">
                        <p className="text-sm text-gray-400">No payment recorded for this visit</p>
                      </div>
                    )}
                  </div>

                  {/* ── Service History ── */}
                  <div className="rounded-2xl border border-gray-100 overflow-hidden">
                    <div className="bg-gray-50 px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Service History</p>
                      {detailClient && (
                        <span className="text-xs text-gray-400">{histAppts.length} visit{histAppts.length !== 1 ? 's' : ''} total</span>
                      )}
                    </div>
                    {detailClientLoading ? (
                      <div className="px-4 py-5 bg-white text-center"><p className="text-sm text-gray-400">Loading…</p></div>
                    ) : detailClient && histAppts.length > 0 ? (
                      <div className="divide-y divide-gray-50">
                        {[...histAppts]
                          .sort((a, b) => new Date(b.appointment_date).getTime() - new Date(a.appointment_date).getTime())
                          .map(a => (
                            <div key={a.id}>
                            <div
                              className="flex items-center gap-3 px-4 py-3 bg-white hover:bg-sky-50 transition-colors"
                            >
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm flex-shrink-0 ${
                                a.status === 'completed' ? 'bg-emerald-100' : a.status === 'cancelled' ? 'bg-red-50' : 'bg-sky-100'
                              }`}>
                                {a.status === 'completed' ? '✓' : a.status === 'cancelled' ? '✕' : '📅'}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-gray-800">
                                  {serviceMap[a.service] ?? a.service}
                                  {/* A client with multiple pets can have two visits that look
                                      identical (same day/time/price/groomer) — show which pet
                                      this row is actually for so they don't read as a duplicate. */}
                                  {(() => {
                                    const petName = detailClient?.pets.find(p => p.id === a.pet_id)?.name
                                    return petName ? <span className="font-normal text-gray-400"> · {petName}</span> : null
                                  })()}
                                </p>
                                <p className="text-xs text-gray-400">{formatDateY(a.appointment_date)} · {a.appointment_time}</p>
                                {(a.assigned_groomer || a.assigned_bather) && (
                                  <p className="text-xs text-gray-400 mt-0.5">
                                    {a.assigned_groomer && `✂️ ${firstName(a.assigned_groomer)}`}{false && a.assigned_bather && `🛁 ${firstName(a.assigned_bather)}`}
                                  </p>
                                )}
                                {/* Health Check Summary */}
                                {(a as any).health_check && (() => {
                                  const hc = (a as any).health_check
                                  // Detect format: new format has array values; old format has booleans (true=OK, false=issue)
                                  const isNewFormat = (['eyes','ears','nose','mouth','paws','skin'] as const).some(p => Array.isArray(hc[p]))
                                  const totalIssues = (['eyes','ears','nose','mouth','paws','skin'] as const)
                                    .reduce((sum, part) => {
                                      const val = hc[part]
                                      if (isNewFormat) return sum + (Array.isArray(val) ? val.length : 0)
                                      // Old format: false = had an issue
                                      return sum + (val === false ? 1 : 0)
                                    }, 0)
                                  const cleared: string[] = Array.isArray(hc.cleared_sections) ? hc.cleared_sections : []
                                  // Old format all-clear: all 6 body parts are true
                                  const oldFormatAllClear = !isNewFormat && (['eyes','ears','nose','mouth','paws','skin'] as const).every(p => hc[p] === true)
                                  const allClear = oldFormatAllClear || (cleared.length === 6 && totalIssues === 0)
                                  return (
                                    <div className="mt-2 flex items-center gap-1.5">
                                      <span className="text-xs font-medium text-sky-600">Initial check:</span>
                                      {allClear ? (
                                        <span className="text-xs bg-green-100 text-green-700 rounded px-1.5 py-0.5">✅ All Normal</span>
                                      ) : totalIssues > 0 ? (
                                        <span className="text-xs bg-rose-100 text-rose-700 rounded px-1.5 py-0.5">⚠️ {totalIssues} issue{totalIssues > 1 ? 's' : ''}</span>
                                      ) : (
                                        <span className="text-xs bg-gray-100 text-gray-500 rounded px-1.5 py-0.5">Completed</span>
                                      )}
                                    </div>
                                  )
                                })()}
                                {/* Quality Check Summary */}
                                {(a as any).grooming_quality && (() => {
                                  const q = (a as any).grooming_quality
                                  const checks = [
                                    { key: 'nails_trimmed',  emoji: '✂️', oldKey: 'nails_trimmed' },
                                    { key: 'ears_cleaned',   emoji: '👂', oldKey: 'ears_cleaned' },
                                    { key: 'tangles_free',   emoji: '🪮', oldKey: 'coat_brushed' },
                                    { key: 'sanitary_trim',  emoji: '🧼', oldKey: 'bath_completed' },
                                    { key: 'paw_pad_trim',   emoji: '🐾', oldKey: 'paw_pads_cleared' },
                                    { key: 'perfume_spray',  emoji: '🌸', oldKey: 'styling_finished' },
                                  ]
                                  const done = checks.filter(c => q[c.key] || q[c.oldKey])
                                  return (
                                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                      <span className="text-xs font-medium text-emerald-600">Quality:</span>
                                      <span className="text-xs text-gray-600 flex items-center gap-0.5">
                                        {done.length === checks.length ? (
                                          <span className="text-xs bg-green-100 text-green-700 rounded px-1.5 py-0.5">✅ All Done</span>
                                        ) : done.length > 0 ? (
                                          done.map(c => <span key={c.key}>{c.emoji}✓</span>)
                                        ) : (
                                          <span className="text-xs text-gray-400">—</span>
                                        )}
                                      </span>
                                    </div>
                                  )
                                })()}
                              </div>
                              <div className="text-right flex-shrink-0">
                                {a.payment_amount && <p className="text-sm font-bold text-gray-700">${a.payment_amount}</p>}
                                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[a.status] ?? 'bg-gray-100 text-gray-500'}`}>{a.status}</span>
                              </div>
                              <button
                                onClick={() => setExpandedHistoryId(prev => prev === a.id ? null : a.id)}
                                className={`px-3 py-1 text-xs font-semibold rounded-lg flex-shrink-0 transition-colors ${expandedHistoryId === a.id ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'bg-sky-100 hover:bg-sky-200 text-sky-700'}`}
                              >
                                {expandedHistoryId === a.id ? 'Hide' : 'View'}
                              </button>
                            </div>
                            {expandedHistoryId === a.id && (() => {
                              const hc = (a as any).health_check
                              const q = (a as any).grooming_quality
                              const HC_SECTIONS = [
                                { key: 'eyes',  emoji: '👁️', label: 'Eyes' },
                                { key: 'ears',  emoji: '👂', label: 'Ears' },
                                { key: 'nose',  emoji: '👃', label: 'Nose' },
                                { key: 'mouth', emoji: '😬', label: 'Mouth / Teeth' },
                                { key: 'paws',  emoji: '🐾', label: 'Paw Pads' },
                                { key: 'skin',  emoji: '🧴', label: 'Skin & Coat' },
                              ]
                              const Q_CHECKS = [
                                { key: 'nails_trimmed', oldKey: 'nails_trimmed', emoji: '✂️', label: 'Nails Trimmed' },
                                { key: 'ears_cleaned',  oldKey: 'ears_cleaned',  emoji: '👂', label: 'Ears Cleaned' },
                                { key: 'tangles_free',  oldKey: 'coat_brushed',  emoji: '🪮', label: 'Tangles Free' },
                                { key: 'sanitary_trim', oldKey: 'bath_completed',emoji: '🧼', label: 'Sanitary Trim' },
                                { key: 'paw_pad_trim',  oldKey: 'paw_pads_cleared', emoji: '🐾', label: 'Paw Pad Trim' },
                                { key: 'perfume_spray', oldKey: 'styling_finished', emoji: '🌸', label: 'Perfume Spray' },
                              ]
                              const addOns = (a.notes_list ?? []).filter(n => n.is_addon)
                              const groomerNotes = (a.notes_list ?? []).filter(n => !n.is_addon)
                              return (
                                <div className="px-4 pb-4 bg-sky-50/50 border-t border-sky-100 space-y-3">
                                  {/* Payment */}
                                  {(a.payment_amount || a.tip_amount) && (
                                    <div className="grid grid-cols-3 divide-x divide-white bg-white rounded-xl border border-gray-100 mt-3 overflow-hidden">
                                      <div className="px-3 py-2">
                                        <p className="text-[10px] text-gray-400">Amount</p>
                                        <p className="text-sm font-semibold text-gray-700">{a.payment_amount ? `$${a.payment_amount}` : '—'}</p>
                                      </div>
                                      <div className="px-3 py-2">
                                        <p className="text-[10px] text-gray-400">Method</p>
                                        <p className="text-sm font-semibold text-gray-700">{a.payment_method || '—'}</p>
                                      </div>
                                      <div className="px-3 py-2">
                                        <p className="text-[10px] text-gray-400">Tip</p>
                                        <p className="text-sm font-semibold text-emerald-700">{a.tip_amount ? `$${a.tip_amount}` : '—'}</p>
                                      </div>
                                    </div>
                                  )}
                                  {/* Health check detail */}
                                  {hc && (
                                    <div className="bg-white rounded-xl border border-gray-100 p-3 space-y-2">
                                      <p className="text-xs font-semibold text-sky-700 mb-2">🩺 Initial Health Check</p>
                                      <div className="grid grid-cols-2 gap-1.5">
                                        {HC_SECTIONS.map(s => {
                                          const val = hc[s.key]
                                          const hasIssue = Array.isArray(val) ? val.length > 0 : val === false
                                          const issueText = Array.isArray(val) ? val.join(', ') : ''
                                          return (
                                            <div key={s.key} className={`text-xs rounded-lg px-2 py-1 ${hasIssue ? 'bg-rose-50 text-rose-700' : 'bg-green-50 text-green-700'}`}>
                                              {s.emoji} {s.label}: {hasIssue ? (issueText || '⚠️ Issue') : '✓ Normal'}
                                            </div>
                                          )
                                        })}
                                      </div>
                                      {/* Health concerns note (added by groomer during initial check) */}
                                      {hc.groomer_notes_english && (
                                        <div className="bg-rose-50 border border-rose-100 rounded-xl px-3 py-2 space-y-0.5">
                                          <p className="text-xs font-semibold text-rose-600">🏥 Health Concerns / 健康狀況</p>
                                          <p className="text-xs text-gray-600">{hc.groomer_notes_english}</p>
                                          {hc.groomer_notes_chinese && <p className="text-xs text-gray-400">{hc.groomer_notes_chinese}</p>}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                  {/* Quality check detail */}
                                  {q && (
                                    <div className="bg-white rounded-xl border border-gray-100 p-3 space-y-2">
                                      <p className="text-xs font-semibold text-emerald-700 mb-2">🎯 Grooming Quality Check</p>
                                      <div className="grid grid-cols-2 gap-1.5">
                                        {Q_CHECKS.map(c => {
                                          const done = !!(q[c.key] || q[c.oldKey])
                                          return (
                                            <div key={c.key} className={`text-xs rounded-lg px-2 py-1 ${done ? 'bg-green-50 text-green-700' : 'bg-gray-50 text-gray-400'}`}>
                                              {c.emoji} {c.label} {done ? '✓' : '—'}
                                            </div>
                                          )
                                        })}
                                      </div>
                                      {/* Groomer's note left for the customer */}
                                      {q.customer_note_english && (
                                        <div className="bg-white border border-emerald-100 rounded-xl px-3 py-2 space-y-0.5">
                                          <p className="text-xs font-semibold text-emerald-600">💌 Note to Customer</p>
                                          <p className="text-xs text-gray-600">{q.customer_note_english}</p>
                                          {q.customer_note_traditional && <p className="text-xs text-gray-400">{q.customer_note_traditional}</p>}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                  {/* Groomer's diary note for this visit — read-only here. Only
                                      the groomer can write/edit this (from the groomer dashboard);
                                      admin/desk and admin/mobile just display it, blank if empty. */}
                                  {(() => {
                                    const hasNote = !!(q?.groomer_diary || q?.groomer_diary_english)
                                    return (
                                      <div className="bg-purple-50 border border-purple-100 rounded-xl px-3 py-2 space-y-1.5">
                                        <p className="text-xs font-semibold text-purple-600">📓 Groomer Notes / 美容師工作日記</p>
                                        {hasNote ? (
                                          <>
                                            <p className="text-xs text-gray-600 mt-0.5">{q?.groomer_diary_english || q?.groomer_diary}</p>
                                            {q?.groomer_diary_traditional && q.groomer_diary_traditional !== (q?.groomer_diary_english || q?.groomer_diary) && (
                                              <p className="text-xs text-gray-400">{q.groomer_diary_traditional}</p>
                                            )}
                                            {q?.groomer_diary_author && (
                                              <p className="text-[11px] text-purple-300">— {q.groomer_diary_author}</p>
                                            )}
                                          </>
                                        ) : (
                                          <p className="text-xs text-gray-400 italic">No note yet</p>
                                        )}
                                      </div>
                                    )
                                  })()}
                                  {/* Supervisor note for this visit — admin's own note, separate
                                      from the groomer's diary above. Admin can add/edit any time. */}
                                  {(() => {
                                    const hasNote = !!q?.supervisor_note
                                    const isEditingThis = editingHistorySupervisorId === a.id
                                    return (
                                      <div className="bg-sky-50 border border-sky-100 rounded-xl px-3 py-2 space-y-1.5">
                                        <div className="flex items-center justify-between">
                                          <p className="text-xs font-semibold text-sky-600">👔 Supervisor Note / 店長備註</p>
                                          {!isEditingThis && (
                                            <button
                                              onClick={() => { setEditingHistorySupervisorId(a.id); setHistorySupervisorDraft(q?.supervisor_note || '') }}
                                              className="text-xs font-semibold text-sky-600 hover:text-sky-700 px-2 py-0.5 rounded hover:bg-sky-100"
                                            >✏️ {hasNote ? 'Edit' : 'Add'}</button>
                                          )}
                                        </div>
                                        {isEditingThis ? (
                                          <div className="space-y-2">
                                            <textarea
                                              autoFocus
                                              value={historySupervisorDraft}
                                              onChange={e => setHistorySupervisorDraft(e.target.value)}
                                              className="w-full border border-sky-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-300 resize-none bg-white"
                                              rows={3}
                                            />
                                            <div className="flex gap-2">
                                              <button
                                                onClick={() => setEditingHistorySupervisorId(null)}
                                                className="flex-1 py-1.5 text-xs font-semibold text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50 bg-white"
                                              >Cancel</button>
                                              <button
                                                onClick={() => saveHistorySupervisor(a.id)}
                                                disabled={savingHistorySupervisor}
                                                className="flex-1 py-1.5 bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                                              >{savingHistorySupervisor ? 'Saving…' : '💾 Save'}</button>
                                            </div>
                                          </div>
                                        ) : hasNote ? (
                                          <>
                                            <p className="text-xs text-gray-600 mt-0.5">{q.supervisor_note}</p>
                                            {q.supervisor_note_author && (
                                              <p className="text-[11px] text-sky-300">— {q.supervisor_note_author}</p>
                                            )}
                                          </>
                                        ) : (
                                          <p className="text-xs text-gray-400 italic">No note yet</p>
                                        )}
                                      </div>
                                    )
                                  })()}
                                  {/* Add-ons */}
                                  {addOns.length > 0 && (
                                    <div className="bg-white rounded-xl border border-gray-100 p-3">
                                      <p className="text-xs font-semibold text-amber-700 mb-1.5">➕ Add-ons</p>
                                      <div className="space-y-1">
                                        {addOns.map(n => (
                                          <div key={n.id} className="flex items-center justify-between text-xs text-gray-600">
                                            <span>{n.text}</span>
                                            {n.price && <span className="font-semibold">${n.price}</span>}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  {/* Staff notes (timeline notes, distinct from the groomer diary above) */}
                                  {(a.notes || groomerNotes.length > 0) && (
                                    <div className="bg-white rounded-xl border border-gray-100 p-3">
                                      <p className="text-xs font-semibold text-gray-500 mb-1.5">📝 Staff Notes</p>
                                      {a.notes && <p className="text-xs text-gray-600 whitespace-pre-wrap mb-1">{a.notes}</p>}
                                      {groomerNotes.map(n => (
                                        <p key={n.id} className="text-xs text-gray-600">
                                          {n.text} {n.author && <span className="text-gray-400">— {n.author}</span>}
                                        </p>
                                      ))}
                                    </div>
                                  )}
                                  {!hc && !q && addOns.length === 0 && !a.notes && groomerNotes.length === 0 && !a.payment_amount && (
                                    <p className="text-xs text-gray-400 text-center py-2">No further details recorded for this visit</p>
                                  )}
                                </div>
                              )
                            })()}
                            </div>
                          ))}
                      </div>
                    ) : (
                      <div className="px-4 py-5 bg-white text-center">
                        <p className="text-sm text-gray-400">No service history found</p>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* ── FUTURE APPOINTMENTS TAB ──────────────── */}
              {detailTab === 'future' && (
                <>
                  <p className="text-xs text-gray-400">Upcoming confirmed & pending appointments for {detailAppt.clients?.name}</p>
                  {detailFutureLoading
                    ? <p className="text-gray-400 text-sm">Loading…</p>
                    : detailFutureAppts.length === 0
                      ? <div className="bg-gray-50 rounded-2xl p-8 text-center text-gray-400 text-sm">No upcoming appointments</div>
                      : <div className="space-y-2">
                          {detailFutureAppts.map(a => (
                            <div key={a.id} className="bg-gray-50 rounded-2xl p-3 flex items-center gap-3 cursor-pointer hover:bg-sky-50 transition-colors" onClick={() => viewHistoryAppt(a)}>
                              {a.pets?.photo_url
                                ? <img src={a.pets.photo_url} className="w-9 h-9 rounded-full object-cover flex-shrink-0" alt="" />
                                : <div className="w-9 h-9 rounded-full bg-sky-100 flex items-center justify-center text-sm flex-shrink-0">🐶</div>}
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-gray-800">{a.pets?.name}{a.is_new_client && ' ⭐'}</p>
                                <p className="text-xs text-gray-500">{serviceMap[a.service]??a.service} · {formatDateY(a.appointment_date)} · {a.appointment_time}</p>
                              </div>
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${STATUS_COLORS[a.status]??'bg-gray-100 text-gray-500'}`}>{a.status}</span>
                            </div>
                          ))}
                        </div>
                  }
                </>
              )}

              {/* ── NOTES TAB ────────────────────────────── */}
              {detailTab === 'notes' && (() => {
                // Read-only log of every note the customer wrote when booking, newest first, with the visit date.
                const petName = (pid: string | null | undefined) => (detailClient?.pets as { id: string; name: string }[] | undefined)?.find(p => p.id === pid)?.name
                const custNotes = [...(detailClient?.appointments ?? [])]
                  .filter(x => x.notes && x.notes.trim())
                  .sort((x, y) => (y.appointment_date || '').localeCompare(x.appointment_date || ''))
                if (detailClientLoading) return <div className="py-6 text-center text-sm text-gray-400">Loading…</div>
                return custNotes.length > 0 ? (
                  <div className="space-y-2">
                    {custNotes.map(x => (
                      <div key={x.id} className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                        <div className="flex items-center gap-2 px-4 py-2.5 bg-gray-50 border-b border-gray-100">
                          <span className="text-xs font-semibold text-gray-700">{formatDateY(x.appointment_date)}</span>
                          {petName(x.pet_id) && (<><span className="text-gray-300">·</span><span className="text-xs text-gray-500">{petName(x.pet_id)}</span></>)}
                          {x.id === detailAppt.id && <span className="ml-auto text-[10px] font-semibold bg-sky-100 text-sky-700 rounded px-1.5 py-0.5">This visit</span>}
                        </div>
                        <div className="px-4 py-3 space-y-1.5">
                          <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">{x.notes}</p>
                          {x.notes_english && x.notes_english !== x.notes && <p className="text-xs text-gray-500"><span className="opacity-60">🇺🇸</span> {x.notes_english}</p>}
                          {x.notes_chinese && x.notes_chinese !== x.notes && <p className="text-xs text-gray-500"><span className="inline-flex items-center justify-center w-4 h-4 rounded bg-red-500 text-white text-[10px] font-bold leading-none align-middle mr-1">中</span>{x.notes_chinese}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-gray-50 rounded-2xl border-2 border-dashed border-gray-200 p-8 text-center">
                    <p className="text-3xl mb-2">📝</p>
                    <p className="text-sm font-semibold text-gray-500">No customer notes yet 尚無客人備註</p>
                    <p className="text-xs text-gray-400 mt-1">Notes the customer writes when booking will show here, with the date. 客人預約時填寫的備註會顯示在這裡。</p>
                  </div>
                )
              })()}

            </div>

            {/* ── Sticky Footer: Reschedule (left) + Delete (right) — Appointment tab only ── */}
            {detailTab === 'appt' && <div className="border-t border-gray-100 bg-white px-4 py-3">
              {showRescheduleInputs ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-xs text-gray-500 mb-1">New Date</p>
                      <input type="date" value={detailRescheduleDate}
                        onChange={e => setDetailRescheduleDate(e.target.value)}
                        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 bg-white" />
                    </div>
                    <div>
                      <p className="text-xs text-gray-500 mb-1">New Time</p>
                      <select value={detailRescheduleTime}
                        onChange={e => setDetailRescheduleTime(e.target.value)}
                        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 bg-white">
                        {TIME_OPTIONS.filter(t => {
                          const toMins = (s: string) => {
                            const upper = s.trim().toUpperCase()
                            const [time, period] = upper.split(' ')
                            const [hStr, mStr] = time.split(':')
                            let h = parseInt(hStr); const m = parseInt(mStr)
                            if (period === 'PM' && h !== 12) h += 12
                            if (period === 'AM' && h === 12) h = 0
                            return h * 60 + m
                          }
                          return toMins(t) >= toMins(openTime) && toMins(t) <= toMins(closeTime)
                        }).map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setShowRescheduleInputs(false)}
                      className="flex-1 py-2 text-sm font-semibold rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50 transition-colors">
                      Cancel
                    </button>
                    <button onClick={rescheduleAppointment}
                      disabled={savingReschedule || (detailRescheduleDate === detailAppt.appointment_date && detailRescheduleTime === detailAppt.appointment_time)}
                      className="flex-1 py-2 text-sm font-bold rounded-xl bg-amber-500 hover:bg-amber-600 text-white disabled:opacity-40 transition-colors">
                      {savingReschedule ? 'Saving…' : '✓ Confirm'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  {detailAppt.status === 'no_show' && (
                    <button
                      onClick={() => {
                        if (confirm(`Restore ${detailAppt.pets?.name ?? 'this'}'s appointment on ${formatDate(detailAppt.appointment_date)}? Use this when "No Show" was clicked by mistake — it un-flags the visit and reverses the client's no-show count.`)) {
                          restoreNoShow(detailAppt.id)
                        }
                      }}
                      disabled={restoringNoShowId === detailAppt.id}
                      className="flex-1 py-2.5 text-sm font-semibold rounded-xl border-2 border-emerald-400 text-emerald-600 hover:bg-emerald-50 disabled:opacity-50 transition-colors">
                      {restoringNoShowId === detailAppt.id ? '⏳…' : '↩️ Restore'}
                    </button>
                  )}
                  <button onClick={() => { setShowRescheduleInputs(true); setDetailRescheduleDate(detailAppt.appointment_date); setDetailRescheduleTime(detailAppt.appointment_time) }}
                    className="flex-1 py-2.5 text-sm font-semibold rounded-xl border-2 border-amber-400 text-amber-600 hover:bg-amber-50 transition-colors">
                    📅 Reschedule
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(`Delete ${detailAppt.pets?.name ?? 'this'}'s appointment on ${formatDate(detailAppt.appointment_date)}? This cannot be undone.`)) {
                        deleteAppointment(detailAppt.id)
                      }
                    }}
                    disabled={!!deletingApptId}
                    className="flex-1 py-2.5 text-sm font-semibold rounded-xl border-2 border-rose-300 text-rose-500 hover:bg-rose-50 disabled:opacity-50 transition-colors">
                    {deletingApptId === detailAppt.id ? '⏳…' : '🗑 Delete'}
                  </button>
                </div>
              )}
            </div>}

          </div>
        </>
      )}

      {/* ── Left Sidebar ─────────────────────────────────────────────────── */}
      {/* Mobile sidebar backdrop */}
      {!isBookMode && sidebarOpen && (
        <div className="fixed inset-0 bg-black/50 z-30 md:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {!isBookMode && <div className={`w-72 bg-sky-50 border-r border-sky-100 flex flex-col min-h-screen fixed left-0 top-0 bottom-0 z-40 transition-transform duration-300 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
        {/* Facility header */}
        <div className="px-4 py-4 border-b border-sky-100" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1rem)' }}>
          <div className="flex items-center gap-3">
            <Image src="/logo.png" alt="Kokoni" width={40} height={40} className="rounded-full shrink-0" />
            <div className="min-w-0">
              <p className="text-sky-900 font-bold text-sm leading-tight truncate">Kokoni Pet Grooming Salon</p>
              <span className="text-xs bg-emerald-500 text-white px-2 py-0.5 rounded-full font-medium">Active</span>
            </div>
          </div>
        </div>

        {/* Nav items — grouped by colour: appointments, clients, finance, tools */}
        <nav className="flex-1 px-2 py-3 space-y-3 overflow-y-auto">
          {(() => {
            const vis = (k: string) => !allowedTabs || allowedTabs.includes(k)
            type C = { bar: string; title: string; item: string; active: string; bg: string; solid: string }
            const COLORS: Record<string, C> = {
              appt:    { solid: 'bg-sky-500',     bar: 'border-sky-500',     title: 'text-sky-700',    item: 'text-sky-700 hover:bg-sky-100',         active: 'bg-sky-200 text-sky-900',         bg: 'bg-sky-100/50' },
              clients: { solid: 'bg-violet-500', bar: 'border-violet-500', title: 'text-violet-700',  item: 'text-violet-700 hover:bg-violet-100',   active: 'bg-violet-200 text-violet-900',   bg: 'bg-violet-100/50' },
              finance: { solid: 'bg-emerald-500', bar: 'border-emerald-500',title: 'text-emerald-700', item: 'text-emerald-700 hover:bg-emerald-100', active: 'bg-emerald-200 text-emerald-900', bg: 'bg-emerald-100/50' },
              tools:   { solid: 'bg-amber-500', bar: 'border-amber-500',  title: 'text-amber-700',   item: 'text-amber-800 hover:bg-amber-100',     active: 'bg-amber-200 text-amber-900',     bg: 'bg-amber-100/50' },
            }
            const base = 'w-full flex items-center px-3 py-2 rounded-lg text-sm font-semibold leading-tight transition-colors text-left relative'
            const badge = (n: number) => n > 0 ? (
              <span className="bg-rose-500 text-white text-xs font-bold px-1.5 py-0.5 rounded-full min-w-[20px] text-center">{n}</span>
            ) : null
            const navBtn = (key: TabKey, c: C) => {
              const n = NAV.find(x => x.key === key)
              if (!n || !vis(key)) return null
              const { label } = n
              if (key === 'settings') {
                return <a key={key} href="/admin/settings" className={`${base} ${c.item}`}><span className="flex-1">{label}</span></a>
              }
              return (
                <button key={key} onClick={() => { setTab(key); setSidebarOpen(false) }}
                  className={`${base} ${tab === key ? c.active : c.item}`}>
                  <span className="flex-1">{label}</span>
                  {key === 'requests' && badge(pendingCount)}
                  {key === 'vaccines' && badge(vaccineCount)}
                  {key === 'not_opted_in' && badge(notOptedInCount)}
                  {key === 'intake' && badge(intakeCount)}
                </button>
              )
            }
            const link = (href: string, label: string, c: C, opts?: { gate?: string; external?: boolean }) => {
              if (opts?.gate && !vis(opts.gate)) return null
              return (
                <a key={href} href={href} {...(opts?.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  className={`${base} ${c.item}`} onClick={() => setSidebarOpen(false)}>
                  <span className="flex-1">{label}</span>
                  {opts?.external && <span className="text-xs font-bold opacity-60">↗</span>}
                </a>
              )
            }
            const group = (title: string, c: C, items: ReactNode[]) => {
              const shown = items.filter(Boolean)
              if (shown.length === 0) return null
              return (
                <div key={title} className={`border-l-4 ${c.bar} ${c.bg} rounded-r-lg pl-2 pr-1 py-1.5 space-y-0.5`}>
                  <p className={`mb-1 px-2 py-1 rounded-md text-xs font-black tracking-wide text-white ${c.solid}`}>{title}</p>
                  {shown}
                </div>
              )
            }
            const A = COLORS.appt, K = COLORS.clients, F = COLORS.finance, T = COLORS.tools
            return (
              <>
                {group('客人預約 Appointments', A, [
                  navBtn('requests', A), navBtn('staff_cal', A), navBtn('calendar', A), navBtn('today', A),
                  navBtn('intake', A), navBtn('deleted_noshow', A), navBtn('blocklist', A),
                  link('/admin/team-schedule', 'Team Schedule 員工班表', A, { gate: 'team_schedule' }),
                ])}
                {group('客人資料 Clients', K, [
                  navBtn('clients', K), navBtn('recall', K), navBtn('not_opted_in', K), navBtn('vaccines', K),
                  <ChatSidebarLink key="chat" noIcon className={`${base} ${K.item}`} onClick={() => setSidebarOpen(false)} />,
                  navBtn('reviews', K),
                  link('/admin/reviews', 'Reviews 評價', K, { gate: 'reviews' }),
                ])}
                {group('財務 Finance', F, [
                  navBtn('cashier', F),
                  link('/admin/daily-close', 'Daily Close 每日核帳', F, { gate: 'daily_close' }),
                  navBtn('reports', F), navBtn('payroll', F),
                  link('/admin/inventory', 'Inventory 庫存/店售', F, { gate: 'inventory' }),
                  link('/admin/timesheet', 'Timesheet 工時表', F, { gate: 'timesheet' }),
                  link('/admin/cashier-logins', 'Cashier Sign-Ins 收銀登入', F, { gate: 'cashier_logins' }),
                ])}
                {group('工具 Tools', T, [
                  link('/kiosk', 'Kiosk Screen 自助機畫面', T, { external: true }),
                  link('/front-desk', 'Front Desk 前台', T, { external: true }),
                  link('/clock', 'Clock Kiosk 打卡機', T, { external: true }),
                  navBtn('settings', T),
                ])}
              </>
            )
          })()}
        </nav>

        {/* User footer */}
        <div className="px-4 py-3 border-t border-sky-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-sky-400 flex items-center justify-center text-white text-sm font-bold">{loggedInName.charAt(0).toUpperCase()}</div>
              <span className="text-sky-800 text-sm font-medium">{loggedInName}</span>
            </div>
            <button onClick={() => { clearAuth('admin'); setAuthed(false); router.push('/login') }}
              className="text-sky-400 hover:text-sky-700 text-xs">Sign out</button>
          </div>
        </div>
      </div>}

      {/* ── Main content ──────────────────────────────────────────────────── */}
      <div className={`${isBookMode ? '' : 'md:ml-72'} flex-1 min-w-0 flex flex-col min-h-screen`}>
        {/* Top bar */}
        <div className="bg-white border-b border-gray-200 px-4 md:px-6 flex items-center justify-between sticky top-0 z-30" style={{paddingTop: 'calc(env(safe-area-inset-top) + 12px)', paddingBottom: '12px'}}>
          <div className="flex items-center gap-3">
            {/* Hamburger — mobile only, hidden in book mode */}
            {!isBookMode && (
              <button
                className="md:hidden p-2 rounded-lg hover:bg-gray-100 text-gray-600 flex-shrink-0"
                onClick={() => setSidebarOpen(o => !o)}
                aria-label="Open menu"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            {isBookMode && (
              <a href="/front-desk" className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 font-medium transition-colors">
                ← Back
              </a>
            )}
            <h1 className="font-bold text-gray-800 text-lg">
              {isBookMode ? '📅 Calendar' : (NAV.find(n => n.key === tab)?.label ?? tab)}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden md:block text-sm text-gray-400">{(() => {
              // Match the salon's 4am business-day cutoff used by the Today/
              // Cashier tabs (salonNow()) so this header never shows a
              // different date than the data below it right after midnight —
              // e.g. at 12:15am the "Today" tab still shows the business day
              // that just ended, and this label should say the same date.
              const bd = salonNow(); if (bd.getHours() < 4) bd.setDate(bd.getDate() - 1)
              const bdStr = `${bd.getFullYear()}-${String(bd.getMonth() + 1).padStart(2, '0')}-${String(bd.getDate()).padStart(2, '0')}`
              return new Date(bdStr + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
            })()}</span>
            {!isBookMode && <ChatIconButton />}
            {!isBookMode && (
              <a href="/admin/mobile" className="text-xs bg-gray-100 hover:bg-gray-200 text-gray-600 px-3 py-1.5 rounded-full transition-colors font-medium">
                📱 Mobile View
              </a>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 p-3 md:p-6">

          {/* ── TODAY ──────────────────────────────────────────────────── */}
          {/* ── RECENT CONFIRMED (staff calendar) ─────────────────────── */}
          {tab === 'staff_cal' && renderStaffCalendar()}

          {tab === 'today' && (
            <div>
              {/* Day navigator — step back through history with the same timeline detail */}
              {(() => {
                const todayStr = salonDayStr()
                const shift = (days: number) => { const d = new Date(todayViewDate + 'T12:00:00'); d.setDate(d.getDate() + days); setTodayViewDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) }
                const isToday = todayViewDate === todayStr
                const label = new Date(todayViewDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
                return (
                  <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                    <div className="flex items-center gap-2">
                      <button onClick={() => shift(-1)} className="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-lg">‹</button>
                      <div className="relative">
                        <span className="text-base font-bold text-gray-800">{isToday ? 'Today' : label}</span>
                        {!isToday && <span className="block text-[11px] text-gray-400 -mt-0.5">{label}</span>}
                        <input type="date" value={todayViewDate} max={todayStr}
                          onChange={e => e.target.value && setTodayViewDate(e.target.value)}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full" title="Pick a date" />
                      </div>
                      <button onClick={() => shift(1)} disabled={isToday}
                        className="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-lg disabled:opacity-30 disabled:cursor-not-allowed">›</button>
                    </div>
                    {!isToday && (
                      <button onClick={() => setTodayViewDate(todayStr)}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-sky-600 text-white hover:bg-sky-700">Jump to Today</button>
                    )}
                  </div>
                )
              })()}
              {loading && <p className="text-gray-400 text-sm">Loading...</p>}
              {!loading && (
                <div className="space-y-4">
                  {/* Per-day recap — shown when browsing a past day */}
                  {todayViewDate !== salonDayStr() && (() => {
                    const groomed = appointments.filter(a => a.grooming_status === 'done' || a.status === 'completed').length
                    const paid = appointments.filter(a => a.payment_status === 'paid')
                    const revenue = paid.reduce((s, a) => s + parseFloat(a.payment_amount || '0'), 0)
                    const tips = paid.reduce((s, a) => s + parseFloat(a.tip_amount || '0'), 0)
                    const items = [
                      { label: 'Pets Groomed', value: String(groomed), color: 'text-gray-800' },
                      { label: 'Revenue', value: `$${revenue.toFixed(2)}`, color: 'text-emerald-600' },
                      { label: 'Tips', value: `$${tips.toFixed(2)}`, color: 'text-emerald-500' },
                      { label: 'Appointments', value: String(appointments.length), color: 'text-gray-800' },
                    ]
                    return (
                      <div className="rounded-2xl border border-gray-200 bg-white px-4 py-3 grid grid-cols-2 md:grid-cols-4 gap-3">
                        {items.map(it => (
                          <div key={it.label}>
                            <p className={`text-2xl font-bold ${it.color}`}>{it.value}</p>
                            <p className="text-xs font-medium text-gray-400 mt-0.5">{it.label}</p>
                          </div>
                        ))}
                      </div>
                    )
                  })()}
                  {/* Stats row */}
                  {(() => {
                    const nowMs = Date.now()
                    const isOverdue = (a: Appointment) => !(a as { is_walk_in?: boolean | null }).is_walk_in && !a.grooming_status && parseApptTime(a.appointment_date, a.appointment_time).getTime() < nowMs - 5 * 60000
                    const lateCount    = appointments.filter(isOverdue).length
                    // Late ones are counted only under Late (not Coming Up), so the cards add up to Total
                    const comingCount  = appointments.filter(a => !a.grooming_status && a.status !== 'completed' && !isOverdue(a)).length
                    const waitingCount = appointments.filter(a => a.grooming_status === 'waiting').length
                    const workingCount = appointments.filter(a => a.grooming_status === 'incare').length
                    const readyAppts   = appointments.filter(a => a.grooming_status === 'ready')
                    const waitingLong  = readyAppts.filter(a => (pickupWaitMins(a, pickupNow) ?? 0) >= 60).length
                    const doneCount    = appointments.filter(a => a.grooming_status === 'done' || a.status === 'completed').length
                    const tiles: { label: string; value: number; color: string; sub?: string; subColor?: string }[] = [
                      { label: 'Total 今日總數', value: comingCount + lateCount + waitingCount + workingCount + readyAppts.length + doneCount, color: 'bg-violet-50 text-violet-700 border-violet-100' },
                      { label: 'Coming Up 即將到店', value: comingCount, color: 'bg-sky-50 text-sky-700 border-sky-100' },
                      { label: 'Late 遲到', value: lateCount, color: lateCount > 0 ? 'bg-red-50 text-red-700 border-red-100' : 'bg-gray-50 text-gray-400 border-gray-100' },
                      { label: 'Checked In 已報到', value: waitingCount, color: 'bg-amber-50 text-amber-700 border-amber-100' },
                      { label: 'Working 美容中', value: workingCount, color: 'bg-sky-50 text-sky-700 border-sky-100' },
                      { label: 'Ready to Pick Up 待接回', value: readyAppts.length,
                        color: waitingLong > 0 ? 'bg-orange-50 text-orange-700 border-orange-300' : 'bg-green-50 text-green-700 border-green-100',
                        sub: waitingLong > 0 ? `⏰ ${waitingLong} over 1h · 請聯絡主人` : undefined, subColor: 'text-orange-700' },
                      { label: 'Checked Out 已結帳 🎉', value: doneCount, color: 'bg-pink-50 text-pink-700 border-pink-100' },
                    ]
                    return (
                      <>
                        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
                          {tiles.map(s => (
                            <div key={s.label} className={`rounded-2xl border p-3 md:p-4 ${s.color}`}>
                              <p className="text-3xl font-bold">{s.value}</p>
                              <p className="text-sm font-medium mt-1 leading-tight">{s.label}</p>
                              {s.sub && <p className={`text-xs font-bold mt-1 ${s.subColor ?? ''}`}>{s.sub}</p>}
                            </div>
                          ))}
                        </div>

                        {/* View toggle */}
                        <div className="flex items-center justify-end gap-2">
                          <span className="text-xs text-gray-400">View by:</span>
                          <div className="flex rounded-lg border border-gray-200 overflow-hidden text-xs font-semibold">
                            <button onClick={() => setTodayGroupByStaff(false)}
                              className={`px-3 py-1.5 transition-colors ${!todayGroupByStaff ? 'bg-sky-600 text-white' : 'bg-white text-gray-500 hover:bg-gray-50'}`}>
                              Time
                            </button>
                            <button onClick={() => setTodayGroupByStaff(true)}
                              className={`px-3 py-1.5 transition-colors ${todayGroupByStaff ? 'bg-sky-600 text-white' : 'bg-white text-gray-500 hover:bg-gray-50'}`}>
                              Staff
                            </button>
                          </div>
                        </div>

                        {/* Appointment table */}
                        {(() => {
                          const GRID = '90px 1fr 110px 90px 230px 90px 90px'

                          const fmtTs = (iso: string | null) => {
                            if (!iso) return null
                            return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: SALON_TZ })
                          }

                          const ApptRow = ({ appt, showNoShow, showReschedule }: { appt: Appointment; showNoShow?: boolean; showReschedule?: boolean }) => {
                            const gs = appt.grooming_status
                            const isDone   = gs === 'done' || appt.status === 'completed'
                            const isInCare = gs === 'incare'
                            const isReady  = gs === 'ready'

                            const rowBg = isDone
                              ? 'opacity-60 hover:opacity-90 hover:bg-gray-50/60'
                              : isInCare ? 'bg-sky-50/30 hover:bg-sky-50/50'
                              : isReady  ? 'bg-green-50/20 hover:bg-green-50/40'
                              : 'hover:bg-gray-50/60'

                            const gsPill = gs === 'waiting'
                              ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md mt-1">⏳ Checked In</span>
                              : gs === 'incare'
                              ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 bg-sky-100 border border-sky-200 px-1.5 py-0.5 rounded-md mt-1">✂️ In Care</span>
                              : gs === 'ready'
                              ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700 bg-green-50 border border-green-200 px-1.5 py-0.5 rounded-md mt-1">🔔 Ready</span>
                              : gs === 'done'
                              ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-pink-600 bg-pink-50 border border-pink-100 px-1.5 py-0.5 rounded-md mt-1">🎉 Checked Out</span>
                              : <span className={`text-xs px-1.5 py-0.5 rounded-md mt-1 inline-block ${STATUS_COLORS[appt.status] ?? 'bg-gray-100 text-gray-500'}`}>{appt.status.replace('_',' ')}</span>

                            let lateBadge: ReactNode = null
                            if (appt.checked_in_at) {
                              const scheduled = parseApptTime(appt.appointment_date, appt.appointment_time)
                              const actual    = new Date(appt.checked_in_at)
                              const diff      = Math.round((actual.getTime() - scheduled.getTime()) / 60000)
                              lateBadge = diff > 5
                                ? <span className="text-xs font-bold text-red-500 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded-md">Late: {diff} min</span>
                                : <span className="text-xs font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">On time ✓</span>
                            }

                            const fmtDur = (mins: number) => mins >= 60 ? `${Math.floor(mins / 60)}h${mins % 60 > 0 ? ` ${mins % 60}m` : ''}` : `${mins} min`
                            let groomTime: ReactNode = <span className="text-xs text-gray-300 italic">—</span>
                            if (appt.grooming_started_at && appt.grooming_finished_at) {
                              const mins = Math.round((new Date(appt.grooming_finished_at).getTime() - new Date(appt.grooming_started_at).getTime()) / 60000)
                              const label = fmtDur(mins)
                              groomTime = <div><p className="text-sm font-bold text-green-600">{label}</p><p className="text-xs text-green-400">total groom</p></div>
                            } else if (appt.grooming_started_at && isInCare) {
                              const mins = Math.round((Date.now() - new Date(appt.grooming_started_at).getTime()) / 60000)
                              groomTime = <div><p className="text-sm font-bold text-sky-600">{fmtDur(mins)}</p><p className="text-xs text-sky-400">in progress</p></div>
                            }

                            // In-store time: check-in → check-out (live while the pet is still in the salon)
                            let inStoreTime: ReactNode = null
                            if (appt.checked_in_at) {
                              const endMs = appt.checked_out_at ? new Date(appt.checked_out_at).getTime() : Date.now()
                              const mins = Math.max(0, Math.round((endMs - new Date(appt.checked_in_at).getTime()) / 60000))
                              const live = !appt.checked_out_at
                              inStoreTime = <p className={`text-sm font-bold ${live ? 'text-amber-600' : 'text-violet-600'}`}>{fmtDur(mins)}</p>
                            }

                            const hasNotes = !!(appt.notes_list?.length || appt.notes || appt.notes_english)

                            const TimeLine = ({ label, time, colorClass, suffix, fallback }: { label: string; time: string | null; colorClass?: string; suffix?: string; fallback?: string }) => (
                              <div className="flex items-center gap-2">
                                <span className="w-20 text-xs text-gray-400 flex-shrink-0">{label}</span>
                                {time
                                  ? <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${colorClass ?? (isDone ? 'text-gray-500 bg-gray-100' : 'text-gray-700 bg-gray-100')}`}>{time}{suffix ?? ''}</span>
                                  : <span className="text-xs text-gray-300 italic">— {fallback ?? 'not yet'}</span>}
                              </div>
                            )

                            return (
                              <div
                                onClick={() => openApptDetail(appt)}
                                className={`px-5 py-4 border-b border-gray-50 grid items-start gap-3 cursor-pointer transition-all ${rowBg}`}
                                style={{ gridTemplateColumns: GRID }}
                              >
                                {/* Appt time + status */}
                                <div>
                                  <p className={`text-sm font-bold ${isDone ? 'text-gray-400' : isInCare ? 'text-sky-700' : 'text-gray-800'}`}>
                                    {appt.appointment_time}
                                  </p>
                                  {gsPill}
                                </div>

                                {/* Pet / Owner */}
                                <div className="flex items-center gap-2">
                                  {appt.pets?.photo_url
                                    ? <img onClick={e => { e.stopPropagation(); setPhotoZoom({ url: appt.pets!.photo_url!, name: appt.pets?.name }) }} src={appt.pets.photo_url} className="cursor-zoom-in w-9 h-9 rounded-full object-cover flex-shrink-0" alt="" />
                                    : <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-base flex-shrink-0">🐶</div>}
                                  <div>
                                    <p className="text-sm font-semibold text-gray-800">
                                      {appt.pets?.name ?? '—'}
                                      {appt.is_new_client && ' ⭐'}
                                      {!!(appt.notes || appt.notes_english) && <span className="ml-1.5 text-xs bg-amber-100 text-amber-700 font-semibold px-1.5 py-0.5 rounded-md" title="Customer note 客人備註">📝</span>}
                                      {!!appt.notes_list?.some(n => !n.is_addon) && <span className="ml-1.5 text-xs bg-violet-100 text-violet-700 font-semibold px-1.5 py-0.5 rounded-md" title="Groomer note 美容師備註">💬</span>}
                                    </p>
                                    <p className="text-xs text-gray-400">{firstName(appt.clients?.name)} · {appt.client_phone}</p>
                                    {/* Customer request from booking, shown inline so the desk sees it at a glance */}
                                    {appt.notes && appt.notes.trim() && (
                                      <div className="mt-1.5 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-2 py-1.5">
                                        <p className="font-bold text-amber-700 mb-0.5">📝 客人備註 Customer note</p>
                                        <p className="whitespace-pre-wrap">{appt.notes}</p>
                                        {appt.notes_chinese && appt.notes_chinese.trim() && appt.notes_chinese.trim() !== appt.notes.trim() && (
                                          <p className="whitespace-pre-wrap text-amber-800/80 mt-1 flex gap-1 items-start">
                                            <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-red-500 text-white text-[10px] font-bold leading-none flex-shrink-0 mt-px">中</span>
                                            <span>{appt.notes_chinese}</span>
                                          </p>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Service */}
                                <span className={`text-sm ${isDone ? 'text-gray-400' : 'text-gray-600'}`}>
                                  {serviceMap[appt.service] ?? appt.service}
                                </span>

                                {/* Staff */}
                                <div className={`text-xs space-y-0.5 ${isDone ? 'text-gray-400' : 'text-gray-500'}`}>
                                  {appt.assigned_groomer && <p>✂️ {firstName(appt.assigned_groomer)}</p>}
                                  {false && appt.assigned_bather && <p>🛁 {firstName(appt.assigned_bather)}</p>}
                                  {assistTag(appt)}
                                  {!appt.assigned_groomer && !appt.assigned_bather && (
                                    appt.status === 'confirmed'
                                      ? <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full w-fit">⚠️ Assign groomer</span>
                                      : <p className="text-gray-300">—</p>
                                  )}
                                </div>

                                {/* Timeline */}
                                <div className="flex flex-col gap-1.5">
                                  <div className="flex items-center gap-2">
                                    <span className="w-20 text-xs text-gray-400 flex-shrink-0">Check-in</span>
                                    {appt.checked_in_at
                                      ? <><span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${isDone ? 'text-gray-500 bg-gray-100' : 'text-gray-700 bg-gray-100'}`}>{fmtTs(appt.checked_in_at)}</span>{lateBadge}</>
                                      : <span className="text-xs text-gray-300 italic">— not yet</span>}
                                  </div>
                                  <TimeLine label="Started"     time={fmtTs(appt.grooming_started_at)}  colorClass={isDone ? 'text-gray-500 bg-gray-100' : 'text-sky-700 bg-sky-50'} />
                                  <TimeLine label="Finished"    time={fmtTs(appt.grooming_finished_at)} colorClass={isDone ? 'text-gray-500 bg-gray-100' : 'text-green-700 bg-green-50'} fallback={isInCare ? 'in progress' : 'not yet'} />
                                  {appt.clients?.sms_consent === false ? (
                                    <div className="flex items-center gap-2">
                                      <span className="w-20 text-xs text-gray-400 flex-shrink-0">Msg sent</span>
                                      <span className="text-xs font-semibold px-2 py-0.5 rounded-md text-amber-700 bg-amber-50" title="Client has not opted in to SMS (sms_consent = false) — no message was sent, regardless of owner_notified_at">
                                        ⚠ no consent — not sent
                                      </span>
                                    </div>
                                  ) : (
                                    <TimeLine label="Msg sent"    time={fmtTs(appt.owner_notified_at)}    colorClass={isDone ? 'text-gray-500 bg-gray-100' : 'text-emerald-700 bg-emerald-50'} suffix=" ✓" />
                                  )}
                                  <TimeLine label="Checked out" time={fmtTs(appt.checked_out_at)}       colorClass="text-pink-500 bg-pink-50" suffix=" ✓" fallback={isReady ? 'waiting' : 'not yet'} />
                                  {isReady && !appt.checked_out_at && (
                                    <div className="flex items-center gap-2">
                                      <span className="w-20 text-xs text-gray-400 flex-shrink-0">Pickup</span>
                                      <PickupWaitBadge appt={appt} nowMs={pickupNow} />
                                    </div>
                                  )}
                                </div>

                                {/* Groom Time / No-Show / Reschedule actions */}
                                <div>
                                  {groomTime}
                                  {(showNoShow || showReschedule) && (
                                    <div className="flex flex-wrap gap-1.5 mt-2" onClick={e => e.stopPropagation()}>
                                      {showReschedule && (
                                        <button
                                          onClick={() => { setInlineRescheduleAppt(appt); setInlineRescheduleDate(''); setInlineRescheduleTime(''); setInlineRescheduleSlots([]) }}
                                          className="flex-1 py-1.5 text-xs font-semibold rounded-lg bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors"
                                        >
                                          🔄 Reschedule
                                        </button>
                                      )}
                                      {showNoShow && (
                                        <>
                                          <button
                                            onClick={() => handleAction(appt.id, 'cancel-today')}
                                            disabled={actionLoading !== null}
                                            className="flex-1 py-1.5 text-xs font-semibold rounded-lg bg-gray-100 text-gray-600 border border-gray-200 disabled:opacity-50 hover:bg-gray-200 transition-colors"
                                          >
                                            ✕ Cancel
                                          </button>
                                          <button
                                            onClick={() => handleAction(appt.id, 'no-show')}
                                            disabled={actionLoading !== null}
                                            className="flex-1 py-1.5 text-xs font-semibold rounded-lg bg-rose-50 text-rose-600 border border-rose-200 disabled:opacity-50 hover:bg-rose-100 transition-colors"
                                          >
                                            👻 No Show
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {/* In-store time (check-in → check-out) */}
                                <div>
                                  {inStoreTime ?? <span className="text-xs text-gray-300 italic">—</span>}
                                </div>
                              </div>
                            )
                          }

                          const tableHeader = (
                            <div
                              className="px-5 py-3 border-b border-gray-100 bg-gray-50 grid text-xs font-semibold text-gray-500 uppercase tracking-wide gap-3"
                              style={{ gridTemplateColumns: GRID }}
                            >
                              <span>Appt</span><span>Pet / Owner</span><span>Service</span><span>Staff</span><span>Timeline</span><span>Groom Time</span><span>In Store Time</span>
                            </div>
                          )

                          if (!todayGroupByStaff) {
                            // Section dividers
                            const nowMs2 = Date.now()
                            const isOverdue2 = (a: Appointment) =>
                              !(a as { is_walk_in?: boolean | null }).is_walk_in && !a.grooming_status && parseApptTime(a.appointment_date, a.appointment_time).getTime() < nowMs2 - 5 * 60000
                            const isVeryOverdue2 = (a: Appointment) =>
                              !(a as { is_walk_in?: boolean | null }).is_walk_in && !a.grooming_status && parseApptTime(a.appointment_date, a.appointment_time).getTime() < nowMs2 - 15 * 60000
                            const byTime = (a: Appointment, b: Appointment) =>
                              parseApptTime(a.appointment_date, a.appointment_time).getTime() -
                              parseApptTime(b.appointment_date, b.appointment_time).getTime()

                            const sectionedGroups: { label: string; emoji: string; color: string; items: Appointment[] }[] = [
                              {
                                label: 'Late',
                                emoji: '🔴',
                                color: 'bg-red-50 border-red-100 text-red-700',
                                items: appointments.filter(a => isOverdue2(a)).sort(byTime),
                              },
                              {
                                label: 'Checked In',
                                emoji: '⏳',
                                color: 'bg-amber-50 border-amber-100 text-amber-700',
                                items: appointments.filter(a => a.grooming_status === 'waiting').sort(byTime),
                              },
                              {
                                label: 'Working',
                                emoji: '✂️',
                                color: 'bg-sky-50 border-sky-100 text-sky-700',
                                items: appointments.filter(a => a.grooming_status === 'incare').sort(byTime),
                              },
                              {
                                label: 'Ready',
                                emoji: '🔔',
                                color: 'bg-green-50 border-green-100 text-green-700',
                                items: appointments.filter(a => a.grooming_status === 'ready').sort(byTime),
                              },
                              {
                                label: 'Coming Up',
                                emoji: '📅',
                                color: 'bg-gray-50 border-gray-100 text-gray-500',
                                items: appointments.filter(a => !a.grooming_status && !isOverdue2(a)).sort(byTime),
                              },
                              {
                                label: 'Checked Out',
                                emoji: '🎉',
                                color: 'bg-pink-50 border-pink-100 text-pink-700',
                                items: appointments.filter(a => a.grooming_status === 'done' || (!a.grooming_status && a.status === 'completed')).sort(byTime),
                              },
                            ].filter(g => g.items.length > 0)

                            if (appointments.length === 0) {
                              return (
                                <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                                  <div className="py-16 text-center text-gray-400">No appointments today</div>
                                </div>
                              )
                            }

                            return (
                              <div className="space-y-4">
                                {sectionedGroups.map(group => (
                                  <div key={group.label} className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                                    <div className={`px-5 py-2.5 border-b flex items-center gap-2 ${group.color}`}>
                                      <span className="text-sm font-bold">{group.emoji} {group.label}</span>
                                      <span className="text-xs font-medium opacity-70">{group.items.length} appt{group.items.length !== 1 ? 's' : ''}</span>
                                    </div>
                                    <div className="overflow-x-auto"><div className="min-w-[600px]">
                                      {tableHeader}
                                      {group.items.map(appt => <ApptRow key={appt.id} appt={appt} showNoShow={group.label === 'Late' && isVeryOverdue2(appt)} showReschedule={group.label === 'Late'} />)}
                                    </div></div>
                                  </div>
                                ))}
                              </div>
                            )
                          }

                          // Group by staff
                          const byTime = (a: Appointment, b: Appointment) =>
                            parseApptTime(a.appointment_date, a.appointment_time).getTime() -
                            parseApptTime(b.appointment_date, b.appointment_time).getTime()
                          const staffMap: Record<string, Appointment[]> = {}
                          appointments.forEach(a => {
                            const key = canonicalStaffName(a.assigned_groomer, staff.map(s => s.name)) || '— Unassigned'
                            if (!staffMap[key]) staffMap[key] = []
                            staffMap[key].push(a)
                          })
                          const staffKeys = Object.keys(staffMap).sort((a, b) =>
                            a === '— Unassigned' ? 1 : b === '— Unassigned' ? -1 : a.localeCompare(b)
                          )
                          return (
                            <div className="space-y-4">
                              {staffKeys.map(staff => (
                                <div key={staff} className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                                  <div className="px-5 py-2.5 bg-sky-50 border-b border-sky-100 flex items-center gap-2">
                                    <span className="text-sm font-bold text-sky-700">
                                      {staff === '— Unassigned' ? '— Unassigned' : `✂️ ${firstName(staff)}`}
                                    </span>
                                    <span className="text-xs text-sky-400 font-medium">{staffMap[staff].length} appt{staffMap[staff].length !== 1 ? 's' : ''}</span>
                                  </div>
                                  <div className="overflow-x-auto"><div className="min-w-[600px]">
                                    {tableHeader}
                                    {staffMap[staff].sort(byTime).map(appt => <ApptRow key={appt.id} appt={appt} />)}
                                  </div></div>
                                </div>
                              ))}
                            </div>
                          )
                        })()}
                      </>
                    )
                  })()}
                </div>
              )}
            </div>
          )}

          {/* ── GROOMING BOARD ─────────────────────────────────────────── */}
          {tab === 'grooming' && (() => {
            const GSTAGES = [
              { id: 'waiting', label: 'Checked In',       icon: '⏳', bg: 'bg-amber-50',  border: 'border-amber-200', text: 'text-amber-700',  badge: 'bg-amber-400',  btn: 'bg-amber-500 hover:bg-amber-600',  next: 'Start Grooming →' },
              { id: 'incare',  label: 'In Good Hands 🐾', icon: '✂️', bg: 'bg-sky-50',    border: 'border-sky-200',   text: 'text-sky-700',    badge: 'bg-sky-500',    btn: 'bg-sky-500 hover:bg-sky-600',      next: 'Mark Ready →' },
              { id: 'ready',   label: 'Ready to Pick Up', icon: '🔔', bg: 'bg-green-50',  border: 'border-green-200', text: 'text-green-700',  badge: 'bg-green-500',  btn: 'bg-green-500 hover:bg-green-600',  next: 'Check Out' },
              { id: 'done',    label: 'Checked Out',      icon: '🎉', bg: 'bg-pink-50',   border: 'border-pink-200',  text: 'text-pink-700',   badge: 'bg-pink-500',   btn: '',                                 next: '' },
            ]
            const stageOrder = ['waiting','incare','ready','done']

            const advanceGrooming = async (appt: Appointment) => {
              const cur = appt.grooming_status || 'waiting'
              const idx = stageOrder.indexOf(cur)
              if (idx >= 3) return
              const next = stageOrder[idx + 1]
              setGroomingUpdating(appt.id)
              try {
                await fetch(`/api/admin/appointments/${appt.id}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'grooming-status', grooming_status: next }),
                })
                setGroomingAppts(prev => prev.map(a => a.id === appt.id ? { ...a, grooming_status: next, grooming_status_updated_at: new Date().toISOString() } : a))
                if (next === 'ready') {
                  setGroomingSmsAlert(`📱 Text sent — ${appt.pets?.name ?? 'Pet'} is ready!`)
                  setTimeout(() => setGroomingSmsAlert(null), 4000)
                }
                if (next === 'done') {
                  setGroomingCelebrate({ ...appt, grooming_status: 'done' })
                  setTimeout(() => setGroomingCelebrate(null), 7000)
                }
              } catch { showToast('Update failed') }
              setGroomingUpdating(null)
            }

            const undoGrooming = async (appt: Appointment) => {
              const cur = appt.grooming_status || 'waiting'
              const idx = stageOrder.indexOf(cur)
              if (idx <= 0) return
              if ((cur === 'done' || appt.checked_out_at) && !confirm('This appointment was already checked out. Re-open it and restart grooming?\n這個預約已經取走了，確定要重新開始嗎？')) return
              const prev = stageOrder[idx - 1]
              setGroomingUpdating(appt.id)
              try {
                await fetch(`/api/admin/appointments/${appt.id}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'grooming-status', grooming_status: prev, confirm_reopen: true }),
                })
                setGroomingAppts(p => p.map(a => a.id === appt.id ? { ...a, grooming_status: prev } : a))
              } catch { showToast('Update failed') }
              setGroomingUpdating(null)
            }

            // Group by stage
            const byStage: Record<string, Appointment[]> = {}
            stageOrder.forEach(s => { byStage[s] = [] })
            groomingAppts.forEach(a => {
              const s = a.grooming_status || 'waiting'
              if (byStage[s]) byStage[s].push(a)
            })

            return (
              <div>
                {/* Header */}
                <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                  <div className="flex items-center gap-3">
                    <h2 className="text-lg font-bold text-gray-800">Grooming Board</h2>
                    <div className="flex items-center gap-1.5 bg-green-50 border border-green-200 rounded-full px-2.5 py-1">
                      <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse inline-block" />
                      <span className="text-xs font-bold text-green-700">Live · auto-refresh</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex bg-gray-100 rounded-xl p-1 gap-1">
                      {(['list','board'] as const).map(v => (
                        <button key={v} onClick={() => setGroomingView(v)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${groomingView===v ? 'bg-white shadow text-violet-700' : 'text-gray-400 hover:text-gray-600'}`}>
                          {v === 'list' ? '📋 List' : '📊 Board'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* SMS toast */}
                {groomingSmsAlert && (
                  <div className="mb-3 bg-green-600 text-white rounded-2xl px-4 py-3 flex items-center gap-3 text-sm font-semibold shadow-lg">
                    <span className="text-xl">📱</span>{groomingSmsAlert}
                  </div>
                )}

                {/* Celebration overlay */}
                {groomingCelebrate && (
                  <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden"
                    style={{background:'linear-gradient(135deg,#ec4899,#8b5cf6,#3b82f6,#ec4899)',backgroundSize:'300% 300%',animation:'gradShift 3s ease infinite'}}
                    onClick={() => setGroomingCelebrate(null)}>
                    <style>{`@keyframes gradShift{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}`}</style>
                    <div className="text-center px-8">
                      {groomingCelebrate.pets?.photo_url
                        ? <img src={groomingCelebrate.pets.photo_url} className="w-36 h-36 rounded-[32px] object-cover border-4 border-white shadow-2xl mx-auto mb-6" alt="" />
                        : <div className="w-36 h-36 rounded-[32px] bg-white/20 flex items-center justify-center text-7xl mx-auto mb-6">🐾</div>
                      }
                      <h1 className="text-7xl font-black text-white mb-2 drop-shadow-2xl">{groomingCelebrate.pets?.name ?? 'Done!'}{groomingCelebrate.is_new_client && ' ⭐'}</h1>
                      <p className="text-2xl font-bold text-white/90 mb-2">is going home! 🏠</p>
                      <p className="text-base text-white/60">See you next time, {groomingCelebrate.clients?.name}! 💜</p>
                    </div>
                    <p className="absolute bottom-8 text-white/50 text-sm">Tap anywhere to close</p>
                  </div>
                )}

                {/* Stage summary pills */}
                <div className="flex items-center gap-1 mb-4 overflow-x-auto pb-1 flex-wrap">
                  {GSTAGES.map((s, i) => (
                    <div key={s.id} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg ${s.bg} border ${s.border} whitespace-nowrap`}>
                      <span className="text-sm">{s.icon}</span>
                      <span className={`text-xs font-bold ${s.text}`}>{s.label}</span>
                      <span className={`text-xs font-bold w-5 h-5 rounded-full flex items-center justify-center text-white ${s.badge}`}>
                        {byStage[s.id]?.length ?? 0}
                      </span>
                    </div>
                  ))}
                </div>

                {groomingLoading && <p className="text-gray-400 text-sm">Loading...</p>}

                {/* ── LIST VIEW ── */}
                {!groomingLoading && groomingView === 'list' && (
                  <div className="space-y-3">
                    {groomingAppts.length === 0 && (
                      <p className="text-gray-400 text-sm text-center py-8">No appointments today</p>
                    )}
                    {groomingAppts.map(appt => {
                      const gs = appt.grooming_status || 'waiting'
                      const si = stageOrder.indexOf(gs)
                      const stage = GSTAGES[si] || GSTAGES[0]
                      const isDone = gs === 'done'
                      const isUpdating = groomingUpdating === appt.id
                      return (
                        <div key={appt.id} className={`bg-white rounded-2xl border-2 ${stage.border} shadow-sm overflow-hidden`}>
                          <div className="flex items-start gap-3 p-4">
                            {/* Pet photo */}
                            <div className="relative flex-shrink-0">
                              {appt.pets?.photo_url
                                ? <img src={appt.pets.photo_url} className="w-16 h-16 rounded-2xl object-cover border-2 border-white shadow" alt="" />
                                : <div className={`w-16 h-16 rounded-2xl flex items-center justify-center text-3xl ${stage.bg}`}>🐾</div>
                              }
                              <span className={`absolute -bottom-1 -right-1 w-6 h-6 rounded-full ${stage.badge} flex items-center justify-center text-xs border-2 border-white`}>
                                {stage.icon.replace(/\uFE0F/g,'')}
                              </span>
                            </div>
                            {/* Info */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-baseline gap-2 flex-wrap">
                                <span className="text-lg font-black text-gray-800">{appt.pets?.name ?? '—'}{appt.is_new_client && ' ⭐'}</span>
                                <span className="text-sm text-gray-400">{appt.clients?.name}</span>
                              </div>
                              <p className="text-xs text-gray-500 mb-2">{serviceMap[appt.service] ?? appt.service} · {appt.appointment_time}</p>
                              <div className="flex gap-1.5 flex-wrap mb-2">
                                {appt.assigned_groomer && (
                                  <span className="text-xs font-bold bg-violet-50 border border-violet-100 text-violet-700 px-2 py-0.5 rounded-lg">✂️ {firstName(appt.assigned_groomer)}</span>
                                )}
                                {false && appt.assigned_bather && (
                                  <span className="text-xs font-bold bg-sky-50 border border-sky-100 text-sky-700 px-2 py-0.5 rounded-lg">🛁 {firstName(appt.assigned_bather)}</span>
                                )}
                              </div>
                              {/* Stage + grooming duration */}
                              <div className="flex items-center gap-2 flex-wrap">
                                <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold ${stage.bg} border ${stage.border} ${stage.text}`}>
                                  {stage.icon} {stage.label}
                                  {appt.grooming_status_updated_at && (
                                    <span className="text-xs opacity-60 ml-1">
                                      since {new Date(appt.grooming_status_updated_at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:SALON_TZ})}
                                    </span>
                                  )}
                                </div>
                                {appt.grooming_started_at && (() => {
                                  const dur = groomingDuration(appt.grooming_started_at, appt.grooming_finished_at)
                                  return dur ? (
                                    <span className="text-xs font-semibold text-sky-600 bg-sky-50 border border-sky-100 px-2 py-0.5 rounded-lg">
                                      ✂️ {gs === 'done' ? `took ${dur}` : `${dur}`}
                                    </span>
                                  ) : null
                                })()}
                              </div>
                            </div>
                            {/* Actions */}
                            <div className="flex flex-col gap-1.5 flex-shrink-0 items-end">
                              {isDone ? (
                                <span className="text-xs font-bold text-pink-600 px-3 py-2 bg-pink-50 border border-pink-200 rounded-xl">🎉 Gone home!</span>
                              ) : (
                                <button
                                  disabled={isUpdating}
                                  onClick={() => advanceGrooming(appt)}
                                  className={`${stage.btn} text-white font-bold px-3 py-2 rounded-xl text-xs shadow-sm disabled:opacity-50 whitespace-nowrap`}>
                                  {isUpdating ? '…' : stage.next}
                                </button>
                              )}
                              {si > 0 && !isDone && (
                                <button disabled={isUpdating} onClick={() => undoGrooming(appt)}
                                  className="text-xs text-gray-400 font-semibold px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50">
                                  ← Undo
                                </button>
                              )}
                            </div>
                          </div>
                          {/* Progress bar */}
                          <div className="h-1.5 bg-gray-100">
                            <div className={`h-full ${stage.badge} transition-all duration-700`} style={{width:`${((si+1)/4)*100}%`}} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* ── BOARD VIEW ── */}
                {!groomingLoading && groomingView === 'board' && (
                  <div className="overflow-x-auto -mx-2">
                    <div className="flex gap-3 min-w-max px-2 pb-4">
                      {GSTAGES.map((stage, si) => {
                        const stageDogs = byStage[stage.id] || []
                        return (
                          <div key={stage.id} className="w-52 flex-shrink-0">
                            <div className={`rounded-2xl px-3 py-2.5 mb-2 border-2 ${stage.bg} ${stage.border}`}>
                              <div className="flex items-center justify-between">
                                <span className="text-base">{stage.icon}</span>
                                <span className={`text-xs font-bold w-5 h-5 rounded-full flex items-center justify-center text-white ${stage.badge}`}>{stageDogs.length}</span>
                              </div>
                              <p className={`text-xs font-black mt-0.5 ${stage.text}`}>{stage.label}</p>
                            </div>
                            <div className="space-y-2">
                              {stageDogs.map(appt => (
                                <div key={appt.id} className={`bg-white rounded-2xl border-2 ${stage.border} p-3 shadow-sm`}>
                                  <div className="flex items-center gap-2 mb-2">
                                    {appt.pets?.photo_url
                                      ? <img src={appt.pets.photo_url} className="w-10 h-10 rounded-xl object-cover flex-shrink-0" alt="" />
                                      : <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl ${stage.bg} flex-shrink-0`}>🐾</div>
                                    }
                                    <div className="min-w-0">
                                      <p className="font-black text-sm text-gray-800 truncate">{appt.pets?.name ?? '—'}{appt.is_new_client && ' ⭐'}</p>
                                      <p className="text-xs text-gray-400 truncate">{appt.appointment_time} · {appt.clients?.name}</p>
                                    </div>
                                  </div>
                                  <p className="text-xs text-gray-500 bg-gray-50 px-2 py-1 rounded-lg mb-2">{serviceMap[appt.service] ?? appt.service}</p>
                                  {(appt.assigned_groomer || appt.assigned_bather) && (
                                    <div className="flex gap-1 mb-2 flex-wrap">
                                      {appt.assigned_groomer && <span className="text-xs font-bold text-violet-600">✂️{firstName(appt.assigned_groomer)}</span>}
                                      {false && appt.assigned_bather && <span className="text-xs font-bold text-sky-600 ml-1">🛁{firstName(appt.assigned_bather)}</span>}
                                    </div>
                                  )}
                                  {si < 4 ? (
                                    <div className="flex gap-1">
                                      {si > 0 && (
                                        <button disabled={groomingUpdating===appt.id} onClick={() => undoGrooming(appt)}
                                          className="flex-none text-xs text-gray-400 font-bold py-1.5 px-2 rounded-lg border border-gray-200 hover:bg-gray-50">←</button>
                                      )}
                                      <button disabled={groomingUpdating===appt.id} onClick={() => advanceGrooming(appt)}
                                        className={`flex-1 ${stage.btn} text-white text-xs font-bold py-2 rounded-xl shadow-sm disabled:opacity-50`}>
                                        {groomingUpdating===appt.id ? '…' : si===3 ? 'Check Out' : 'Next →'}
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="text-center text-xs font-bold text-pink-600 py-1.5 bg-pink-50 rounded-xl border border-pink-200">🎉 Gone home!</div>
                                  )}
                                </div>
                              ))}
                              {stageDogs.length === 0 && (
                                <div className={`border-2 border-dashed ${stage.border} rounded-2xl py-8 text-center`}>
                                  <p className="text-xs text-gray-300">Empty</p>
                                </div>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          })()}

          {/* ── CHECK OUT ─────────────────────────────────────────────────── */}
          {tab === 'checkout' && (
            <div>
              <p className="text-sm text-gray-500 mb-4">Mark appointments complete and record payment for today&apos;s finished appointments.</p>
              {loading && <p className="text-gray-400 text-sm">Loading...</p>}
              {!loading && (
                <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                  <div className="overflow-x-auto"><div className="min-w-[500px]">
                  <div className="px-5 py-3 border-b border-gray-100 bg-gray-50 grid grid-cols-5 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    <span>Pet</span><span>Owner</span><span>Service</span><span>Time</span><span>Action</span>
                  </div>
                  {appointments.filter(a => a.status==='in_progress'||a.status==='completed').length === 0 && (
                    <div className="py-12 text-center text-gray-400 text-sm">No appointments ready for checkout</div>
                  )}
                  {appointments.filter(a => a.status==='in_progress'||a.status==='completed').map(appt => (
                    <div key={appt.id} className="px-5 py-3 border-b border-gray-50 grid grid-cols-5 items-center">
                      <div className="flex items-center gap-2">
                        {appt.pets?.photo_url
                          ? <img src={appt.pets.photo_url} className="w-8 h-8 rounded-full object-cover" alt="" />
                          : <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-sm">🐶</div>}
                        <span className="text-sm font-medium">{appt.pets?.name}{appt.is_new_client && ' ⭐'}</span>
                      </div>
                      <span className="text-sm text-gray-600">{appt.clients?.name}</span>
                      <span className="text-sm text-gray-500">{serviceMap[appt.service] ?? appt.service}</span>
                      <span className="text-sm text-gray-500">{appt.appointment_time}</span>
                      <div>
                        {appt.status==='in_progress' ? (
                          <button onClick={() => handleAction(appt.id,'complete')} disabled={actionLoading!==null}
                            className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-all text-white ${isActionLoading(appt.id+'complete') ? 'bg-emerald-600' : 'bg-emerald-500 hover:bg-emerald-600'}`}>
                            {getButtonText('✓ Check Out', appt.id+'complete', actionLoading!==null)}
                          </button>
                        ) : (
                          <span className="text-xs bg-gray-100 text-gray-500 px-3 py-1.5 rounded-lg font-medium">Checked Out ✓</span>
                        )}
                      </div>
                    </div>
                  ))}
                  </div></div>{/* end min-w / overflow-x-auto */}
                </div>
              )}
            </div>
          )}

          {/* ── SCHEDULE REQUESTS ─────────────────────────────────────────── */}
          {tab === 'requests' && (() => {
            const pendingAppts = appointments.filter(a => a.status === 'pending')
            const rescheduledAppts = appointments.filter(a => a.status === 'rescheduled')
            // Confirmed but no groomer/bather assigned yet
            const needsGroomerAppts = appointments.filter(a => a.status === 'confirmed' && !a.assigned_groomer && !a.assigned_bather)
            // Confirmed + staff assigned + groomer NOT yet confirmed → needs groomer to confirm
            const awaitingGroomerAppts = appointments.filter(a =>
              a.status === 'confirmed' && (a.assigned_groomer || a.assigned_bather) && !a.groomer_confirmed
            )
            const alertCount = pendingAppts.length + rescheduledAppts.length + needsGroomerAppts.length + awaitingGroomerAppts.length
            // Other dogs from the same client booked together — see group_id on Appointment.
            const groupSiblingNames = (appt: Appointment): string[] =>
              appt.group_id
                ? appointments.filter(a => a.group_id === appt.group_id && a.id !== appt.id).map(a => a.pets?.name).filter((n): n is string => !!n)
                : []
            return (
            <div>
              <div className="flex items-center justify-between mb-4">
                <p className="text-sm text-gray-500">
                  {alertCount > 0
                    ? `${alertCount} item${alertCount !== 1 ? 's' : ''} need your attention`
                    : 'All upcoming appointments'}
                </p>
                <div className="flex gap-2">
                  <button onClick={() => playBark()} title="Test bark sound"
                    className="text-xs bg-white border border-gray-200 hover:bg-amber-50 hover:border-amber-300 text-gray-500 hover:text-amber-700 px-3 py-1.5 rounded-lg font-medium transition-colors">
                    🐶 Test
                  </button>
                  <button onClick={() => playChime()} title="Test chime sound"
                    className="text-xs bg-white border border-gray-200 hover:bg-violet-50 hover:border-violet-300 text-gray-500 hover:text-violet-700 px-3 py-1.5 rounded-lg font-medium transition-colors">
                    🔔 Test
                  </button>
                  <button onClick={() => playClockIn()} title="Test clock-in sound"
                    className="text-xs bg-white border border-gray-200 hover:bg-emerald-50 hover:border-emerald-300 text-gray-500 hover:text-emerald-700 px-3 py-1.5 rounded-lg font-medium transition-colors">
                    🕐 In
                  </button>
                  <button onClick={() => playClockOut()} title="Test clock-out sound"
                    className="text-xs bg-white border border-gray-200 hover:bg-orange-50 hover:border-orange-300 text-gray-500 hover:text-orange-700 px-3 py-1.5 rounded-lg font-medium transition-colors">
                    🕐 Out
                  </button>
                  <button onClick={() => fetchAppointments('requests')} disabled={loading}
                    className="text-xs bg-white border border-gray-200 hover:bg-gray-50 text-gray-600 px-3 py-1.5 rounded-lg font-medium disabled:opacity-50 transition-colors">
                    {loading ? '⏳' : '↻'} Refresh
                  </button>
                </div>
              </div>
              {loading && <p className="text-gray-400 text-sm">Loading...</p>}
              {!loading && appointments.length === 0 && (
                <div className="bg-white rounded-2xl border border-gray-200 py-16 text-center text-gray-400">No upcoming appointments</div>
              )}

              {/* Pending — need confirmation */}
              {!loading && pendingAppts.length > 0 && (
                <>
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-500 mb-2">Needs Confirmation</p>
                  <div className="bg-white rounded-2xl border border-amber-100 overflow-hidden mb-5">
                    <div className="overflow-x-auto"><div className="min-w-[520px]">
                    <div className="px-5 py-3 border-b border-gray-100 bg-amber-50 grid grid-cols-6 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      <span>Date</span><span>Time</span><span>Pet</span><span>Owner</span><span>Service</span><span>Actions</span>
                    </div>
                    {pendingAppts.map(appt => (
                      <div key={appt.id} onClick={() => openApptDetail(appt)} className="px-5 py-3 border-b border-gray-50 grid grid-cols-6 items-center hover:bg-amber-50/60 cursor-pointer">
                        <span className="text-sm font-semibold text-gray-800">{formatDate(appt.appointment_date)}</span>
                        <span className="text-sm text-gray-600">{appt.appointment_time}</span>
                        <div className="flex items-center gap-2">
                          {appt.pets?.photo_url
                            ? <img src={appt.pets.photo_url} className="w-7 h-7 rounded-full object-cover" alt="" />
                            : <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-xs">🐶</div>}
                          <span className="text-sm">{appt.pets?.name}</span>{appt.is_new_client && <span className="text-amber-500" title="First-time client">⭐</span>}
                          {appt.group_id && groupSiblingNames(appt).length > 0 && (
                            <span className="text-[10px] font-semibold text-violet-600 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded-full whitespace-nowrap" title="Booked together, same client">
                              👥 +{groupSiblingNames(appt).join(', ')}
                            </span>
                          )}
                          {(appt as { promo_code?: string | null }).promo_code && (
                            <span className="text-[10px] font-bold text-pink-700 bg-pink-50 border border-pink-200 px-1.5 py-0.5 rounded-full whitespace-nowrap" title="Booked with a promo link">
                              🎟️ {(appt as { promo_code?: string | null }).promo_code}
                            </span>
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-800">{appt.clients?.name}</p>
                          <p className="text-xs text-gray-400">{appt.clients?.phone}</p>
                        </div>
                        <span className="text-sm text-gray-500">{serviceMap[appt.service] ?? appt.service}</span>
                        <div className="flex gap-2" onClick={e => e.stopPropagation()}>
                          <button onClick={() => handleAction(appt.id,'confirm')} disabled={actionLoading!==null}
                            className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-all text-white disabled:opacity-50 ${isActionLoading(appt.id+'confirm') ? 'bg-emerald-600' : 'bg-emerald-500 hover:bg-emerald-600'}`}>
                            {getButtonText('✓ Confirm', appt.id+'confirm', actionLoading!==null)}
                          </button>
                          <button onClick={() => handleAction(appt.id,'decline')} disabled={actionLoading!==null}
                            className={`text-xs font-bold px-3 py-1.5 rounded-lg border border-red-200 transition-all ${isActionLoading(appt.id+'decline') ? 'bg-red-200 text-red-700' : 'bg-red-50 hover:bg-red-100 text-red-500'}`}>
                            {getButtonText('Decline', appt.id+'decline', actionLoading!==null)}
                          </button>
                        </div>
                      </div>
                    ))}
                    </div></div>
                  </div>
                </>
              )}

              {/* Rescheduled — awaiting groomer re-acceptance */}
              {!loading && rescheduledAppts.length > 0 && (
                <>
                  <p className="text-xs font-bold uppercase tracking-widest text-orange-500 mb-2">🔄 Rescheduled — Awaiting Groomer</p>
                  <div className="bg-white rounded-2xl border border-orange-100 overflow-hidden mb-5">
                    <div className="overflow-x-auto"><div className="min-w-[520px]">
                    <div className="px-5 py-3 border-b border-gray-100 bg-orange-50 grid grid-cols-6 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      <span>Date</span><span>Time</span><span>Pet</span><span>Owner</span><span>Service</span><span>Status</span>
                    </div>
                    {rescheduledAppts.map(appt => (
                      <div key={appt.id} onClick={() => openApptDetail(appt)} className="px-5 py-3 border-b border-gray-50 grid grid-cols-6 items-center hover:bg-orange-50/60 cursor-pointer">
                        <span className="text-sm font-semibold text-gray-800">{formatDate(appt.appointment_date)}</span>
                        <span className="text-sm text-gray-600">{appt.appointment_time}</span>
                        <div className="flex items-center gap-2">
                          {appt.pets?.photo_url
                            ? <img src={appt.pets.photo_url} className="w-7 h-7 rounded-full object-cover" alt="" />
                            : <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-xs">🐶</div>}
                          <span className="text-sm">{appt.pets?.name}</span>{appt.is_new_client && <span className="text-amber-500" title="First-time client">⭐</span>}
                          {appt.group_id && groupSiblingNames(appt).length > 0 && (
                            <span className="text-[10px] font-semibold text-violet-600 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded-full whitespace-nowrap" title="Booked together, same client">
                              👥 +{groupSiblingNames(appt).join(', ')}
                            </span>
                          )}
                          {(appt as { promo_code?: string | null }).promo_code && (
                            <span className="text-[10px] font-bold text-pink-700 bg-pink-50 border border-pink-200 px-1.5 py-0.5 rounded-full whitespace-nowrap" title="Booked with a promo link">
                              🎟️ {(appt as { promo_code?: string | null }).promo_code}
                            </span>
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-800">{appt.clients?.name}</p>
                          <p className="text-xs text-gray-400">{appt.clients?.phone}</p>
                        </div>
                        <span className="text-sm text-gray-500">{serviceMap[appt.service] ?? appt.service}</span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 bg-orange-100 px-2 py-1 rounded-full w-fit">
                          🔄 Rescheduled
                        </span>
                      </div>
                    ))}
                    </div></div>
                  </div>
                </>
              )}

              {/* Confirmed — needs groomer assignment */}
              {!loading && needsGroomerAppts.length > 0 && (
                <>
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-500 mb-2">Confirmed — Assign Staff</p>
                  <div className="bg-white rounded-2xl border border-amber-200 overflow-hidden mb-5">
                    <div className="overflow-x-auto"><div className="min-w-[520px]">
                    <div className="px-5 py-3 border-b border-gray-100 bg-amber-50 grid grid-cols-6 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      <span>Date</span><span>Time</span><span>Pet</span><span>Owner</span><span>Service</span><span>Action</span>
                    </div>
                    {needsGroomerAppts.map(appt => (
                      <div key={appt.id} onClick={() => openApptDetail(appt)} className="px-5 py-3 border-b border-gray-50 grid grid-cols-6 items-center hover:bg-amber-50/40 cursor-pointer">
                        <span className="text-sm font-semibold text-gray-800">{formatDate(appt.appointment_date)}</span>
                        <span className="text-sm text-gray-600">{appt.appointment_time}</span>
                        <div className="flex items-center gap-2">
                          {appt.pets?.photo_url
                            ? <img src={appt.pets.photo_url} className="w-7 h-7 rounded-full object-cover" alt="" />
                            : <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-xs">🐶</div>}
                          <span className="text-sm">{appt.pets?.name}</span>{appt.is_new_client && <span className="text-amber-500" title="First-time client">⭐</span>}
                          {appt.group_id && groupSiblingNames(appt).length > 0 && (
                            <span className="text-[10px] font-semibold text-violet-600 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded-full whitespace-nowrap" title="Booked together, same client">
                              👥 +{groupSiblingNames(appt).join(', ')}
                            </span>
                          )}
                          {(appt as { promo_code?: string | null }).promo_code && (
                            <span className="text-[10px] font-bold text-pink-700 bg-pink-50 border border-pink-200 px-1.5 py-0.5 rounded-full whitespace-nowrap" title="Booked with a promo link">
                              🎟️ {(appt as { promo_code?: string | null }).promo_code}
                            </span>
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-800">{appt.clients?.name}</p>
                          <p className="text-xs text-gray-400">{appt.clients?.phone}</p>
                        </div>
                        <span className="text-sm text-gray-500">{serviceMap[appt.service] ?? appt.service}</span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-1 rounded-full w-fit">
                          Assign Staff →
                        </span>
                      </div>
                    ))}
                    </div></div>
                  </div>
                </>
              )}

              {/* Pending groomer confirmation */}
              {!loading && awaitingGroomerAppts.length > 0 && (
                <>
                  <p className="text-xs font-bold uppercase tracking-widest text-violet-500 mb-2">⏳ Pending Groomer Confirmation</p>
                  <div className="bg-white rounded-2xl border border-violet-200 overflow-hidden mb-5">
                    <div className="overflow-x-auto"><div className="min-w-[520px]">
                    <div className="px-5 py-3 border-b border-gray-100 bg-violet-50 grid grid-cols-6 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      <span>Date</span><span>Time</span><span>Pet</span><span>Owner</span><span>Service</span><span>Assigned To</span>
                    </div>
                    {awaitingGroomerAppts.map(appt => (
                      <div key={appt.id} onClick={() => openApptDetail(appt)} className="px-5 py-3 border-b border-gray-50 grid grid-cols-6 items-center hover:bg-violet-50/40 cursor-pointer">
                        <span className="text-sm font-semibold text-gray-800">{formatDate(appt.appointment_date)}</span>
                        <span className="text-sm text-gray-600">{appt.appointment_time}</span>
                        <div className="flex items-center gap-2">
                          {appt.pets?.photo_url
                            ? <img src={appt.pets.photo_url} className="w-7 h-7 rounded-full object-cover" alt="" />
                            : <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-xs">🐶</div>}
                          <span className="text-sm">{appt.pets?.name}</span>{appt.is_new_client && <span className="text-amber-500" title="First-time client">⭐</span>}
                          {appt.group_id && groupSiblingNames(appt).length > 0 && (
                            <span className="text-[10px] font-semibold text-violet-600 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded-full whitespace-nowrap" title="Booked together, same client">
                              👥 +{groupSiblingNames(appt).join(', ')}
                            </span>
                          )}
                          {(appt as { promo_code?: string | null }).promo_code && (
                            <span className="text-[10px] font-bold text-pink-700 bg-pink-50 border border-pink-200 px-1.5 py-0.5 rounded-full whitespace-nowrap" title="Booked with a promo link">
                              🎟️ {(appt as { promo_code?: string | null }).promo_code}
                            </span>
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-800">{appt.clients?.name}</p>
                          <p className="text-xs text-gray-400">{appt.clients?.phone}</p>
                        </div>
                        <span className="text-sm text-gray-500">{serviceMap[appt.service] ?? appt.service}</span>
                        <div className="flex flex-col gap-1">
                          {appt.assigned_groomer && <span className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 bg-violet-50 border border-violet-200 px-2 py-1 rounded-full w-fit">✂️ {firstName(appt.assigned_groomer)}</span>}
                          {false && appt.assigned_bather && <span className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 bg-violet-50 border border-violet-200 px-2 py-1 rounded-full w-fit">🛁 {firstName(appt.assigned_bather)}</span>}
                        </div>
                      </div>
                    ))}
                    </div></div>
                  </div>
                </>
              )}

              {/* Staff Schedule — the same Wylie/Mia day calendar shown in Recent Confirmed,
                  kept here too so staff availability is visible while working requests.
                  Confirmed & Scheduled list omitted here — it already lives above. */}
              <div className="mt-6">
                <p className="text-xs font-bold uppercase tracking-widest text-gray-500 mb-2">Staff Schedule</p>
                {renderStaffCalendar(false)}
              </div>
            </div>
            )
          })()}

          {/* ── INTAKE FORM SUBMISSIONS ───────────────────────────────────── */}
          {tab === 'intake' && (() => { const intakeList = appointments.filter(x => x.is_new_client !== false); return (
            <div>
              <div className="flex items-center justify-between mb-4">
                <p className="text-sm text-gray-500">New booking requests — review profile &amp; confirm.</p>
                {intakeList.length > 0 && <span className="text-xs font-semibold bg-amber-100 text-amber-700 px-2.5 py-1 rounded-full">{intakeList.length} pending</span>}
              </div>
              {loading && <p className="text-gray-400 text-sm">Loading...</p>}
              {!loading && intakeList.length === 0 && (
                <div className="bg-white rounded-2xl border border-gray-200 py-16 text-center text-gray-400">No new client submissions</div>
              )}
              {!loading && intakeList.length > 0 && (
                <div className="grid gap-4">
                  {intakeList.map(appt => {
                    const vaccineStatus = appt.pets?.vaccine_status
                    const vaccineLabel =
                      vaccineStatus === 'verified' ? '✓ Verified'
                      : vaccineStatus === 'uploaded' ? '📎 Uploaded — pending review'
                      : vaccineStatus === 'email_sent' || vaccineStatus === 'email' ? '📧 Sent via email'
                      : vaccineStatus === 'text' ? '💬 Sent via text'
                      : '⚠️ No records yet'
                    const vaccineColor =
                      vaccineStatus === 'verified' ? 'bg-green-100 text-green-700 border-green-200'
                      : vaccineStatus === 'uploaded' ? 'bg-blue-100 text-blue-700 border-blue-200 hover:bg-blue-200 cursor-pointer'
                      : vaccineStatus === 'email_sent' || vaccineStatus === 'email' || vaccineStatus === 'text' ? 'bg-yellow-100 text-yellow-700 border-yellow-200 hover:bg-yellow-200 cursor-pointer'
                      : 'bg-red-50 text-red-600 border-red-200'
                    const isEditOpen = intakeEditId === appt.id
                    const missingEmail = !appt.clients?.email
                    const missingBreed = !appt.pets?.breed
                    const missingWeight = !appt.pets?.weight
                    const profileIncomplete = missingEmail || missingBreed || missingWeight || vaccineStatus === 'pending'
                    return (
                      <div key={appt.id} className={`bg-white rounded-2xl border overflow-hidden ${profileIncomplete ? 'border-amber-200' : 'border-gray-200'}`}>
                        {/* Header */}
                        <div className="px-5 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold bg-sky-100 text-sky-700 px-2 py-0.5 rounded-full">🆕 New Client</span>
                            {profileIncomplete && <span className="text-xs font-semibold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">⚠️ Profile Incomplete</span>}
                            <span className="text-xs text-gray-400">{new Date(appt.created_at).toLocaleDateString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:SALON_TZ})}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-gray-600">📅 {formatDateY(appt.appointment_date)} · {appt.appointment_time}</span>
                            <span className="text-xs font-medium bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">{serviceMap[appt.service] ?? appt.service}</span>
                          </div>
                        </div>

                        {/* Info row */}
                        <div className="px-5 py-4 grid grid-cols-2 gap-6">
                          <div>
                            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Owner</p>
                            <p className="font-semibold text-gray-800">{appt.clients?.name || '—'}</p>
                            <p className="text-sm text-gray-500 mt-0.5">{appt.clients?.phone}</p>
                            {appt.clients?.email
                              ? <p className="text-sm text-gray-400">{appt.clients.email}</p>
                              : <p className="text-xs text-amber-500 mt-0.5">No email on file</p>}
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Pet</p>
                            <div className="flex items-center gap-3">
                              {appt.pets?.photo_url
                                ? <img src={appt.pets.photo_url} className="w-12 h-12 rounded-full object-cover border-2 border-gray-200 flex-shrink-0" alt="" />
                                : <div className="w-12 h-12 rounded-full bg-sky-100 flex items-center justify-center text-xl flex-shrink-0">🐶</div>}
                              <div>
                                <p className="font-semibold text-gray-800">{appt.pets?.name || '—'}{appt.is_new_client && ' ⭐'}</p>
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                  {appt.pets?.breed ? <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">{appt.pets.breed}</span> : <span className="text-xs text-amber-500">No breed</span>}
                                  {appt.pets?.weight ? <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">⚖️ {appt.pets.weight}</span> : <span className="text-xs text-amber-500">No weight</span>}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Vaccine + actions row */}
                        <div className="px-5 pb-3 border-t border-gray-100 pt-3 flex items-center justify-between gap-4 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Vaccine:</p>
                            <button onClick={() => setTab('vaccines')}
                              className={`text-xs font-semibold px-3 py-1 rounded-full border transition-colors ${vaccineColor} hover:opacity-80`}>
                              {vaccineLabel}
                            </button>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                if (isEditOpen) { setIntakeEditId(null) } else {
                                  setIntakeEditId(appt.id)
                                  const nameParts = (appt.clients?.name || '').trim().split(' ')
                                  setIntakeFirstName(nameParts[0] || '')
                                  setIntakeLastName(nameParts.slice(1).join(' ') || '')
                                  setIntakeEmail(appt.clients?.email || '')
                                  setIntakeBreed(appt.pets?.breed || '')
                                  setIntakeWeight(appt.pets?.weight || '')
                                  setIntakeVaccine(appt.pets?.vaccine_status || 'pending')
                                  setIntakeNotes('')
                                }
                              }}
                              className="text-xs font-semibold text-sky-600 hover:text-sky-700 px-3 py-1.5 rounded-full border border-sky-200 hover:bg-sky-50 transition-colors">
                              {isEditOpen ? '✕ Close' : '✏️ Complete Profile'}
                            </button>
                            <button
                              onClick={() => handleAction(appt.id, 'confirm')}
                              disabled={actionLoading !== null}
                              className="text-xs font-semibold text-white bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 px-3 py-1.5 rounded-full transition-colors">
                              {isActionLoading(appt.id+'confirm') ? '…' : '✓ Confirm'}
                            </button>
                          </div>
                        </div>

                        {/* ── Inline profile editor ── */}
                        {isEditOpen && (
                          <div className="border-t border-amber-100 bg-amber-50 px-5 py-4 space-y-3">
                            <p className="text-xs font-bold text-amber-700 uppercase tracking-wide">Complete Client Profile</p>
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="text-xs text-gray-500 font-medium block mb-1">First Name</label>
                                <input type="text" value={intakeFirstName} onChange={e => setIntakeFirstName(e.target.value)}
                                  placeholder="First name"
                                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white" />
                              </div>
                              <div>
                                <label className="text-xs text-gray-500 font-medium block mb-1">Last Name</label>
                                <input type="text" value={intakeLastName} onChange={e => setIntakeLastName(e.target.value)}
                                  placeholder="Last name"
                                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white" />
                              </div>
                              <div>
                                <label className="text-xs text-gray-500 font-medium block mb-1">Owner Email</label>
                                <input type="email" value={intakeEmail} onChange={e => setIntakeEmail(e.target.value)}
                                  placeholder="email@example.com"
                                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white" />
                              </div>
                              <div>
                                <label className="text-xs text-gray-500 font-medium block mb-1">Pet Breed</label>
                                <BreedInput value={intakeBreed} onChange={setIntakeBreed}
                                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white" />
                              </div>
                              <div>
                                <label className="text-xs text-gray-500 font-medium block mb-1">Size / Weight</label>
                                <select value={intakeWeight} onChange={e => setIntakeWeight(e.target.value)}
                                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white">
                                  <option value="">Select size…</option>
                                  {WEIGHT_OPTIONS.map(w => <option key={w} value={w}>{w}</option>)}
                                </select>
                              </div>
                              <div>
                                <label className="text-xs text-gray-500 font-medium block mb-1">Vaccine Records</label>
                                <select value={intakeVaccine} onChange={e => setIntakeVaccine(e.target.value)}
                                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white">
                                  <option value="pending">⚠️ Not yet</option>
                                  <option value="text">📱 Sent via text</option>
                                  <option value="email">📧 Sent via email</option>
                                  <option value="uploaded">📎 Uploaded</option>
                                  <option value="verified">✓ Verified</option>
                                </select>
                              </div>
                            </div>
                            <div>
                              <label className="text-xs text-gray-500 font-medium block mb-1">Notes (grooming preferences, allergies, etc.)</label>
                              <textarea value={intakeNotes} onChange={e => setIntakeNotes(e.target.value)}
                                placeholder="e.g. Nervous around other dogs, prefers bandana..."
                                rows={2}
                                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white resize-none" />
                            </div>
                            <div className="flex gap-2 pt-1">
                              <button
                                disabled={intakeSaving}
                                onClick={async () => {
                                  setIntakeSaving(true)
                                  try {
                                    // Update client name and/or email
                                    const fullName = `${intakeFirstName.trim()} ${intakeLastName.trim()}`.trim()
                                    const nameChanged = fullName && fullName !== appt.clients?.name
                                    const emailChanged = intakeEmail !== appt.clients?.email
                                    if (nameChanged || emailChanged) {
                                      await fetch('/api/admin/clients', {
                                        method: 'PATCH',
                                        headers: {'Content-Type':'application/json'},
                                        body: JSON.stringify({ phone: appt.client_phone, ...(nameChanged && { name: fullName }), ...(emailChanged && { email: intakeEmail }) })
                                      })
                                    }
                                    // Update pet details
                                    if (appt.pets?.id) {
                                      await fetch(`/api/admin/pets/${appt.pets.id}`, {
                                        method: 'PATCH',
                                        headers: {'Content-Type':'application/json'},
                                        body: JSON.stringify({ breed: intakeBreed, weight: intakeWeight, vaccine_status: intakeVaccine })
                                      })
                                    }
                                    // Add note if provided
                                    if (intakeNotes.trim()) {
                                      await fetch(`/api/admin/appointments/${appt.id}`, {
                                        method: 'PATCH',
                                        headers: {'Content-Type':'application/json'},
                                        body: JSON.stringify({ action: 'add-note', note: { id: Date.now().toString(), text: intakeNotes, author: 'Admin', created_at: new Date().toISOString() } })
                                      })
                                    }
                                    showToast('✓ Profile saved!')
                                    setIntakeEditId(null)
                                    fetchAppointments('pending')
                                  } catch { showToast('⚠️ Save failed') }
                                  finally { setIntakeSaving(false) }
                                }}
                                className="flex-1 bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white text-sm font-semibold py-2 rounded-xl transition-colors">
                                {intakeSaving ? 'Saving…' : '💾 Save Profile'}
                              </button>
                              <button
                                disabled={intakeSaving || actionLoading !== null}
                                onClick={async () => {
                                  setIntakeSaving(true)
                                  try {
                                    // Save profile first
                                    if (intakeEmail !== appt.clients?.email) {
                                      await fetch('/api/admin/clients', { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ phone: appt.client_phone, email: intakeEmail }) })
                                    }
                                    if (appt.pets?.id) {
                                      await fetch(`/api/admin/pets/${appt.pets.id}`, { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ breed: intakeBreed, weight: intakeWeight, vaccine_status: intakeVaccine }) })
                                    }
                                    if (intakeNotes.trim()) {
                                      await fetch(`/api/admin/appointments/${appt.id}`, { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ action: 'add-note', note: { id: Date.now().toString(), text: intakeNotes, author: 'Admin', created_at: new Date().toISOString() } }) })
                                    }
                                    // Then confirm
                                    const res = await fetch(`/api/admin/appointments/${appt.id}`, { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ action: 'confirm' }) })
                                    if (res.ok) {
                                      showToast('✓ Profile saved & appointment confirmed!')
                                      setIntakeEditId(null)
                                      fetchAppointments('pending')
                                    } else { showToast('⚠️ Confirm failed') }
                                  } catch { showToast('⚠️ Error') }
                                  finally { setIntakeSaving(false) }
                                }}
                                className="flex-1 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-sm font-semibold py-2 rounded-xl transition-colors">
                                {intakeSaving ? '…' : '✓ Save & Confirm'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ) })()}

          {/* ── PET PARENTS ───────────────────────────────────────────────── */}
          {tab === 'clients' && (
            <div>
              {/* Photo enlarge overlay (the appointment-detail sheet has its own copy) */}
              {photoZoom && !detailAppt && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 z-[400] bg-black/80 flex flex-col items-center justify-center p-4 cursor-zoom-out" onClick={() => setPhotoZoom(null)}>
                  <img src={photoZoom.url} alt="" className="max-w-full max-h-[85vh] rounded-2xl object-contain shadow-2xl" />
                  {photoZoom.name && <p className="mt-3 text-white text-lg font-semibold">{photoZoom.name}</p>}
                  <button className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/20 text-white text-xl" onClick={() => setPhotoZoom(null)}>✕</button>
                </div>, document.body)}
              {/* ── Search bar ──────────────────────────────── */}
              <div className="flex items-center gap-4 mb-3">
                <div className="relative flex-1 max-w-sm">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">🔍</span>
                  <input type="text" placeholder="Search by name, pet, or phone..."
                    value={clientSearch} onChange={e => setClientSearch(e.target.value)}
                    className="w-full border border-gray-200 rounded-xl pl-9 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white shadow-sm" />
                </div>
                <span className="text-sm text-gray-400 font-medium">{clients.length} clients</span>
                <button
                  onClick={openDeletedClients}
                  className="text-xs font-semibold text-gray-400 hover:text-rose-500 border border-gray-200 hover:border-rose-300 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap">
                  🗑️ Deleted Clients
                </button>
              </div>

              {/* ── Tag filter chips ────────────────── */}
              {tags.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap mb-5">
                  <span className="text-xs text-gray-500 font-medium">🏷️ Filter:</span>
                  <button
                    onClick={() => setClientTagFilter([])}
                    className={`px-2.5 py-0.5 rounded-full border text-xs font-medium ${clientTagFilter.length === 0 ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}>
                    All
                  </button>
                  {tags.map(t => {
                    const active = clientTagFilter.includes(t.id)
                    return (
                      <button
                        key={t.id}
                        onClick={() => setClientTagFilter(prev => active ? prev.filter(id => id !== t.id) : [...prev, t.id])}
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tagClasses(t.color)} ${active ? 'ring-2 ring-offset-1 ring-gray-400' : 'opacity-70 hover:opacity-100'}`}>
                        {t.name}
                      </button>
                    )
                  })}
                  {clientTagFilter.length > 0 && (
                    <button onClick={() => setClientTagFilter([])} className="text-xs text-gray-400 hover:text-gray-700 underline ml-1">clear</button>
                  )}
                </div>
              )}

              {clientsLoading && <p className="text-gray-400 text-sm">Loading...</p>}

              {!clientsLoading && (
                <div className="space-y-3">
                  {clients
                    .filter(c => {
                      const q = clientSearch.toLowerCase().trim()
                      if (!q) return true
                      return (
                        c.name.toLowerCase().includes(q) ||
                        c.phone.includes(clientSearch) ||
                        c.pets.some(p => p.name.toLowerCase().includes(q))
                      )
                    })
                    .filter(c => clientTagFilter.length === 0 || c.pets.some(p => (p.tags || []).some(t => clientTagFilter.includes(t.id))))
                    .map(client => {
                      const isOpen = expandedClient === client.phone
                      // Determine overall vaccine health for color accent
                      const hasExpired = client.pets.some(p => {
                        if (!p.vaccine_expiry) return false
                        const exp = new Date(p.vaccine_expiry + 'T00:00:00')
                        return exp < new Date()
                      })
                      const hasUnverified = client.pets.some(p => p.vaccine_status !== 'verified')
                      const accentColor = hasExpired ? 'border-l-red-400' : hasUnverified ? 'border-l-amber-400' : 'border-l-green-400'

                      return (
                        <div key={client.phone} className={`bg-white rounded-2xl border border-gray-200 border-l-4 ${accentColor} shadow-sm overflow-hidden`}>

                          {/* ── Collapsed row ─────────────────────────── */}
                          <button
                            onClick={() => setExpandedClient(isOpen ? null : client.phone)}
                            className="w-full px-5 py-4 flex items-center gap-4 hover:bg-gray-50/80 transition-colors text-left"
                          >
                            {/* Name + contact — no avatar, just clear text */}
                            <div className="flex-1 min-w-0">
                              <p className="font-bold text-gray-800 text-base leading-tight">{client.name || <span className="text-gray-400 italic">No name</span>}</p>
                              <p className="text-sm text-gray-400 mt-0.5">
                                <span>{client.phone}</span>
                                {client.email && <span className="ml-3 text-gray-400">{client.email}</span>}
                              </p>
                            </div>
                            {/* Pets preview — show up to 3 with names, then overflow as overlapping avatars + "+N" */}
                            <div className="flex items-center gap-2 flex-shrink-0" title={client.pets.map(p => p.name).join(', ')}>
                              {client.pets.slice(0, 3).map(p => (
                                <div key={p.id} className="flex items-center gap-1.5">
                                  {p.photo_url
                                    ? <img src={p.photo_url} className="w-8 h-8 rounded-full object-cover border-2 border-white shadow-sm ring-1 ring-gray-200" alt={p.name} />
                                    : <div className="w-8 h-8 rounded-full bg-sky-100 flex items-center justify-center text-sm border-2 border-white shadow-sm">🐶</div>}
                                  <span className="text-sm text-gray-700 font-medium truncate max-w-[80px]">{p.name}</span>
                                </div>
                              ))}
                              {client.pets.length > 3 && (
                                <div className="flex items-center -space-x-2">
                                  {client.pets.slice(3, 6).map(p => (
                                    p.photo_url
                                      ? <img key={p.id} src={p.photo_url} className="w-7 h-7 rounded-full object-cover border-2 border-white shadow-sm ring-1 ring-gray-200" alt={p.name} />
                                      : <div key={p.id} className="w-7 h-7 rounded-full bg-sky-100 flex items-center justify-center text-xs border-2 border-white shadow-sm">🐶</div>
                                  ))}
                                  {client.pets.length > 6 && (
                                    <div className="w-7 h-7 rounded-full bg-gray-200 flex items-center justify-center text-xs font-semibold text-gray-600 border-2 border-white shadow-sm">
                                      +{client.pets.length - 6}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                            {/* Stats */}
                            <div className="flex items-center gap-4 flex-shrink-0 text-sm text-gray-400">
                              <div className="text-center">
                                <p className="font-semibold text-gray-700 text-base">{client.appointments.length}</p>
                                <p className="text-xs">appts</p>
                              </div>
                              <div className="text-center">
                                <p className="font-semibold text-gray-700 text-base">{new Date(client.created_at).toLocaleDateString('en-US',{month:'short',year:'numeric'})}</p>
                                <p className="text-xs">member since</p>
                              </div>
                              <span className={`text-gray-400 text-lg transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}>⌄</span>
                            </div>
                          </button>

                          {/* ── Expanded panel ────────────────────────── */}
                          {isOpen && (
                            <div className="border-t border-gray-100 bg-gray-50/60 px-5 py-5">
                              <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">

                                {/* LEFT: Owner info (2 cols) */}
                                <div className="lg:col-span-2 space-y-4">

                                  {/* Contact Info */}
                                  <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                                    <div className="flex items-center justify-between px-4 py-3 bg-sky-50 border-b border-sky-100">
                                      <p className="text-xs font-bold text-sky-700 uppercase tracking-wide">👤 Owner Info</p>
                                      {editingClient === client.phone
                                        ? <div className="flex gap-2">
                                            <button onClick={() => { setEditingClient(null); setClientEditData(null) }}
                                              className="text-xs px-3 py-1 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50">Cancel</button>
                                            <button onClick={() => saveClientEdit(client.phone)} disabled={savingClient}
                                              className="text-xs px-3 py-1 rounded-lg bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50">
                                              {savingClient ? 'Saving…' : 'Save'}
                                            </button>
                                          </div>
                                        : <button onClick={() => {
                                              setEditingClient(client.phone)
                                              setClientEditData({ firstName: client.name?.split(' ')[0] || '', lastName: client.name?.split(' ').slice(1).join(' ') || '', phone: client.phone||'', email: client.email||'', address: client.address||'' })
                                            }}
                                            className="text-xs px-3 py-1 rounded-lg border border-sky-200 text-sky-600 hover:bg-sky-100">✏️ Edit</button>
                                      }
                                    </div>
                                    {editingClient === client.phone && clientEditData ? (
                                      <div className="px-4 py-4 space-y-3">
                                        <div className="grid grid-cols-2 gap-3">
                                          <div>
                                            <label className="text-xs text-gray-400 block mb-1">First Name</label>
                                            <input value={clientEditData.firstName} onChange={e => setClientEditData(d => d ? {...d, firstName: e.target.value} : d)}
                                              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300" />
                                          </div>
                                          <div>
                                            <label className="text-xs text-gray-400 block mb-1">Last Name</label>
                                            <input value={clientEditData.lastName} onChange={e => setClientEditData(d => d ? {...d, lastName: e.target.value} : d)}
                                              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300" />
                                          </div>
                                        </div>
                                        {[
                                          { label: 'Phone', key: 'phone' as const },
                                          { label: 'Email', key: 'email' as const },
                                          { label: 'Address', key: 'address' as const },
                                        ].map(f => (
                                          <div key={f.key}>
                                            <label className="text-xs text-gray-400 block mb-1">{f.label}</label>
                                            <input value={clientEditData[f.key]} onChange={e => setClientEditData(d => d ? {...d, [f.key]: e.target.value} : d)}
                                              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300" />
                                          </div>
                                        ))}
                                        {/* SMS consent is a separate, immediate action (not part of the
                                            batched Save above) — same as the read-only view — so it's
                                            still reachable while editing owner info, including opting
                                            someone back OUT, which previously wasn't available here. */}
                                        <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
                                          <div>
                                            <label className="text-xs text-gray-400 block mb-1">SMS Consent</label>
                                            {client.sms_consent ? (
                                              <p className="text-sm font-semibold text-emerald-700">✓ Opted in{client.sms_consent_at ? ` · ${new Date(client.sms_consent_at).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}` : ''}</p>
                                            ) : (
                                              <p className="text-sm font-semibold text-amber-700">⚠ Not opted in</p>
                                            )}
                                          </div>
                                          {!client.sms_consent ? (
                                            <button
                                              onClick={() => grantSmsConsent(client.phone)}
                                              disabled={smsConsentSaving}
                                              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-sky-600 text-white disabled:opacity-50 hover:bg-sky-700 flex-shrink-0"
                                              title="Use only after the client has verbally confirmed they want to receive SMS notifications"
                                            >
                                              {smsConsentSaving ? 'Saving…' : 'Mark opted-in'}
                                            </button>
                                          ) : (
                                            <button
                                              onClick={() => { if (confirm(`Mark ${client.name || client.phone} as opted out of SMS? They will stop receiving text notifications.`)) revokeSmsConsent(client.phone) }}
                                              disabled={smsConsentSaving}
                                              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 text-gray-500 disabled:opacity-50 hover:bg-gray-50 flex-shrink-0"
                                              title="Use only after the client has asked to stop receiving SMS notifications"
                                            >
                                              {smsConsentSaving ? 'Saving…' : 'Mark opted-out'}
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="px-4 py-4 space-y-3">
                                        <div className="flex items-start gap-2">
                                          <span className="text-gray-400 mt-0.5">📞</span>
                                          <div>
                                            <p className="text-xs text-gray-400">Phone</p>
                                            <p className="text-sm font-semibold text-gray-700">{client.phone}</p>
                                          </div>
                                        </div>
                                        <div className="flex items-start gap-2">
                                          <span className="text-gray-400 mt-0.5">✉️</span>
                                          <div>
                                            <p className="text-xs text-gray-400">Email</p>
                                            <p className="text-sm text-gray-700">{client.email || <span className="text-gray-300 italic">—</span>}</p>
                                          </div>
                                        </div>
                                        <div className="flex items-start gap-2">
                                          <span className="text-gray-400 mt-0.5">📍</span>
                                          <div>
                                            <p className="text-xs text-gray-400">Address</p>
                                            <p className="text-sm text-gray-700">{client.address || <span className="text-gray-300 italic">—</span>}</p>
                                          </div>
                                        </div>
                                        <div className="flex items-start gap-2">
                                          <span className="text-gray-400 mt-0.5">🗓</span>
                                          <div>
                                            <p className="text-xs text-gray-400">Member Since</p>
                                            <p className="text-sm text-gray-700">{new Date(client.created_at).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})}</p>
                                          </div>
                                        </div>
                                        <div className="flex items-start gap-2">
                                          <span className="text-gray-400 mt-0.5">💵</span>
                                          <div>
                                            <p className="text-xs text-gray-400">全家累計消費</p>
                                            <p className="text-sm font-semibold text-gray-700">{fmtMoney(Math.round(client.appointments.filter(a => a.status === 'completed').reduce((t, a) => t + (parseFloat(a.payment_amount || '0') || 0), 0) * 100) / 100)}</p>
                                          </div>
                                        </div>
                                        <div className="flex items-start gap-2 pt-2 border-t border-gray-100">
                                          <span className="text-gray-400 mt-0.5">📱</span>
                                          <div className="flex-1 flex items-center justify-between gap-2">
                                            <div>
                                              <p className="text-xs text-gray-400">SMS Consent</p>
                                              {client.sms_consent ? (
                                                <p className="text-sm font-semibold text-emerald-700">✓ Opted in{client.sms_consent_at ? ` · ${new Date(client.sms_consent_at).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}` : ''}</p>
                                              ) : (
                                                <p className="text-sm font-semibold text-amber-700">⚠ Not opted in — no texts sent</p>
                                              )}
                                            </div>
                                            {!client.sms_consent ? (
                                              <button
                                                onClick={() => grantSmsConsent(client.phone)}
                                                disabled={smsConsentSaving}
                                                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-sky-600 text-white disabled:opacity-50 hover:bg-sky-700 flex-shrink-0"
                                                title="Use only after the client has verbally confirmed they want to receive SMS notifications"
                                              >
                                                {smsConsentSaving ? 'Saving…' : 'Mark opted-in'}
                                              </button>
                                            ) : (
                                              <button
                                                onClick={() => { if (confirm(`Mark ${client.name || client.phone} as opted out of SMS? They will stop receiving text notifications.`)) revokeSmsConsent(client.phone) }}
                                                disabled={smsConsentSaving}
                                                className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 text-gray-500 disabled:opacity-50 hover:bg-gray-50 flex-shrink-0"
                                                title="Use only after the client has asked to stop receiving SMS notifications"
                                              >
                                                {smsConsentSaving ? 'Saving…' : 'Mark opted-out'}
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                        <label className="flex items-start gap-2 pt-2 border-t border-gray-100 cursor-pointer">
                                          <span className="text-gray-400 mt-0.5">⭐</span>
                                          <input type="checkbox" className="w-4 h-4 mt-1" disabled={reviewOptSaving}
                                            checked={!!client.review_opt_out}
                                            onChange={e => setReviewOptOut(client.phone, e.target.checked)} />
                                          <span className="flex-1">
                                            <span className="block text-sm font-semibold text-gray-700">已留評價 / 不再寄評價邀請</span>
                                            <span className="block text-xs text-gray-400">Already reviewed — skip this client in the nightly review text</span>
                                          </span>
                                        </label>
                                        <OwnerSmsLanguage clientName={client.name} lang={client.sms_language} optedIn={!!client.sms_consent}
                                          pets={client.pets.map(p => ({ name: p.name, info: recallInfo(p, apptsForPet(p, client.pets, client.appointments), id => serviceMap[id] ?? id) }))}
                                          autoOn={!!client.recall_sms_enabled} onAuto={on => saveClientRecall(client.phone, { recall_sms_enabled: on })}
                                          onSave={l => saveClientRecall(client.phone, { sms_language: l })} />
                                      </div>
                                    )}
                                  </div>

                                  {/* Authorized Pickups */}
                                  <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                                    <div className="flex items-center justify-between px-4 py-3 bg-violet-50 border-b border-violet-100">
                                      <p className="text-xs font-bold text-violet-700 uppercase tracking-wide">🚗 Authorized Pickups</p>
                                      <button onClick={() => setAddingPickupFor(addingPickupFor===client.phone ? null : client.phone)}
                                        className="text-xs px-3 py-1 rounded-lg border border-violet-200 text-violet-600 hover:bg-violet-100">+ Add</button>
                                    </div>
                                    <div className="px-4 py-3">
                                      {(client.authorized_pickups || []).length === 0 && addingPickupFor !== client.phone
                                        ? <p className="text-xs text-gray-400 italic py-1">No authorized pickup people on file</p>
                                        : <div className="flex flex-wrap gap-2 mb-2">
                                            {(client.authorized_pickups || []).map(p => (
                                              <div key={p.id} className="flex items-center gap-2 bg-violet-50 border border-violet-100 rounded-full px-3 py-1">
                                                <span className="text-sm text-violet-800 font-medium">{p.name}</span>
                                                {p.relationship && <span className="text-xs text-violet-500">· {p.relationship}</span>}
                                                <button onClick={() => removePickup(client.phone, p.id)}
                                                  className="text-violet-400 hover:text-red-500 ml-1 leading-none text-base">×</button>
                                              </div>
                                            ))}
                                          </div>
                                      }
                                      {addingPickupFor === client.phone && (
                                        <div className="space-y-2 mt-2 pt-2 border-t border-gray-100">
                                          <div className="grid grid-cols-2 gap-2">
                                            <div>
                                              <label className="text-xs text-gray-400 block mb-1">Name *</label>
                                              <input value={newPickupName} onChange={e => setNewPickupName(e.target.value)}
                                                placeholder="Full name"
                                                className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300" />
                                            </div>
                                            <div>
                                              <label className="text-xs text-gray-400 block mb-1">Relationship</label>
                                              <input value={newPickupRel} onChange={e => setNewPickupRel(e.target.value)}
                                                placeholder="e.g. Spouse"
                                                className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300" />
                                            </div>
                                          </div>
                                          <div className="flex gap-2">
                                            <button onClick={() => addPickup(client.phone)} disabled={!newPickupName.trim()}
                                              className="flex-1 py-1.5 bg-violet-600 text-white text-sm rounded-lg hover:bg-violet-700 disabled:opacity-40">Add</button>
                                            <button onClick={() => { setAddingPickupFor(null); setNewPickupName(''); setNewPickupRel('') }}
                                              className="px-3 py-1.5 border border-gray-200 text-gray-500 text-sm rounded-lg hover:bg-gray-50">Cancel</button>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {/* RIGHT: Pets (3 cols) */}
                                <div className="lg:col-span-3 space-y-4">
                                  {client.pets.length === 0 && (
                                    <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center text-gray-400">
                                      <div className="text-4xl mb-2">🐾</div>
                                      <p className="text-sm">No pets on file</p>
                                    </div>
                                  )}
                                  {client.pets.map(pet => {
                                    const petAppts = client.appointments
                                      .filter(a => a.pet_id === pet.id)
                                      .sort((a,b) => b.appointment_date.localeCompare(a.appointment_date))

                                    // Vaccine expiry info
                                    let expiryEl: ReactNode = null
                                    if (pet.vaccine_expiry) {
                                      const today = new Date(); today.setHours(0,0,0,0)
                                      const exp = new Date(pet.vaccine_expiry + 'T00:00:00')
                                      const daysLeft = Math.ceil((exp.getTime() - today.getTime()) / 86400000)
                                      const expired = daysLeft < 0
                                      const expiringSoon = !expired && daysLeft <= 30
                                      expiryEl = (
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="text-xs text-gray-400">Expires {exp.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</span>
                                          {expired && <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold">⚠️ EXPIRED</span>}
                                          {expiringSoon && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold">⚠️ {daysLeft}d left</span>}
                                        </div>
                                      )
                                    }

                                    const vaccineAccent =
                                      pet.vaccine_status === 'verified' ? 'border-l-green-400 bg-green-50/40' :
                                      pet.vaccine_status === 'email_sent' ? 'border-l-amber-400 bg-amber-50/30' :
                                      'border-l-red-400 bg-red-50/20'

                                    return (
                                      <div key={pet.id} id={`pet-card-${pet.id}`} className={`scroll-mt-24 bg-white rounded-2xl border border-gray-100 border-l-4 ${vaccineAccent} overflow-hidden shadow-sm`}>

                                        {/* Pet header */}
                                        <div className="px-4 pt-4 pb-3 flex items-start gap-4">
                                          {/* Photo — click the picture to enlarge; use the small 📷 badge to upload/replace */}
                                          <div className="relative group flex-shrink-0">
                                            {pet.photo_url
                                              ? <img src={pet.photo_url} onClick={() => setPhotoZoom({ url: pet.photo_url!, name: pet.name })} className={`cursor-zoom-in w-16 h-16 rounded-2xl object-cover border-2 border-white shadow-md ${sexFrame(pet.sex)}`} alt={pet.name} />
                                              : <div className={`w-16 h-16 rounded-2xl bg-sky-100 flex items-center justify-center text-3xl border-2 border-white shadow-md ${sexFrame(pet.sex)}`}>🐶</div>}
                                            <label title={pet.photo_url ? 'Replace photo' : 'Upload photo'} className={pet.photo_url
                                              ? `absolute -bottom-1 -right-1 w-6 h-6 rounded-full flex items-center justify-center cursor-pointer shadow border border-gray-200 text-xs ${uploadingPetId===pet.id ? 'bg-gray-200' : uploadDonePetId===pet.id ? 'bg-green-500 text-white' : 'bg-white hover:bg-sky-50'}`
                                              : `absolute inset-0 rounded-2xl flex items-center justify-center cursor-pointer transition-all ${uploadingPetId===pet.id ? 'bg-black/50' : uploadDonePetId===pet.id ? 'bg-green-500/80' : 'bg-black/0 group-hover:bg-black/40'}`}>
                                              <input type="file" accept="image/*" className="hidden"
                                                onChange={e => { const f=e.target.files?.[0]; if(f) uploadPetPhoto(pet.id, f) }} />
                                              {uploadingPetId===pet.id
                                                ? <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                                                : uploadDonePetId===pet.id
                                                  ? <span className="font-bold">✓</span>
                                                  : <span className={pet.photo_url ? '' : 'text-white text-sm opacity-0 group-hover:opacity-100'}>📷</span>}
                                            </label>
                                          </div>

                                          {/* Info */}
                                          <div className="flex-1 min-w-0">
                                            <div className="flex items-start justify-between gap-2">
                                              <p className="font-bold text-gray-800 text-lg leading-tight">{pet.name}</p>
                                              <button
                                                onClick={() => { if (confirm(`Delete ${pet.name}'s profile? This cannot be undone.`)) deletePet(client.phone, pet.id) }}
                                                disabled={deletingPetId === pet.id}
                                                className="text-xs text-rose-400 hover:text-rose-600 font-medium disabled:opacity-50 flex-shrink-0">
                                                {deletingPetId === pet.id ? '⏳' : '🗑'}
                                              </button>
                                            </div>

                                            {/* Breed row */}
                                            {pet.breed && <p className="text-sm text-gray-500 mt-0.5">{pet.breed}</p>}

                                            {/* Tags */}
                                            <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                                              {(pet.tags ?? []).map(t => (
                                                <TagPill
                                                  key={t.id}
                                                  tag={t as PetTag}
                                                  onRemove={async () => {
                                                    await fetch('/api/admin/pet-tags', {
                                                      method: 'DELETE', headers: { 'Content-Type': 'application/json' },
                                                      body: JSON.stringify({ pet_id: pet.id, tag_id: t.id }),
                                                    })
                                                    setClients(prev => prev.map(c => c.phone === client.phone
                                                      ? { ...c, pets: c.pets.map(p => p.id === pet.id ? { ...p, tags: (p.tags ?? []).filter(x => x.id !== t.id) } : p) }
                                                      : c))
                                                  }}
                                                />
                                              ))}
                                              <TagPicker
                                                petId={pet.id}
                                                currentTags={(pet.tags ?? []) as PetTag[]}
                                                onChange={(newTags) => {
                                                  setClients(prev => prev.map(c => c.phone === client.phone
                                                    ? { ...c, pets: c.pets.map(p => p.id === pet.id ? { ...p, tags: newTags } : p) }
                                                    : c))
                                                }}
                                              />
                                            </div>

                                            {/* Weight (editable) */}
                                            <div className="flex items-center gap-1 mt-1">
                                              <span className="text-xs text-gray-400">⚖️</span>
                                              {editingWeightId === pet.id ? (
                                                <div className="flex items-center gap-1 flex-wrap">
                                                  {editingWeightValue === '__custom__' ? (
                                                    <>
                                                      <input
                                                        autoFocus
                                                        type="text"
                                                        value={customWeightText}
                                                        onChange={e => setCustomWeightText(e.target.value)}
                                                        placeholder="e.g. 52 lbs"
                                                        className="text-xs border border-sky-300 rounded-lg px-2 py-0.5 w-28 bg-white focus:outline-none focus:ring-1 focus:ring-sky-400"
                                                        onKeyDown={e => { if (e.key === 'Enter' && customWeightText.trim()) updatePetWeight(pet.id, customWeightText.trim(), client.phone) }}
                                                      />
                                                      <button onClick={() => setEditingWeightValue('')} className="text-xs text-gray-400 hover:text-gray-600">← back</button>
                                                    </>
                                                  ) : (
                                                    <select value={editingWeightValue} onChange={e => { setEditingWeightValue(e.target.value); if (e.target.value === '__custom__') setCustomWeightText('') }}
                                                      className="text-xs border border-sky-300 rounded-lg px-1.5 py-0.5 bg-white focus:outline-none focus:ring-1 focus:ring-sky-400">
                                                      <option value="">— select —</option>
                                                      {WEIGHT_OPTIONS.map(w => <option key={w} value={w}>{w}</option>)}
                                                      <option value="__custom__">✏️ Custom…</option>
                                                    </select>
                                                  )}
                                                  {editingWeightValue !== '__custom__' && (
                                                    <button onClick={() => updatePetWeight(pet.id, editingWeightValue, client.phone)}
                                                      disabled={!editingWeightValue || savingWeightId === pet.id}
                                                      className="text-xs bg-sky-600 text-white px-2 py-0.5 rounded-lg disabled:opacity-40">
                                                      {savingWeightId === pet.id ? '…' : 'Save'}
                                                    </button>
                                                  )}
                                                  {editingWeightValue === '__custom__' && (
                                                    <button onClick={() => { if (customWeightText.trim()) updatePetWeight(pet.id, customWeightText.trim(), client.phone) }}
                                                      disabled={!customWeightText.trim() || savingWeightId === pet.id}
                                                      className="text-xs bg-sky-600 text-white px-2 py-0.5 rounded-lg disabled:opacity-40">
                                                      {savingWeightId === pet.id ? '…' : 'Save'}
                                                    </button>
                                                  )}
                                                  <button onClick={() => { setEditingWeightId(null); setCustomWeightText('') }} className="text-xs text-gray-400 hover:text-gray-600">✕</button>
                                                </div>
                                              ) : (
                                                <button onClick={() => { setEditingWeightId(pet.id); setEditingWeightValue(pet.weight && WEIGHT_OPTIONS.includes(pet.weight) ? pet.weight : pet.weight ? '__custom__' : ''); setCustomWeightText(pet.weight && !WEIGHT_OPTIONS.includes(pet.weight) ? pet.weight : '') }}
                                                  className="flex items-center gap-1 text-xs text-gray-500 hover:text-sky-600 group">
                                                  <span>{pet.weight || <span className="text-gray-300 italic">set weight</span>}</span>
                                                  <span className="opacity-0 group-hover:opacity-100 text-gray-400 ml-0.5">✏️</span>
                                                </button>
                                              )}
                                            </div>

                                            {/* Birthday (editable) */}
                                            <div className="flex items-center gap-1 mt-1">
                                              <span className="text-xs text-gray-400">🎂</span>
                                              {editingBirthdayId === pet.id ? (
                                                <div className="flex items-center gap-1 flex-wrap">
                                                  <div className="w-64"><BirthdayPicker value={editingBirthdayValue} onChange={setEditingBirthdayValue} /></div>
                                                  <button onClick={() => updatePetBirthday(pet.id, editingBirthdayValue, client.phone)}
                                                    disabled={savingBirthdayId === pet.id}
                                                    className="text-xs bg-sky-600 text-white px-2 py-0.5 rounded-lg disabled:opacity-40">
                                                    {savingBirthdayId === pet.id ? '…' : 'Save'}
                                                  </button>
                                                  <button onClick={() => setEditingBirthdayId(null)} className="text-xs text-gray-400 hover:text-gray-600">✕</button>
                                                </div>
                                              ) : (
                                                <button onClick={() => { setEditingBirthdayId(pet.id); setEditingBirthdayValue(pet.birthday || '') }}
                                                  className="flex items-center gap-1 text-xs text-gray-500 hover:text-sky-600 group">
                                                  <span>{pet.birthday ? fmtPetBirthday(pet.birthday) : <span className="text-gray-300 italic">set birthday</span>}</span>
                                                  <span className="opacity-0 group-hover:opacity-100 text-gray-400 ml-0.5">✏️</span>
                                                </button>
                                              )}
                                            </div>

                                            <SexPicker sex={pet.sex} onSave={patch => savePetSettings(client.phone, pet.id, patch)} />

                                            {/* Vaccine status (editable) */}
                                            <div className="flex items-center gap-2 mt-2 flex-wrap">
                                              {editingVaccineId === pet.id ? (
                                                <>
                                                  {(['verified','email_sent','pending'] as const).map(s => (
                                                    <button key={s} onClick={() => updateVaccineStatus(client.phone, pet.id, s)}
                                                      disabled={savingVaccineId === pet.id}
                                                      className={`text-xs px-2.5 py-1 rounded-full font-medium border transition-all disabled:opacity-50 ${
                                                        pet.vaccine_status === s
                                                          ? s==='verified' ? 'bg-green-500 text-white border-green-500'
                                                            : s==='email_sent' ? 'bg-amber-500 text-white border-amber-500'
                                                            : 'bg-red-500 text-white border-red-500'
                                                          : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400'
                                                      }`}>
                                                      {s==='verified'?'✓ Vaccinated':s==='email_sent'?'Pending':'No Records'}
                                                    </button>
                                                  ))}
                                                  <button onClick={() => setEditingVaccineId(null)} className="text-xs text-gray-400 hover:text-gray-600">✕</button>
                                                </>
                                              ) : (
                                                <button onClick={() => setEditingVaccineId(pet.id)}
                                                  className={`text-xs px-2.5 py-1 rounded-full font-semibold hover:opacity-80 transition-opacity ${
                                                    pet.vaccine_status==='verified' ? 'bg-green-100 text-green-700' :
                                                    pet.vaccine_status==='email_sent' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-600'
                                                  }`}>
                                                  {pet.vaccine_status==='verified'?'✓ Vaccinated':pet.vaccine_status==='email_sent'?'⏳ Records Pending':'✕ No Records'} ✏️
                                                </button>
                                              )}
                                              {expiryEl}
                                            </div>
                                          </div>
                                        </div>

                                        {/* Come-back weeks, booking note, spending */}
                                        <RecallPanel pet={pet} onSave={patch => savePetSettings(client.phone, pet.id, patch)}
                                          info={recallInfo(pet, apptsForPet(pet, client.pets, client.appointments), id => serviceMap[id] ?? id)} />

                                        {/* Appointment history — collapsible */}
                                        <div className="border-t border-gray-100 mx-4 mb-3 pt-2">
                                          {petAppts.length === 0 ? (
                                            <p className="text-xs text-gray-400 italic py-2">No appointments yet</p>
                                          ) : (() => {
                                            const histOpen = expandedPetHistoryIds.has(pet.id)
                                            const lastAppt = petAppts[0]
                                            const lastHC = lastAppt?.health_check as any
                                            const lastQC = lastAppt?.grooming_quality as any
                                            const lastHCIssues = lastHC ? (() => {
                                              const isNew = ['eyes','ears','nose','mouth','paws','skin'].some(k => Array.isArray(lastHC[k]))
                                              return ['eyes','ears','nose','mouth','paws','skin'].reduce((sum: number, k: string) => {
                                                const v = lastHC[k]
                                                return sum + (isNew ? (Array.isArray(v) ? v.length : 0) : (v === false ? 1 : 0))
                                              }, 0)
                                            })() : null
                                            return (
                                              <>
                                                {/* Toggle row */}
                                                <button
                                                  onClick={() => setExpandedPetHistoryIds(prev => {
                                                    const next = new Set(prev)
                                                    next.has(pet.id) ? next.delete(pet.id) : next.add(pet.id)
                                                    return next
                                                  })}
                                                  className="w-full flex items-center justify-between py-1.5 text-left group"
                                                >
                                                  <div className="flex items-center gap-2">
                                                    <span className="text-xs font-semibold text-gray-500 group-hover:text-gray-700">📋 History · {petAppts.length} visit{petAppts.length !== 1 ? 's' : ''}</span>
                                                    {/* Last visit quick badges */}
                                                    {!histOpen && lastAppt && (
                                                      <span className="text-xs text-gray-400">{formatDateY(lastAppt.appointment_date)}</span>
                                                    )}
                                                    {!histOpen && lastHCIssues !== null && (
                                                      lastHCIssues === 0
                                                        ? <span className="text-[10px] bg-green-100 text-green-700 rounded-full px-1.5 py-0.5">✅ Normal</span>
                                                        : <span className="text-[10px] bg-rose-100 text-rose-700 rounded-full px-1.5 py-0.5">⚠️ {lastHCIssues} issue{lastHCIssues > 1 ? 's' : ''}</span>
                                                    )}
                                                    {!histOpen && lastQC && (
                                                      <span className="text-[10px] bg-emerald-100 text-emerald-700 rounded-full px-1.5 py-0.5">🎯 Quality</span>
                                                    )}
                                                  </div>
                                                  <span className={`text-gray-400 text-sm transition-transform duration-200 ${histOpen ? 'rotate-180' : ''}`}>⌄</span>
                                                </button>

                                                {/* Scrollable history */}
                                                {histOpen && (
                                                  <div className="max-h-[480px] overflow-y-auto space-y-1.5 pb-1 pr-1 -mr-1">
                                                    {petAppts.map(appt => {
                                                      const groomerNotes = (appt.notes_list ?? []).filter(n => !n.is_addon)
                                                      const hasCustomerReq = !!(appt.notes && appt.notes.trim())
                                                      return (
                                                        <div key={appt.id} className="rounded-xl bg-gray-50 hover:bg-gray-100 transition-colors overflow-hidden">
                                                          <div className="flex items-center justify-between gap-2 py-1.5 px-3">
                                                            <div className="min-w-0">
                                                              <p className="text-sm font-medium text-gray-700">{serviceMap[appt.service]??appt.service}</p>
                                                              <p className="text-xs text-gray-400">{formatDateY(appt.appointment_date)} · {appt.appointment_time}
                                                                {appt.assigned_groomer && <span className="ml-1">· ✂️ {firstName(appt.assigned_groomer)}</span>}
                                                                {false && appt.assigned_bather && <span className="ml-1">· 🛁 {firstName(appt.assigned_bather)}</span>}
                                                              </p>
                                                            </div>
                                                            <div className="flex items-center gap-2 flex-shrink-0">
                                                              {appt.payment_amount
                                                                ? <>
                                                                    <span className="text-xs font-semibold text-green-700 bg-green-50 border border-green-100 px-2 py-0.5 rounded-full">💵 ${appt.payment_amount}</span>
                                                                    <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-100 px-2 py-0.5 rounded-full whitespace-nowrap">小費 {parseFloat(appt.tip_amount || '') > 0 ? fmtMoney(parseFloat(appt.tip_amount || '')) : '$0'}</span>
                                                                  </>
                                                                : <span className="text-xs text-gray-300 italic">unpaid</span>
                                                              }
                                                              <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${STATUS_COLORS[appt.status]??'bg-gray-100 text-gray-500'}`}>
                                                                {appt.status}
                                                              </span>
                                                            </div>
                                                          </div>
                                                          {(hasCustomerReq || groomerNotes.length > 0 || appt.health_check || appt.grooming_quality) && (
                                                            <div className="px-3 pb-2 space-y-1.5">
                                                              {hasCustomerReq && (
                                                                <div className="bg-amber-50/80 border border-amber-100 rounded-lg px-2.5 py-1.5">
                                                                  <p className="text-[10px] font-bold uppercase tracking-wide text-amber-600 mb-0.5">📋 Customer Request</p>
                                                                  <p className="text-xs text-gray-700 leading-snug whitespace-pre-wrap">{appt.notes}</p>
                                                                  {(appt.notes_english || appt.notes_chinese) && (
                                                                    <div className="mt-1 space-y-0.5">
                                                                      {appt.notes_english && <p className="text-[11px] text-gray-500"><span className="opacity-60">🇺🇸</span> {appt.notes_english}</p>}
                                                                      {appt.notes_chinese && <p className="text-[11px] text-gray-500"><span className="opacity-60">🇹🇼</span> {appt.notes_chinese}</p>}
                                                                    </div>
                                                                  )}
                                                                </div>
                                                              )}
                                                              {groomerNotes.length > 0 && (
                                                                <div className="bg-violet-50/60 border border-violet-100 rounded-lg px-2.5 py-1.5">
                                                                  <p className="text-[10px] font-bold uppercase tracking-wide text-violet-600 mb-1">💬 Groomer Notes 美容師備註 ({groomerNotes.length})</p>
                                                                  <div className="space-y-1.5">
                                                                    {groomerNotes.map(n => (
                                                                      <div key={n.id} className="border-l-2 border-violet-200 pl-2">
                                                                        <p className="text-[10px] text-gray-400 font-medium">
                                                                          {n.author} · {new Date(n.created_at).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:SALON_TZ})} {new Date(n.created_at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:SALON_TZ})}
                                                                        </p>
                                                                        <p className="text-xs text-gray-700 leading-snug whitespace-pre-wrap">{n.text}</p>
                                                                        {(n.notes_english || n.notes_chinese) && (
                                                                          <div className="mt-0.5 space-y-0.5">
                                                                            {n.notes_english && <p className="text-[11px] text-gray-500"><span className="opacity-60">🇺🇸</span> {n.notes_english}</p>}
                                                                            {n.notes_chinese && <p className="text-[11px] text-gray-500"><span className="opacity-60">🇹🇼</span> {n.notes_chinese}</p>}
                                                                          </div>
                                                                        )}
                                                                      </div>
                                                                    ))}
                                                                  </div>
                                                                </div>
                                                              )}
                                                              {/* Health Check */}
                                                              {appt.health_check && (() => {
                                                                const hc = appt.health_check as any
                                                                const HC_SECTIONS = [
                                                                  { key: 'eyes',  emoji: '👁️', label: 'Eyes' },
                                                                  { key: 'ears',  emoji: '👂', label: 'Ears' },
                                                                  { key: 'nose',  emoji: '👃', label: 'Nose' },
                                                                  { key: 'mouth', emoji: '😬', label: 'Mouth' },
                                                                  { key: 'paws',  emoji: '🐾', label: 'Paws' },
                                                                  { key: 'skin',  emoji: '🧴', label: 'Skin' },
                                                                ]
                                                                const isNew = HC_SECTIONS.some(s => Array.isArray(hc[s.key]))
                                                                const cleared: string[] = Array.isArray(hc.cleared_sections) ? hc.cleared_sections : []
                                                                const totalIssues = HC_SECTIONS.reduce((sum, s) => {
                                                                  const v = hc[s.key]
                                                                  return sum + (isNew ? (Array.isArray(v) ? v.length : 0) : (v === false ? 1 : 0))
                                                                }, 0)
                                                                const allNormal = isNew ? (cleared.length === 6 && totalIssues === 0) : HC_SECTIONS.every(s => hc[s.key] === true)
                                                                const issuesSections = HC_SECTIONS.filter(s => {
                                                                  const v = hc[s.key]
                                                                  return isNew ? (Array.isArray(v) && v.length > 0) : v === false
                                                                })
                                                                return (
                                                                  <div className="bg-sky-50/70 border border-sky-100 rounded-lg px-2.5 py-1.5">
                                                                    <p className="text-[10px] font-bold uppercase tracking-wide text-sky-600 mb-1">🩺 Health Check</p>
                                                                    {allNormal ? (
                                                                      <p className="text-xs text-green-600 font-medium">✅ All Normal — 一切正常</p>
                                                                    ) : (
                                                                      <div className="space-y-1">
                                                                        {issuesSections.map(s => {
                                                                          const v = hc[s.key]
                                                                          const issues: string[] = isNew ? (Array.isArray(v) ? v : []) : [s.label]
                                                                          return (
                                                                            <div key={s.key}>
                                                                              <span className="text-xs font-semibold text-rose-600">{s.emoji} {s.label}: </span>
                                                                              <span className="text-xs text-rose-500">{issues.map(i => i.replace(/_/g,' ')).join(', ')}</span>
                                                                            </div>
                                                                          )
                                                                        })}
                                                                        {issuesSections.length === 0 && <p className="text-xs text-gray-400">Completed</p>}
                                                                      </div>
                                                                    )}
                                                                    {hc.groomer_notes_english && (
                                                                      <p className="text-[11px] text-gray-500 mt-1 border-t border-sky-100 pt-1">🏥 {hc.groomer_notes_english}</p>
                                                                    )}
                                                                  </div>
                                                                )
                                                              })()}
                                                              {/* Quality Check */}
                                                              {appt.grooming_quality && (() => {
                                                                const q = appt.grooming_quality as any
                                                                const QC_ITEMS = [
                                                                  { key: 'nails_trimmed', old: 'nails_trimmed', emoji: '✂️', label: 'Nails' },
                                                                  { key: 'ears_cleaned',  old: 'ears_cleaned',  emoji: '👂', label: 'Ears' },
                                                                  { key: 'tangles_free',  old: 'coat_brushed',  emoji: '🪮', label: 'Tangles' },
                                                                  { key: 'sanitary_trim', old: 'bath_completed',emoji: '🧼', label: 'Sanitary' },
                                                                  { key: 'paw_pad_trim',  old: 'paw_pads_cleared',emoji:'🐾',label: 'Paw Pad' },
                                                                  { key: 'perfume_spray', old: 'styling_finished',emoji:'🌸',label: 'Perfume' },
                                                                ]
                                                                const done = QC_ITEMS.filter(i => q[i.key] || q[i.old])
                                                                const allDone = done.length === QC_ITEMS.length
                                                                return (
                                                                  <div className="bg-emerald-50/70 border border-emerald-100 rounded-lg px-2.5 py-1.5">
                                                                    <div className="flex items-center justify-between mb-1">
                                                                      <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-600">🎯 Quality Check</p>
                                                                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${allDone ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>{done.length}/{QC_ITEMS.length}</span>
                                                                    </div>
                                                                    {allDone ? (
                                                                      <p className="text-xs text-emerald-600 font-medium">✅ All Done</p>
                                                                    ) : (
                                                                      <p className="text-xs text-gray-600">{done.map(i => `${i.emoji} ${i.label}`).join(' · ') || '—'}</p>
                                                                    )}
                                                                    {q.groomer_diary && (
                                                                      <p className="text-[11px] text-purple-600 mt-1 border-t border-emerald-100 pt-1">📓 {q.groomer_diary}</p>
                                                                    )}
                                                                    {q.customer_note_english && (
                                                                      <p className="text-[11px] text-gray-500 mt-1">💌 {q.customer_note_english}</p>
                                                                    )}
                                                                  </div>
                                                                )
                                                              })()}
                                                            </div>
                                                          )}
                                                        </div>
                                                      )
                                                    })}
                                                  </div>
                                                )}
                                              </>
                                            )
                                          })()}
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>

                              </div>

                              {/* Delete client */}
                              <div className="mt-4 pt-3 border-t border-gray-200 flex justify-end">
                                {confirmDeleteClient === client.phone ? (
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-red-600 font-medium">Delete this client and all their data?</span>
                                    <button onClick={() => handleDeleteClient(client.phone)} disabled={deletingClient === client.phone}
                                      className="text-xs px-3 py-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50">
                                      {deletingClient === client.phone ? 'Deleting…' : 'Yes, Delete'}
                                    </button>
                                    <button onClick={() => setConfirmDeleteClient(null)}
                                      className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50">Cancel</button>
                                  </div>
                                ) : (
                                  <button onClick={() => setConfirmDeleteClient(client.phone)}
                                    className="text-xs px-3 py-1.5 rounded-lg border border-red-200 text-red-500 hover:bg-red-50">🗑 Delete Client</button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                </div>
              )}
            </div>
          )}

          {/* NOT OPTED IN (SMS) */}
          {tab === 'recall' && (
            <RecallList clients={clients} loading={clientsLoading} ready={recallReady} serviceName={id => serviceMap[id] ?? id}
              onSavePet={savePetSettings} onSaveLang={(phone, sms_language) => saveClientRecall(phone, { sms_language })} onSaveAuto={(phone, on) => saveClientRecall(phone, { recall_sms_enabled: on })}
              onOpenClient={openPetProfile} />
          )}

          {tab === 'not_opted_in' && (() => {
            // 0000000000 = shared placeholder client for anonymous Nail Trim / Top Dog walk-ins (has no phone to text)
            const notOptedIn = clients.filter(c => !c.sms_consent && c.phone !== '0000000000')
            const q = notOptedInSearch.toLowerCase().trim()
            const filtered = q
              ? notOptedIn.filter(c =>
                  c.name.toLowerCase().includes(q) ||
                  c.phone.includes(notOptedInSearch) ||
                  c.pets.some(p => p.name.toLowerCase().includes(q))
                )
              : notOptedIn
            return (
              <div>
                <div className="mb-4">
                  <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">🔕 Not Opted In to SMS</h2>
                  <p className="text-sm text-gray-400 mt-0.5">These clients won&apos;t receive appointment confirmation, reminder, or ready-for-pickup texts until they opt in.</p>
                </div>

                <div className="flex items-center gap-4 mb-5">
                  <div className="relative flex-1 max-w-sm">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">🔍</span>
                    <input type="text" placeholder="Search by name, pet, or phone..."
                      value={notOptedInSearch} onChange={e => setNotOptedInSearch(e.target.value)}
                      className="w-full border border-gray-200 rounded-xl pl-9 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white shadow-sm" />
                  </div>
                  <span className="text-sm text-gray-400 font-medium">{filtered.length} of {notOptedIn.length} not opted in</span>
                </div>

                {clientsLoading && <p className="text-gray-400 text-sm">Loading...</p>}

                {!clientsLoading && filtered.length === 0 && (
                  <p className="text-gray-400 text-sm">
                    {notOptedIn.length === 0 ? 'Everyone is opted in. 🎉' : 'No matches.'}
                  </p>
                )}

                {!clientsLoading && filtered.length > 0 && (
                  <div className="space-y-2">
                    {filtered
                      .slice()
                      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                      .map(client => (
                        <div key={client.phone} className="bg-white rounded-2xl border border-gray-200 border-l-4 border-l-amber-400 shadow-sm px-5 py-4 flex items-center gap-4 flex-wrap">
                          <div className="flex-1 min-w-[160px]">
                            <p className="font-bold text-gray-800 text-base leading-tight">{client.name || <span className="text-gray-400 italic">No name</span>}</p>
                            <p className="text-sm text-gray-400 mt-0.5">
                              <span>{client.phone}</span>
                              {client.email && <span className="ml-3 text-gray-400">{client.email}</span>}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0 flex-wrap" title={client.pets.map(p => p.name).join(', ')}>
                            {client.pets.slice(0, 3).map(p => (
                              <span key={p.id} className="text-sm text-gray-700 font-medium">🐶 {p.name}</span>
                            ))}
                            {client.pets.length > 3 && (
                              <span className="text-xs text-gray-400">+{client.pets.length - 3}</span>
                            )}
                          </div>
                          <div className="text-center flex-shrink-0 text-sm text-gray-400">
                            <p className="font-semibold text-gray-700 text-base">{client.appointments.length}</p>
                            <p className="text-xs">appts</p>
                          </div>
                          <button
                            onClick={() => grantSmsConsent(client.phone)}
                            disabled={smsConsentSaving}
                            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-sky-600 text-white disabled:opacity-50 hover:bg-sky-700 flex-shrink-0"
                            title="Use only after the client has verbally confirmed they want to receive SMS notifications"
                          >
                            {smsConsentSaving ? 'Saving…' : 'Mark opted-in'}
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )
          })()}

          {/* ── VACCINE RECORDS ───────────────────────────────────────── */}
          {tab === 'vaccines' && (
            <div>
              {/* Header + filter */}
              <div className="flex flex-wrap items-center gap-2 mb-5">
                {/* Status toggle */}
                <div className="flex gap-1 bg-gray-100 rounded-xl p-1">
                  <button onClick={() => { setVaccineShowAll(false); fetchVaccineRecords(false) }}
                    className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${!vaccineShowAll ? 'bg-white text-sky-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
                    ⏳ Pending
                    {vaccineRecords.filter(r => !r.verified).length > 0 && (
                      <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full font-bold ${!vaccineShowAll ? 'bg-sky-100 text-sky-600' : 'bg-gray-200 text-gray-500'}`}>
                        {vaccineRecords.filter(r => !r.verified).length}
                      </span>
                    )}
                  </button>
                  <button onClick={() => { setVaccineShowAll(true); fetchVaccineRecords(true) }}
                    className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${vaccineShowAll ? 'bg-white text-sky-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
                    📋 All
                    {vaccineRecords.length > 0 && (
                      <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full font-bold ${vaccineShowAll ? 'bg-sky-100 text-sky-600' : 'bg-gray-200 text-gray-500'}`}>
                        {vaccineRecords.length}
                      </span>
                    )}
                  </button>
                </div>

                {/* Divider */}
                <div className="w-px h-6 bg-gray-200" />

                {/* Method filter (no redundant "All" — deselect by clicking active) */}
                <div className="flex gap-1 bg-gray-100 rounded-xl p-1">
                  {([
                    { key: 'uploaded', label: '📎 Uploaded' },
                    { key: 'email',    label: '📧 Email' },
                    { key: 'text',     label: '📱 Text' },
                  ] as const).map(f => {
                    const base = vaccineShowAll ? vaccineRecords : vaccineRecords.filter(r => !r.verified)
                    const count = base.filter(r =>
                      f.key === 'uploaded' ? !!r.file_url :
                      f.key === 'email' ? (r.is_email_only && !r.file_url) :
                      false
                    ).length
                    return (
                      <button key={f.key}
                        onClick={() => setVaccineFilter(vaccineFilter === f.key ? 'all' : f.key)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${vaccineFilter===f.key ? 'bg-white text-sky-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
                        {f.label}
                        {count > 0 && <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${vaccineFilter===f.key ? 'bg-sky-100 text-sky-600' : 'bg-gray-200 text-gray-500'}`}>{count}</span>}
                      </button>
                    )
                  })}
                </div>

                <button onClick={() => fetchVaccineRecords()}
                  className="ml-auto text-sm px-3 py-1.5 rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50">
                  ↻ Refresh
                </button>
              </div>

              {vaccineLoading && <p className="text-gray-400 text-sm">Loading…</p>}

              {!vaccineLoading && vaccineError && (
                <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center">
                  <div className="text-3xl mb-2">⚠️</div>
                  <p className="font-semibold text-red-700 mb-1">Could not load vaccine records</p>
                  <p className="text-xs text-red-500 font-mono">{vaccineError}</p>
                  <button onClick={() => fetchVaccineRecords()} className="mt-3 text-sm px-4 py-1.5 bg-red-100 text-red-700 rounded-lg hover:bg-red-200">Try again</button>
                </div>
              )}

              {!vaccineLoading && !vaccineError && vaccineRecords.length === 0 && (
                <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                  <div className="text-5xl mb-3">{vaccineShowAll ? '📋' : '✅'}</div>
                  <h2 className="font-bold text-gray-800 text-lg mb-1">{vaccineShowAll ? 'No records yet' : 'All caught up!'}</h2>
                  <p className="text-gray-400 text-sm">{vaccineShowAll ? 'No vaccination records have been submitted.' : 'No pending vaccine records to review.'}</p>
                </div>
              )}

              {!vaccineLoading && !vaccineError && vaccineRecords.length > 0 && (() => {
                const base = vaccineShowAll ? vaccineRecords : vaccineRecords.filter(r => !r.verified)
                const filtered = base.filter(r => {
                  if (vaccineFilter === 'all') return true
                  if (vaccineFilter === 'uploaded') return !!r.file_url
                  if (vaccineFilter === 'email') return r.is_email_only && !r.file_url
                  if (vaccineFilter === 'text') return false
                  return true
                })
                return (
                  <div className="space-y-3">
                    {filtered.length === 0
                      ? <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center text-sm text-gray-400">No records match this filter.</div>
                      : filtered.map(rec => {
                          const pet = rec.pets
                          const client = pet?.clients
                          const isUploaded = !!rec.file_url
                          const isApproving = approvingId === rec.id
                          const isExpired = pet?.vaccine_expiry && new Date(pet.vaccine_expiry + 'T12:00:00') < new Date()
                          return (
                            <div key={rec.id} className={`bg-white rounded-2xl border overflow-hidden ${rec.verified ? 'border-gray-100' : 'border-gray-200'}`}>
                              {/* Card header */}
                              <div className={`px-5 py-2.5 flex items-center justify-between ${rec.verified ? 'bg-emerald-50 border-b border-emerald-100' : 'bg-gray-50 border-b border-gray-100'}`}>
                                <div className="flex items-center gap-2">
                                  <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                                    rec.verified ? 'bg-emerald-100 text-emerald-700' :
                                    pet?.vaccine_status==='email_sent' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-50 text-red-600'
                                  }`}>
                                    {rec.verified ? '✓ Verified' : pet?.vaccine_status==='email_sent' ? 'Pending Email' : 'Pending'}
                                  </span>
                                  {isExpired && <span className="text-xs bg-red-100 text-red-600 font-semibold px-2 py-0.5 rounded-full">⚠️ Expired</span>}
                                </div>
                                <span className="text-xs text-gray-400">
                                  Submitted {new Date(rec.submitted_at).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:SALON_TZ})} · {new Date(rec.submitted_at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:SALON_TZ})}
                                </span>
                              </div>

                              {/* Card body */}
                              <div className="px-5 py-4 flex items-start gap-6">
                                {/* Pet + owner */}
                                <div className="flex items-center gap-3 min-w-0 w-52 flex-shrink-0">
                                  {pet?.photo_url
                                    ? <img src={pet.photo_url} className="w-12 h-12 rounded-full object-cover border-2 border-gray-100 flex-shrink-0" alt={pet.name} />
                                    : <div className="w-12 h-12 rounded-full bg-sky-100 flex items-center justify-center text-2xl flex-shrink-0">🐶</div>}
                                  <div className="min-w-0">
                                    <p className="font-bold text-gray-800">{pet?.name ?? '—'}</p>
                                    {pet?.breed && <p className="text-xs text-gray-400 truncate">{pet.breed}</p>}
                                    <p className="text-xs text-gray-500 mt-0.5 truncate">{client?.name}</p>
                                    <p className="text-xs text-gray-400 truncate">{client?.phone}</p>
                                  </div>
                                </div>

                                {/* Method */}
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">Vaccine Record</p>
                                  {isUploaded ? (
                                    <div className="flex flex-col gap-1">
                                      <span className="text-xs bg-sky-50 text-sky-700 border border-sky-100 px-2.5 py-1 rounded-lg font-medium w-fit">📎 File Uploaded</span>
                                      {rec.signedUrl && (
                                        <a href={rec.signedUrl} target="_blank" rel="noopener noreferrer"
                                          className="text-xs text-sky-600 hover:underline font-medium">View document →</a>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="flex flex-col gap-1">
                                      <span className="text-xs bg-amber-50 text-amber-700 border border-amber-100 px-2.5 py-1 rounded-lg font-medium w-fit">📧 Sent via Email</span>
                                      <p className="text-xs text-gray-400">Check: kokonipets@gmail.com</p>
                                    </div>
                                  )}
                                </div>

                                {/* Expiry date */}
                                <div className="flex-shrink-0 w-40">
                                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">Vaccine Expiry</p>
                                  <input
                                    type="date"
                                    value={pet?.id ? (rowExpiryValues[pet.id] ?? pet.vaccine_expiry ?? '') : ''}
                                    onChange={e => {
                                      if (!pet?.id) return
                                      setRowExpiryValues(prev => ({ ...prev, [pet.id]: e.target.value }))
                                    }}
                                    onBlur={async e => {
                                      if (!pet?.id) return
                                      const val = e.target.value
                                      if (val !== (pet.vaccine_expiry || '')) {
                                        await saveVaccineExpiry(pet.id, val)
                                      }
                                    }}
                                    className={`text-sm border rounded-xl px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-sky-300 w-full ${
                                      isExpired ? 'border-red-300 text-red-600' : 'border-gray-200 text-gray-700'
                                    }`}
                                  />
                                </div>

                                {/* Action */}
                                <div className="flex-shrink-0 flex flex-col items-end justify-center self-center">
                                  {rec.verified ? (
                                    <div className="text-center">
                                      <div className="text-2xl mb-0.5">✅</div>
                                      <p className="text-xs text-emerald-600 font-semibold">Verified</p>
                                      {rec.verified_at && <p className="text-xs text-gray-400">{new Date(rec.verified_at).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</p>}
                                    </div>
                                  ) : (
                                    <button
                                      onClick={async () => {
                                        if (pet?.id) {
                                          const rowVal = rowExpiryValues[pet.id] ?? ''
                                          if (rowVal && rowVal !== (pet.vaccine_expiry || '')) {
                                            await saveVaccineExpiry(pet.id, rowVal)
                                          }
                                        }
                                        approveVaccineRecord(rec.id)
                                      }}
                                      disabled={isApproving}
                                      className="flex items-center gap-2 px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold rounded-xl disabled:opacity-50 transition-colors shadow-sm">
                                      {isApproving
                                        ? <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                                        : '✓'} {isApproving ? 'Saving…' : 'Mark Verified'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })}
                  </div>
                )
              })()}
            </div>
          )}

          {/* ── PAYROLL ───────────────────────────────────────────────────── */}
          {tab === 'payroll' && (
            <div className="space-y-6">
              <HourlyWeeklyPayroll findSaved={findHourlySaved} onConfirmPay={confirmHourlyPay} />
              {/* Filters */}
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                  <h2 className="text-lg font-bold text-gray-800">📅 Payroll Period</h2>
                  <div className="flex gap-2 flex-wrap">
                    <button
                      onClick={() => { const p = computePayrollPeriod('next'); setPayrollStartDate(p.start); setPayrollEndDate(p.end); setPayrollPayDate(p.pay) }}
                      className="px-3 py-1.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-700 text-xs font-semibold rounded-lg transition-colors"
                    >
                      Next Pay Period
                    </button>
                    <button
                      onClick={() => { const p = computePayrollPeriod('this'); setPayrollStartDate(p.start); setPayrollEndDate(p.end); setPayrollPayDate(p.pay) }}
                      className="px-3 py-1.5 bg-sky-100 hover:bg-sky-200 text-sky-700 text-xs font-semibold rounded-lg transition-colors"
                    >
                      This Pay Period
                    </button>
                    <button
                      onClick={() => { const p = computePayrollPeriod('last'); setPayrollStartDate(p.start); setPayrollEndDate(p.end); setPayrollPayDate(p.pay) }}
                      className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-lg transition-colors"
                    >
                      Last Pay Period
                    </button>
                    <button
                      onClick={() => { const p = computePayrollMonth('this'); setPayrollStartDate(p.start); setPayrollEndDate(p.end) }}
                      className="px-3 py-1.5 bg-violet-100 hover:bg-violet-200 text-violet-700 text-xs font-semibold rounded-lg transition-colors"
                    >
                      This Month 本月
                    </button>
                    <button
                      onClick={() => { const p = computePayrollMonth('last'); setPayrollStartDate(p.start); setPayrollEndDate(p.end) }}
                      className="px-3 py-1.5 bg-violet-50 hover:bg-violet-100 text-violet-700 text-xs font-semibold rounded-lg transition-colors"
                    >
                      Last Month 上月
                    </button>
                    <select
                      value={(() => { const m = payrollStartDate.match(/^(\d{4})-(\d{2})-01$/); if (!m) return ''; const last = new Date(Number(m[1]), Number(m[2]), 0).getDate(); return payrollEndDate === `${m[1]}-${m[2]}-${String(last).padStart(2, '0')}` ? `${m[1]}-${m[2]}` : '' })()}
                      onChange={e => { const v = e.target.value; if (!v) return; const [y, mo] = v.split('-').map(Number); const last = new Date(y, mo, 0).getDate(); setPayrollStartDate(`${v}-01`); setPayrollEndDate(`${v}-${String(last).padStart(2, '0')}`) }}
                      className="px-2 py-1.5 bg-violet-50 border border-violet-200 text-violet-700 text-xs font-semibold rounded-lg"
                    >
                      <option value="">Pick a month 選月份…</option>
                      {Array.from({ length: 24 }, (_, i) => { const n = salonNow(); const d = new Date(n.getFullYear(), n.getMonth() - i, 1); const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; return <option key={v} value={v}>{d.getFullYear()} 年 {d.getMonth() + 1} 月</option> })}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1">Start Date</label>
                    <input
                      type="date"
                      value={payrollStartDate}
                      onChange={e => setPayrollStartDate(e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1">End Date</label>
                    <input
                      type="date"
                      value={payrollEndDate}
                      onChange={e => {
                        const v = e.target.value
                        setPayrollEndDate(v)
                        // Keep the pay date in sync with the groomer's rule:
                        // the first Friday after the period ends.
                        if (v) {
                          const pay = new Date(v + 'T12:00:00')
                          do { pay.setDate(pay.getDate() + 1) } while (pay.getDay() !== 5)
                          setPayrollPayDate(`${pay.getFullYear()}-${String(pay.getMonth() + 1).padStart(2, '0')}-${String(pay.getDate()).padStart(2, '0')}`)
                        }
                      }}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1">Pay Date</label>
                    <input
                      type="date"
                      value={payrollPayDate}
                      onChange={e => setPayrollPayDate(e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1">Groomer</label>
                    <select
                      value={payrollSelectedGroomer}
                      onChange={e => setPayrollSelectedGroomer(e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white"
                    >
                      <option value="">All Groomers</option>
                      {staff.filter(s => s.role === 'groomer' || s.role === 'Groomer').map(s => (
                        <option key={s.id} value={s.name}>{s.name}</option>
                      ))}
                      {staff.filter(s => s.role !== 'groomer' && s.role !== 'Groomer' && s.role !== 'admin' && !((s as any).pay_type === 'hourly' && Number((s as any).hourly_rate) > 0)).map(s => (
                        <option key={s.id} value={s.name}>{s.name} ({s.role})</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button
                    onClick={generatePayrollReport}
                    disabled={actionLoading === 'payroll'}
                    className="px-4 py-2 bg-emerald-100 hover:bg-emerald-200 disabled:opacity-50 text-emerald-700 text-sm font-semibold rounded-lg transition-colors"
                  >
                    {actionLoading === 'payroll' ? '⏳ Generating…' : '🔄 Refresh'}
                  </button>
                  {payrollReportAt && actionLoading !== 'payroll' && (
                    <span className="self-center text-xs text-gray-400" title="PDFs always reload the latest numbers first">
                      Numbers as of {payrollReportAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                    </span>
                  )}
                  {payrollReport && (
                    <>
                      <button
                        onClick={exportPayrollCSV}
                        className="px-4 py-2 bg-blue-100 hover:bg-blue-200 text-blue-700 text-sm font-semibold rounded-lg transition-colors"
                      >
                        💾 CSV
                      </button>
                      <button
                        onClick={exportPayrollExcel}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition-colors"
                      >
                        ⬇️ Excel
                      </button>
                      <button
                        onClick={() => exportPayrollPDF()}
                        disabled={actionLoading === 'payroll-pdf'}
                        title="One branded PDF statement per groomer (zipped if multiple) — ready to email with payment"
                        className="px-4 py-2 bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
                      >
                        {actionLoading === 'payroll-pdf' ? '⏳ PDF…' : '📄 PDF (per groomer)'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* ── Report Output ── */}
              {payrollReport && (
                <>
                  {/* Section 2: Groomer Pay Summary */}
                  {payrollReport.groomers.length > 0 && (
                    <div className="bg-white rounded-2xl border border-gray-200 p-6">
                      {(() => {
                        const fdl = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                        const paidCount = payrollReport.groomers.filter(g => payrollSent.some(x => x.groomer_name === g.name && x.period_start === payrollStartDate && x.period_end === payrollEndDate)).length
                        const total = payrollReport.groomers.reduce((t, g) => t + g.commission + g.tipShare + (g.hourlyPay || 0), 0)
                        return (
                          <button onClick={() => setPayrollCurrentOpen(o => !o)} className="w-full flex items-center justify-between gap-3 text-left">
                            <div>
                              <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide">💰 Pay date</p>
                              <h2 className="text-xl font-bold text-gray-800">{payrollPayDate ? fmtPayDate(payrollPayDate) : 'Not set'}</h2>
                              <p className="text-xs text-gray-400 mt-0.5">Pay period {fdl(payrollStartDate)} – {fdl(payrollEndDate)} · {payrollReport.groomers.length} groomer{payrollReport.groomers.length === 1 ? '' : 's'}</p>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className={`text-xs font-semibold px-2 py-1 rounded-full ${paidCount === payrollReport.groomers.length ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                {paidCount === payrollReport.groomers.length ? '✓ All paid' : `${paidCount}/${payrollReport.groomers.length} paid`}
                              </span>
                              <span className="text-xl font-bold text-purple-700">${total.toFixed(2)}</span>
                              <span className="text-gray-400 text-sm">{payrollCurrentOpen ? '▲' : '▼'}</span>
                            </div>
                          </button>
                        )
                      })()}
                      {payrollCurrentOpen && (<>
                      <div className="space-y-4 mt-4">
                        {payrollReport.groomers.map(g => (
                          <div key={g.name} className="border border-gray-200 rounded-xl overflow-hidden">
                            <div className="bg-gray-50 px-4 py-3 flex items-center justify-between cursor-pointer select-none" onClick={() => setPayDateOpen(o => ({ ...o, [`grm:${g.name}`]: !o[`grm:${g.name}`] }))}>
                              <div>
                                <span className="text-gray-400 text-xs mr-2">{payDateOpen[`grm:${g.name}`] ? '▲' : '▼'}</span>
                                <span className="font-bold text-gray-800">{g.name}</span>
                                <span className="text-xs text-gray-500 ml-2">{g.hourlyPay != null ? `${(g.hours || 0).toFixed(2)} hrs` : `${g.appts} appointment${g.appts !== 1 ? 's' : ''}`}</span>
                              </div>
                              <div className="flex items-center gap-4">
                                {(() => {
                                  const sent = payrollSent.find(x => x.groomer_name === g.name && x.period_start === payrollStartDate && x.period_end === payrollEndDate)
                                  const busy = payrollSendBusy === g.name
                                  return (
                                    <div className="text-right">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation() // don't toggle the detail dropdown
                                          if (payrollSendBusy || actionLoading === 'payroll-pdf') return // one at a time, without greying out the others
                                          if (sent && !confirm(`${g.name} was already confirmed and paid for this period. Send again and replace the statement?`)) return
                                          exportPayrollPDF(g.name)
                                        }}
                                        disabled={busy}
                                        className={`text-xs font-semibold px-3 py-1.5 rounded-lg disabled:opacity-50 ${sent ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-purple-600 text-white hover:bg-purple-700'}`}>
                                        {busy ? '⏳ Sending…' : sent ? '✓ Paid · Resend' : '✓ Confirm & Pay'}
                                      </button>
                                      {sent && <p className="text-[11px] text-gray-400 mt-1">Paid {new Date(sent.sent_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{sent.sent_by ? ` · ${sent.sent_by}` : ''}</p>}
                                      {sent && Math.abs(Number(sent.total_pay) - (g.commission + g.tipShare + (g.hourlyPay || 0))) > 0.005 && (
                                        <p className="text-[11px] font-semibold text-rose-600 mt-0.5" title="An appointment, tip or assist in this period was edited after the statement was sent. Resend to send the corrected PDF.">
                                          ⚠️ Changed since paid (sent ${Number(sent.total_pay).toFixed(2)}) — Resend
                                        </p>
                                      )}
                                    </div>
                                  )
                                })()}
                                <div className="text-right">
                                  <p className="text-xs text-gray-400">Total pay</p>
                                  <p className="text-lg font-bold text-purple-700">${(g.commission + g.tipShare + (g.hourlyPay || 0)).toFixed(2)}</p>
                                </div>
                              </div>
                            </div>
                            {payDateOpen[`grm:${g.name}`] && (<>
                            {g.hourlyPay != null && (
                              <div className="px-4 py-3">
                                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Hourly Pay 時薪</p>
                                <p className="text-2xl font-bold text-sky-700">${(g.hourlyPay || 0).toFixed(2)}</p>
                                <p className="text-xs text-gray-400 mt-0.5">{(g.hours || 0).toFixed(2)} hrs × ${(g.hourlyRate || 0).toFixed(2)}/hr (time clock)</p>
                                {(g.hourlyDays || []).length > 0 && (
                                  <table className="w-full text-xs mt-3">
                                    <thead><tr className="border-b border-gray-200 text-gray-500"><th className="text-left font-semibold pb-1.5">Date</th><th className="text-right font-semibold pb-1.5">Hours</th><th className="text-right font-semibold pb-1.5">Pay</th></tr></thead>
                                    <tbody className="divide-y divide-gray-100">
                                      {(g.hourlyDays || []).map(d => (
                                        <tr key={d.date}><td className="py-1.5">{new Date(d.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</td><td className="py-1.5 text-right">{(d.minutes / 60).toFixed(2)}</td><td className="py-1.5 text-right">${(d.minutes / 60 * (g.hourlyRate || 0)).toFixed(2)}</td></tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )}
                              </div>
                            )}
                            <div className={`px-4 py-3 grid grid-cols-2 gap-4 ${g.hourlyPay != null && g.commission + g.tipShare === 0 ? 'hidden' : ''}`}>
                              <div>
                                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Commission</p>
                                <p className="text-2xl font-bold text-sky-700">${g.commission.toFixed(2)}</p>
                                <p className="text-xs text-gray-400 mt-0.5">{g.rateSegments && rateChangeLabel(g.rateSegments, 'commission') ? g.rateSegments.map(sg => <span key={sg.from} className="block">{shortMD(sg.from)}–{shortMD(sg.to)}: ${sg.revenue.toFixed(2)} × {sg.commission}% = ${sg.commissionEarned.toFixed(2)}</span>) : <>${g.revenue.toFixed(2)} revenue × {g.commRate}%</>}</p>
                              </div>
                              <div>
                                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Tip Share</p>
                                <p className="text-2xl font-bold text-emerald-700">${g.tipShare.toFixed(2)}</p>
                                <p className="text-xs text-gray-400 mt-0.5">{g.rateSegments && rateChangeLabel(g.rateSegments, 'tip') ? g.rateSegments.map(sg => <span key={sg.from} className="block">{shortMD(sg.from)}–{shortMD(sg.to)}: ${sg.tips.toFixed(2)} × {sg.tip}% = ${sg.tipEarned.toFixed(2)}</span>) : <>${g.tips.toFixed(2)} collected × {g.tipRate}%</>}</p>
                              </div>
                            </div>
                            {(() => {
                              const its = payrollReport.itemsByGroomer?.[g.name] || []
                              if (its.length === 0) return null
                              const fdShort = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
                              const m = (n: number) => `$${(n || 0).toFixed(2)}`
                              return (
                                <div className="px-4 pb-3 border-t border-gray-100 pt-3 overflow-x-auto">
                                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">📋 Appointment detail</p>
                                  <table className="w-full text-xs">
                                    <thead>
                                      <tr className="border-b border-gray-200 text-gray-500">
                                        <th className="text-left font-semibold pb-1.5 pr-2">Date</th>
                                        <th className="text-left font-semibold pb-1.5 pr-2">Dog</th>
                                        <th className="text-left font-semibold pb-1.5 pr-2">Service</th>
                                        <th className="text-right font-semibold pb-1.5 px-2">Amount</th>
                                        <th className="text-right font-semibold text-sky-600 pb-1.5 px-2">Comm.</th>
                                        <th className="text-right font-semibold text-emerald-600 pb-1.5 pl-2">Tip</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                      {its.map((it, i) => (
                                        <tr key={i} className={!it.paid ? 'text-gray-400' : ''}>
                                          <td className="py-1.5 pr-2 whitespace-nowrap">{i === 0 || its[i - 1].date !== it.date ? fdShort(it.date) : ''}</td>
                                          <td className="py-1.5 pr-2">
                                            <span className="font-semibold text-gray-800">{it.dog}</span>
                                            {it.breed && <span className="text-gray-400"> · {it.breed}</span>}
                                          </td>
                                          <td className="py-1.5 pr-2">{it.service}{!it.paid && <span className="text-amber-500"> (unpaid)</span>}</td>
                                          <td className="py-1.5 px-2 text-right">{m(it.amount)}</td>
                                          <td className="py-1.5 px-2 text-right text-sky-700 font-semibold">{m(it.commission)}</td>
                                          <td className="py-1.5 pl-2 text-right text-emerald-700 font-semibold">{m(it.tip)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                    <tfoot>
                                      <tr className="border-t-2 border-gray-300 bg-gray-50 font-bold text-gray-800">
                                        <td className="py-2 pr-2">Subtotal</td>
                                        <td className="py-2 pr-2" colSpan={2}>{its.filter(x => x.service !== 'Assist').length} appointments</td>
                                        <td className="py-2 px-2 text-right">{m(its.reduce((t, x) => t + x.amount, 0))}</td>
                                        <td className="py-2 px-2 text-right text-sky-700">{m(its.reduce((t, x) => t + x.commission, 0))}</td>
                                        <td className="py-2 pl-2 text-right text-emerald-700">{m(its.reduce((t, x) => t + x.tip, 0))}</td>
                                      </tr>
                                    </tfoot>
                                  </table>
                                </div>
                              )
                            })()}
                            {(payrollReport.assistByGroomer?.[g.name]?.length ?? 0) > 0 && (
                              <div className="px-4 pb-3 border-t border-gray-100 pt-3">
                                <p className="text-xs font-semibold text-amber-600 uppercase tracking-wide mb-1">🤝 Assist</p>
                                <div className="space-y-1">
                                  {payrollReport.assistByGroomer![g.name].map((l, i) => (
                                    <div key={i} className="flex justify-between text-xs text-gray-600">
                                      <span>{l.date} · {l.pet} · {l.kind === 'by' ? `Assist by ${l.other}` : `Assist for ${l.other}`}</span>
                                      <span className={`font-semibold ${l.kind === 'by' ? 'text-red-500' : 'text-emerald-600'}`}>{l.kind === 'by' ? '−' : '+'}${l.amount.toFixed(2)}</span>
                                    </div>
                                  ))}
                                </div>
                                <p className="text-[11px] text-gray-400 mt-1">Already included in the totals above.</p>
                              </div>
                            )}
                            </>)}
                          </div>
                        ))}
                      </div>
                      {payrollReport.groomers.length > 1 && (
                        <div className="mt-4 p-4 bg-purple-50 border border-purple-200 rounded-xl flex items-center justify-between">
                          <span className="text-sm font-bold text-purple-800">Total Payroll for Period</span>
                          <span className="text-2xl font-bold text-purple-700">
                            ${payrollReport.groomers.reduce((s, g) => s + g.commission + g.tipShare + (g.hourlyPay || 0), 0).toFixed(2)}
                          </span>
                        </div>
                      )}
                      </>)}
                    </div>
                  )}
                </>
              )}

              {/* Sent payrolls (groomers + hourly staff) — search, filter, yearly totals, Excel */}
              <PayrollHistory
                rows={payrollSent.map(r => ({ key: r.id, name: r.groomer_name, period_start: r.period_start, period_end: r.period_end, pay_date: r.pay_date, total: Number(r.total_pay) || 0, summary: r.summary, sent_by: r.sent_by, sent_at: r.sent_at }))}
                onView={r => openSentStatement(r.key)}
                onUnsend={r => unsendStatement(r.key, r.name)}
                fmtPayDate={fmtPayDate}
                storeName="Kokoni"
              />

              {/* Staff commission rates reference */}
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <p className="text-sm font-semibold text-gray-700 mb-3">👥 Staff Rates</p>
                {staff.length === 0 ? (
                  <p className="text-sm text-gray-500">No staff members. Add staff in Settings.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {staff.map(member => (
                      <div key={member.id} className="bg-gray-50 p-3 rounded-lg">
                        <p className="text-sm font-semibold text-gray-800">{member.name}</p>
                        <p className="text-xs text-gray-500 capitalize">{member.role}</p>
                        <div className="mt-1 text-xs text-gray-600 space-y-0.5">
                          <div>Commission: <span className="font-semibold text-sky-700">{member.commission_percent}%</span></div>
                          <div>Tip share: <span className="font-semibold text-emerald-700">{member.tip_percent}%</span></div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── WAITLIST ──────────────────────────────────────────────────── */}
          {tab === 'waitlist' && (
            <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
              <div className="text-5xl mb-3">⏳</div>
              <h2 className="font-bold text-gray-800 text-lg mb-2">Waitlist</h2>
              <p className="text-gray-400 text-sm">Clients who requested dates that were fully booked will appear here.</p>
              <p className="text-gray-300 text-xs mt-2">Coming soon — needs a waitlist database table</p>
            </div>
          )}

          {/* ── CASHIER ───────────────────────────────────────────────────── */}
          {tab === 'cashier' && (() => {
            const now = salonNow(); if (now.getHours() < 4) now.setDate(now.getDate() - 1) // salon (LA) time
            const todayStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`
            const weekAgo = new Date(now); weekAgo.setDate(now.getDate() - 6)
            const weekAgoStr = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth()+1).padStart(2,'0')}-${String(weekAgo.getDate()).padStart(2,'0')}`
            const monthStart = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`

            const cashierAppts = reportsAppts.filter(a => {
              if (a.status === 'cancelled') return false
              if (cashierRange === 'today') return a.appointment_date === todayStr
              if (cashierRange === 'week') return a.appointment_date >= weekAgoStr
              if (cashierRange === 'custom') return !!cashierCustomDate && a.appointment_date === cashierCustomDate
              return a.appointment_date >= monthStart
            }).sort((a, b) => parseApptTime(a.appointment_date, a.appointment_time).getTime() - parseApptTime(b.appointment_date, b.appointment_time).getTime())

            // Only count an appointment as "unpaid" once the client has actually
            // checked in — otherwise every appointment still scheduled later today
            // (or this week/month) shows up as "unpaid" before it's even happened.
            const unpaid = cashierAppts.filter(a => a.payment_status !== 'paid' && !!a.checked_in_at)
            const paid = cashierAppts.filter(a => a.payment_status === 'paid')
            const totalPaid = paid.reduce((s, a) => s + parseFloat(a.payment_amount || '0'), 0)
            const totalTips = paid.reduce((s, a) => s + parseFloat(a.tip_amount || '0'), 0)
            const totalUnpaid = unpaid.length
            const methodLabels: Record<string, string> = { cash: '💵 Cash', card: '💳 Card', zelle: '🔵 Zelle', venmo: '📱 Venmo', check: '📝 Check' }
            const methodBreakdown = (['cash', 'card', 'zelle', 'venmo'] as const).map(m => ({
              key: m,
              label: methodLabels[m],
              amount: paid.filter(a => a.payment_method === m).reduce((s, a) => s + parseFloat(a.payment_amount || '0'), 0),
              // Tips are credited to the method they were actually paid with: an extra tip (e.g. $20 cash on a card visit) goes to its own method
              tips: paid.reduce((s, a) => {
                const T = parseFloat(a.tip_amount || '0')
                const E = Math.min(T, parseFloat(a.extra_tip_amount || '0') || 0)
                const mainM = (a as { tip_method?: string | null }).tip_method || a.payment_method
                const extraM = a.extra_tip_method || 'cash'
                return s + (mainM === m ? T - E : 0) + (E > 0 && extraM === m ? E : 0)
              }, 0),
              count: paid.filter(a => a.payment_method === m).length,
              color: m === 'cash' ? 'border-green-200 bg-green-50 text-green-700' : m === 'card' ? 'border-sky-200 bg-sky-50 text-sky-700' : m === 'zelle' ? 'border-purple-200 bg-purple-50 text-purple-700' : 'border-blue-200 bg-blue-50 text-blue-700',
            }))

            // Total tip = main tip + extra tip (stored as tip_amount); extra is also stored on its own.
            const extraTipStr = () => { const e = parseFloat(cashierExtraTip) || 0; return e > 0 ? e.toFixed(2) : null }
            const totalTipStr = () => { const t = (parseFloat(cashierTip) || 0) + (parseFloat(cashierExtraTip) || 0); return t > 0 ? t.toFixed(2) : '0' }

            const savePayment = async (appt: Appointment, method: string) => {
              if (!cashierAmount) return
              setCashierSavingId(appt.id)
              try {
                const res = await fetch(`/api/admin/appointments/${appt.id}`, {
                  method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'record-payment', payment_amount: cashierAmount, tip_amount: totalTipStr(), extra_tip_amount: extraTipStr(), extra_tip_method: cashierExtraMethod, ...(extraTipStr() ? { tip_method: method } : {}), payment_method: method, payment_status: 'paid' }),
                })
                if ((await res.json()).success) {
                  setReportsAppts(prev => prev.map(x => x.id === appt.id
                    ? { ...x, payment_amount: cashierAmount, tip_amount: totalTipStr(), extra_tip_amount: extraTipStr(), extra_tip_method: extraTipStr() ? cashierExtraMethod : null, payment_method: method, payment_status: 'paid' }
                    : x))
                  setCashierExpandedId(null); setCashierMode(null)
                  showToast('✓ Payment recorded!')
                }
              } catch {/**/}
              finally { setCashierSavingId(null) }
            }

            const saveEdit = async (appt: Appointment) => {
              setCashierSavingId(appt.id)
              try {
                const updates: Record<string, string | null> = { action: 'record-payment', payment_amount: cashierAmount, tip_amount: totalTipStr(), extra_tip_amount: extraTipStr(), extra_tip_method: cashierExtraMethod, payment_status: appt.payment_status || 'paid' }
                if (appt.payment_method) updates.payment_method = appt.payment_method
                // With an extra tip, the main tip rides with the payment method (the extra is the other way).
                if (extraTipStr() && appt.payment_method) updates.tip_method = appt.payment_method
                const res = await fetch(`/api/admin/appointments/${appt.id}`, {
                  method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(updates),
                })
                const svcRes = cashierService && cashierService !== appt.service
                  ? await fetch(`/api/admin/appointments/${appt.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'change-service', service: cashierService }) })
                  : null
                const editData = await res.json().catch(() => ({} as { success?: boolean; error?: string }))
                if (editData.success) {
                  setReportsAppts(prev => prev.map(x => x.id === appt.id
                    ? { ...x, payment_amount: cashierAmount, tip_amount: totalTipStr(), extra_tip_amount: extraTipStr(), extra_tip_method: extraTipStr() ? cashierExtraMethod : null, service: cashierService || x.service }
                    : x))
                  setCashierExpandedId(null); setCashierMode(null)
                  showToast('✓ Updated!')
                } else {
                  showToast(`⚠️ Could not save: ${editData.error || 'please try again'}`)
                }
                void svcRes
              } catch {/**/}
              finally { setCashierSavingId(null) }
            }

            const openPay = (appt: Appointment) => {
              setCashierExpandedId(appt.id); setCashierMode('pay')
              setCashierAmount(appt.payment_amount || ''); setCashierTip(''); setCashierExtraTip(''); setCashierExtraMethod('cash'); setCashierService(appt.service)
            }
            const openEdit = (appt: Appointment) => {
              setCashierExpandedId(appt.id); setCashierMode('edit')
              {
                const ex = parseFloat(appt.extra_tip_amount || '') || 0
                const main = (parseFloat(appt.tip_amount || '') || 0) - ex
                setCashierAmount(appt.payment_amount || ''); setCashierTip(main > 0.004 ? main.toFixed(2) : ''); setCashierService(appt.service)
                setCashierExtraTip(ex > 0 ? ex.toFixed(2) : ''); setCashierExtraMethod((appt.extra_tip_method as 'cash' | 'card' | 'zelle' | 'venmo') || 'cash')
              }
            }
            const closeExpanded = () => { setCashierExpandedId(null); setCashierMode(null) }

            const ApptRow = ({ appt }: { appt: Appointment }) => {
              const isExpanded = cashierExpandedId === appt.id
              const isPaid = appt.payment_status === 'paid'
              const timeStr = (() => {
                const t = appt.appointment_time
                if (t.toUpperCase().includes('AM') || t.toUpperCase().includes('PM')) return t.trim()
                const [h, m] = t.split(':'); const hr = parseInt(h)
                return `${hr % 12 || 12}:${m} ${hr >= 12 ? 'PM' : 'AM'}`
              })()
              return (
                <div className={`border-b border-gray-50 last:border-0 ${isExpanded ? 'bg-gray-50/60' : ''}`}>
                  <div className={`flex items-center gap-3 px-4 py-2.5 group hover:bg-gray-50/80 transition-colors`}>
                    {(cashierRange === 'week' || cashierRange === 'month') && (
                      <span className="text-[10px] text-gray-400 w-10 shrink-0 font-medium">
                        {new Date(appt.appointment_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </span>
                    )}
                    <span className="text-xs text-gray-400 w-16 shrink-0 tabular-nums">{timeStr}</span>
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-semibold text-gray-800">{appt.pets?.name}{appt.is_new_client && ' ⭐'}</span>
                      <span className="text-xs text-gray-400 ml-2">{appt.clients?.name} · {serviceMap[appt.service] ?? appt.service}</span>
                      {appt.assigned_groomer && <span className="text-xs text-gray-300 ml-2">✂️ {firstName(appt.assigned_groomer)}</span>}
                      {assistTag(appt) && <span className="ml-2">{assistTag(appt)}</span>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isPaid ? (
                        <>
                          <span className="text-xs font-semibold text-emerald-600">
                            {appt.payment_method ? (methodLabels[appt.payment_method] ?? appt.payment_method) : ''} ${parseFloat(appt.payment_amount || '0').toFixed(2)}
                          </span>
                          {parseFloat(appt.tip_amount || '0') > 0 && (
                            <span className="text-xs text-emerald-400">+${parseFloat(appt.tip_amount || '0').toFixed(2)} tip</span>
                          )}
                          <button onClick={() => isExpanded ? closeExpanded() : openEdit(appt)}
                            className="opacity-0 group-hover:opacity-100 transition-opacity text-gray-300 hover:text-sky-500 text-xs px-1">✏️</button>
                        </>
                      ) : (
                        <>
                          <span className="text-xs font-semibold text-rose-400 bg-rose-50 px-2 py-0.5 rounded-full">Unpaid</span>
                          <button onClick={() => isExpanded && cashierMode === 'pay' ? closeExpanded() : openPay(appt)}
                            className="opacity-0 group-hover:opacity-100 transition-opacity text-xs bg-emerald-500 hover:bg-emerald-600 text-white px-2.5 py-1 rounded-lg font-semibold">
                            Pay
                          </button>
                          <button onClick={() => isExpanded && cashierMode === 'edit' ? closeExpanded() : openEdit(appt)}
                            className="opacity-0 group-hover:opacity-100 transition-opacity text-gray-300 hover:text-sky-500 text-xs px-1">✏️</button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Expanded: Pay row */}
                  {isExpanded && cashierMode === 'pay' && (
                    <div className="flex items-center gap-2 px-4 pb-3 flex-wrap">
                      <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden bg-white">
                        <span className="text-xs text-gray-400 px-2 border-r border-gray-200 py-1.5">$</span>
                        <input type="number" min="0" step="0.01" placeholder="Amount"
                          value={cashierAmount} onChange={e => setCashierAmount(e.target.value)} autoFocus
                          className="w-20 text-sm font-bold text-gray-800 py-1.5 px-2 focus:outline-none" />
                      </div>
                      <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden bg-white">
                        <span className="text-xs text-gray-400 px-2 border-r border-gray-200 py-1.5">Tip $</span>
                        <input type="number" min="0" step="0.01" placeholder="0"
                          value={cashierTip} onChange={e => setCashierTip(e.target.value)} onFocus={e => e.target.select()}
                          className="w-24 text-sm font-bold text-gray-800 py-1.5 px-2 focus:outline-none" />
                      </div>
                      <div className="flex items-center border border-green-200 rounded-lg overflow-hidden bg-green-50" title="Extra tip paid another way (e.g. cash on top of a card tip)">
                        <span className="text-xs text-green-700 px-2 border-r border-green-200 py-1.5">+ Extra tip $</span>
                        <input type="number" min="0" step="0.01" placeholder="0"
                          value={cashierExtraTip} onChange={e => setCashierExtraTip(e.target.value)}
                          className="w-14 text-sm font-bold text-green-700 bg-transparent py-1.5 px-2 focus:outline-none" />
                        <select value={cashierExtraMethod} onChange={e => setCashierExtraMethod(e.target.value as 'cash' | 'card' | 'zelle' | 'venmo')}
                          className="text-xs text-green-700 bg-transparent border-l border-green-200 py-1.5 px-1 focus:outline-none">
                          <option value="cash">Cash</option><option value="card">Card</option><option value="zelle">Zelle</option><option value="venmo">Venmo</option>
                        </select>
                      </div>
                      {(['cash', 'card', 'zelle', 'venmo'] as const).map(m => (
                        <button key={m} disabled={!cashierAmount || cashierSavingId === appt.id}
                          onClick={() => savePayment(appt, m)}
                          className={`text-xs px-3 py-1.5 rounded-lg font-semibold border disabled:opacity-40 transition-colors ${
                            m === 'cash'  ? 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100' :
                            m === 'card'  ? 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100' :
                            m === 'zelle' ? 'bg-purple-50 text-purple-600 border-purple-200 hover:bg-purple-100' :
                                            'bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100'
                          }`}>
                          {cashierSavingId === appt.id ? '…' : methodLabels[m]}
                        </button>
                      ))}
                      <button onClick={closeExpanded} className="text-xs text-gray-300 hover:text-gray-500 px-1">✕</button>
                    </div>
                  )}

                  {/* Expanded: Edit row */}
                  {isExpanded && cashierMode === 'edit' && (
                    <div className="flex items-center gap-2 px-4 pb-3 flex-wrap">
                      <select value={cashierService} onChange={e => setCashierService(e.target.value)}
                        className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-sky-200">
                        {services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                      <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden bg-white">
                        <span className="text-xs text-gray-400 px-2 border-r border-gray-200 py-1.5">$</span>
                        <input type="number" min="0" step="0.01" placeholder="Amount"
                          value={cashierAmount} onChange={e => setCashierAmount(e.target.value)} autoFocus
                          className="w-20 text-sm font-bold text-gray-800 py-1.5 px-2 focus:outline-none" />
                      </div>
                      <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden bg-white">
                        <span className="text-xs text-gray-400 px-2 border-r border-gray-200 py-1.5">Tip $</span>
                        <input type="number" min="0" step="0.01" placeholder="0"
                          value={cashierTip} onChange={e => setCashierTip(e.target.value)} onFocus={e => e.target.select()}
                          className="w-24 text-sm font-bold text-gray-800 py-1.5 px-2 focus:outline-none" />
                      </div>
                      <div className="flex items-center border border-green-200 rounded-lg overflow-hidden bg-green-50" title="Extra tip paid another way (e.g. cash on top of a card tip)">
                        <span className="text-xs text-green-700 px-2 border-r border-green-200 py-1.5">+ Extra tip $</span>
                        <input type="number" min="0" step="0.01" placeholder="0"
                          value={cashierExtraTip} onChange={e => setCashierExtraTip(e.target.value)}
                          className="w-14 text-sm font-bold text-green-700 bg-transparent py-1.5 px-2 focus:outline-none" />
                        <select value={cashierExtraMethod} onChange={e => setCashierExtraMethod(e.target.value as 'cash' | 'card' | 'zelle' | 'venmo')}
                          className="text-xs text-green-700 bg-transparent border-l border-green-200 py-1.5 px-1 focus:outline-none">
                          <option value="cash">Cash</option><option value="card">Card</option><option value="zelle">Zelle</option><option value="venmo">Venmo</option>
                        </select>
                      </div>
                      <button onClick={() => saveEdit(appt)} disabled={cashierSavingId === appt.id}
                        className="text-xs bg-sky-500 hover:bg-sky-600 text-white px-3 py-1.5 rounded-lg font-semibold disabled:opacity-50">
                        {cashierSavingId === appt.id ? '…' : '✓ Save'}
                      </button>
                      <button onClick={closeExpanded} className="text-xs text-gray-300 hover:text-gray-500 px-1">✕</button>
                    </div>
                  )}
                </div>
              )
            }

            return (
              <div className="max-w-3xl space-y-4">
                {/* Range tabs */}
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['today', 'week', 'month'] as const).map(r => (
                      <button key={r} onClick={() => setCashierRange(r)}
                        className={`px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
                          cashierRange === r ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-gray-600 border-gray-200 hover:border-sky-300'
                        }`}>
                        {r === 'today' ? 'Today' : r === 'week' ? 'This Week' : 'This Month'}
                      </button>
                    ))}
                    <input
                      type="date"
                      value={cashierCustomDate}
                      max={todayStr}
                      onChange={e => { setCashierCustomDate(e.target.value); setCashierRange('custom') }}
                      className={`px-3 py-1.5 rounded-full text-sm font-semibold border transition-colors focus:outline-none ${
                        cashierRange === 'custom' ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-gray-600 border-gray-200 hover:border-sky-300'
                      }`}
                    />
                  </div>
                  <button onClick={() => fetchReports()} className="text-xs text-gray-400 hover:text-gray-600 border border-gray-200 rounded-lg px-3 py-1.5">⟳ Refresh</button>
                </div>

                {/* Retail (店販) — counter sale of inventory items, paid cash/Zelle/Venmo or on the Square Terminal */}
                <details className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                  <summary className="px-4 py-3 cursor-pointer select-none list-none flex items-center justify-between">
                    <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide">🛍️ Retail sale · 店販</span>
                    <span className="text-xs text-gray-300">▾</span>
                  </summary>
                  <div className="border-t border-gray-50 p-4 bg-gray-50/40">
                    <RetailSell />
                  </div>
                </details>

                {/* Cashier sign-in activity — who's been on register, and when they signed in */}
                {cashierLogins.length > 0 && (
                  <details className="bg-white rounded-2xl border border-gray-100 overflow-hidden group">
                    <summary className="px-4 py-3 flex items-center justify-between cursor-pointer select-none list-none">
                      <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide">🔑 Cashier Sign-Ins</span>
                      <span className="text-xs text-gray-400">
                        Last: <span className="font-semibold text-gray-600">{cashierLogins[0].staff_name}</span>
                        {' · '}{new Date(cashierLogins[0].logged_in_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                        <span className="ml-1.5 text-gray-300 group-open:hidden">▾</span>
                        <span className="ml-1.5 text-gray-300 hidden group-open:inline">▴</span>
                      </span>
                    </summary>
                    <div className="border-t border-gray-50 max-h-64 overflow-y-auto divide-y divide-gray-50">
                      {cashierLogins.map(l => (
                        <div key={l.id} className="px-4 py-2 flex items-center justify-between text-sm">
                          <span className="font-semibold text-gray-700">{l.staff_name}</span>
                          <span className="text-xs text-gray-400">
                            {new Date(l.logged_in_at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}

                {/* Summary — end of day breakdown */}
                <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
                  {/* Top row: Grand total + unpaid */}
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-3xl font-black text-gray-800">${(totalPaid + totalTips).toFixed(2)}</p>
                      <p className="text-xs text-gray-400 mt-0.5">
                        ${totalPaid.toFixed(2)} services
                        {totalTips > 0 && <span className="ml-1 text-emerald-500">+ ${totalTips.toFixed(2)} tips</span>}
                        {' · '}{paid.length} paid · {cashierAppts.length} total
                      </p>
                    </div>
                    {totalUnpaid > 0 && (
                      <span className="text-xs font-bold text-rose-500 bg-rose-50 border border-rose-100 px-3 py-1.5 rounded-xl">
                        {totalUnpaid} unpaid
                      </span>
                    )}
                  </div>

                  {/* Divider */}
                  <div className="border-t border-gray-100" />

                  {/* Payment method breakdown */}
                  <div className="grid grid-cols-2 gap-2">
                    {methodBreakdown.map(m => (
                      <div key={m.key} className={`rounded-xl border px-3 py-2.5 ${m.count > 0 || m.tips > 0 ? m.color : 'bg-gray-50 border-gray-100 text-gray-300'}`}>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold">{m.label}</span>
                          <span className="text-sm font-black">{m.count > 0 || m.tips > 0 ? `$${(m.amount + m.tips).toFixed(2)}` : '—'}</span>
                        </div>
                        {(m.count > 0 || m.tips > 0) && (
                          <p className="text-[11px] mt-0.5 opacity-70">
                            {m.count > 0 ? `${m.count} payment${m.count !== 1 ? 's' : ''}` : 'tips only'}
                            {m.tips > 0 && ` · +$${m.tips.toFixed(2)} tip`}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {reportsLoading ? (
                  <div className="text-center py-16 text-gray-400 text-sm">Loading…</div>
                ) : cashierAppts.length === 0 ? (
                  <div className="text-center py-16 text-gray-400 text-sm">No appointments for this period.</div>
                ) : (
                  <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                    {/* Unpaid section */}
                    {unpaid.length > 0 && (
                      <>
                        <div className="px-4 py-2 bg-rose-50/60 border-b border-rose-100/60">
                          <span className="text-[11px] font-bold uppercase tracking-widest text-rose-400">
                            Unpaid · {unpaid.length} appointment{unpaid.length !== 1 ? 's' : ''}
                          </span>
                        </div>
                        {unpaid.map(a => <ApptRow key={a.id} appt={a} />)}
                      </>
                    )}
                    {/* Paid section */}
                    {paid.length > 0 && (
                      <>
                        <div className={`px-4 py-2 bg-emerald-50/60 border-b border-emerald-100/60 ${unpaid.length > 0 ? 'border-t border-gray-100' : ''}`}>
                          <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-500">
                            Paid · ${totalPaid.toFixed(2)}
                          </span>
                        </div>
                        {paid.map(a => <ApptRow key={a.id} appt={a} />)}
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })()}

          {/* ── SMS REVIEWS ───────────────────────────────────────────────────── */}
          {tab === 'reviews' && (
            <div>
              <div className="mb-6 flex justify-between items-start">
                <div>
                  <h2 className="text-2xl font-bold text-gray-800 mb-2">SMS Review System</h2>
                  <p className="text-gray-500">Automated review collection & response management</p>
                </div>
                {reviewSettingsMode === 'view' && (
                  <button
                    onClick={() => setReviewSettingsMode('edit')}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors"
                  >
                    ⚙️ Edit Settings
                  </button>
                )}
              </div>

              {reviewSettingsMode === 'view' ? (
                <>
                  {/* View Mode - Status & Info */}
                  {reviewSettings && (
                    <div className={`rounded-lg p-4 mb-6 flex items-center justify-between gap-4 border ${
                      reviewSettings.review_request_enabled
                        ? 'bg-green-50 border-green-200'
                        : 'bg-gray-50 border-gray-200'
                    }`}>
                      <div>
                        <p className={`font-medium ${reviewSettings.review_request_enabled ? 'text-green-900' : 'text-gray-700'}`}>
                          {reviewSettings.review_request_enabled ? '✅ System Active' : '⏸️ System Paused'}
                        </p>
                        <p className={`text-sm mt-1 ${reviewSettings.review_request_enabled ? 'text-green-800' : 'text-gray-500'}`}>
                          {reviewSettings.review_request_enabled
                            ? 'Automated review requests are being sent daily.'
                            : 'Automated review requests are turned off — no SMS will go out.'}
                        </p>
                      </div>
                      <button
                        onClick={async () => {
                          const nextEnabled = !reviewSettings.review_request_enabled
                          setReviewEnabledToggling(true)
                          try {
                            const res = await fetch('/api/admin/reviews/settings', {
                              method: 'PUT',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ review_request_enabled: nextEnabled })
                            })
                            if (!res.ok) {
                              const error = await res.json()
                              throw new Error(error.error || 'Failed to update settings')
                            }
                            const updated = await res.json()
                            setReviewSettings(updated)
                            setReviewSettingsEdit(updated)
                            setToast(nextEnabled ? 'Review requests turned on' : 'Review requests turned off')
                          } catch (error) {
                            console.error('Settings save error:', error)
                            setToast(`Failed to update: ${error instanceof Error ? error.message : 'Unknown error'}`)
                          }
                          setReviewEnabledToggling(false)
                        }}
                        disabled={reviewEnabledToggling}
                        role="switch"
                        aria-checked={!!reviewSettings.review_request_enabled}
                        aria-label="Toggle automated review requests"
                        className={`shrink-0 relative inline-flex h-7 w-12 items-center rounded-full transition-colors disabled:opacity-50 ${
                          reviewSettings.review_request_enabled ? 'bg-green-600' : 'bg-gray-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                            reviewSettings.review_request_enabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  )}

                  {/* Current Settings Display */}
                  {reviewSettings && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Templates */}
                      <div className="bg-white rounded-lg border border-gray-200 p-4">
                        <h3 className="font-bold text-gray-800 mb-3">📱 Review Request Message</h3>
                        <div className="bg-gray-50 p-3 rounded text-sm text-gray-700 mb-3 max-h-24 overflow-y-auto">
                          {reviewSettings.review_request_template}
                        </div>
                        <p className="text-xs text-gray-500">Sent to customers after their visit (no rating reply needed)</p>
                      </div>

                      {/* Review Links */}
                      <div className="bg-white rounded-lg border border-gray-200 p-4">
                        <h3 className="font-bold text-gray-800 mb-3">🔗 Google Review Link</h3>
                        <div className="bg-gray-50 p-3 rounded text-sm text-blue-600 mb-3 truncate">
                          {reviewSettings.google_review_url || 'Not set'}
                        </div>
                        <p className="text-xs text-gray-500">Used by {"{google_url}"} in the message</p>
                      </div>

                      <div className="bg-white rounded-lg border border-gray-200 p-4">
                        <h3 className="font-bold text-gray-800 mb-3">🔗 Yelp Review Link</h3>
                        <div className="bg-gray-50 p-3 rounded text-sm text-blue-600 mb-3 truncate">
                          {reviewSettings.yelp_business_url || 'Not set'}
                        </div>
                        <p className="text-xs text-gray-500">Used by {"{yelp_url}"} in the message</p>
                      </div>

                      {/* Schedule */}
                      <div className="bg-white rounded-lg border border-gray-200 p-4">
                        <h3 className="font-bold text-gray-800 mb-3">⏰ Review Request Time</h3>
                        <div className="bg-gray-50 p-3 rounded text-sm text-gray-700 mb-3">
                          {(() => { const h = Number(reviewSettings.review_request_hour ?? 20); return `${((h + 11) % 12) + 1}:00 ${h >= 12 ? 'PM' : 'AM'}` })()} daily (Los Angeles time)
                        </div>
                        <p className="text-xs text-gray-500">When the text is sent. Changeable between 3 PM and 10 PM in Edit Settings.</p>
                      </div>

                      {/* New clients only */}
                      <div className="bg-white rounded-lg border border-gray-200 p-4">
                        <h3 className="font-bold text-gray-800 mb-3">🆕 Send To 發送對象</h3>
                        <div className="flex gap-2 mb-3">
                          {[
                            { v: true, label: 'New clients only 只寄新客' },
                            { v: false, label: 'All clients 所有客人' },
                          ].map(o => {
                            const active = (reviewSettings.new_clients_only === true) === o.v
                            return (
                              <button key={String(o.v)}
                                onClick={async () => {
                                  if (active) return
                                  try {
                                    const res = await fetch('/api/admin/reviews/settings', {
                                      method: 'PUT',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ new_clients_only: o.v })
                                    })
                                    if (!res.ok) throw new Error((await res.json()).details || 'Failed')
                                    const updated = await res.json()
                                    setReviewSettings(updated)
                                    setReviewSettingsEdit(updated)
                                    showToast('Saved')
                                  } catch (e) {
                                    showToast(`Failed to save: ${e instanceof Error ? e.message : 'Unknown error'}`)
                                  }
                                }}
                                className={`flex-1 px-3 py-2 rounded-lg text-sm font-semibold border-2 transition-colors ${active ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300'}`}>
                                {o.label}
                              </button>
                            )
                          })}
                        </div>
                        <p className="text-xs text-gray-500">Tap to switch. One text per owner per night, even with several dogs.</p>
                        {reviewSettings.new_clients_only !== true && (
                          <p className="text-xs text-gray-500 mt-1">
                            {parseInt(String(reviewSettings.min_days_between_requests ?? ''), 10) > 0
                              ? `Same customer is asked at most once every ${reviewSettings.min_days_between_requests} days.`
                              : 'Same customer is asked after every visit (set a minimum number of days in Edit Settings).'}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* Edit Mode */}
                  {reviewSettingsEdit && (
                    <div className="space-y-6">
                      {/* Enable/Disable */}
                      <div className="bg-white rounded-lg border border-gray-200 p-6 flex items-center justify-between gap-4">
                        <div>
                          <label className="block font-bold text-gray-800">🔌 Automated Review Requests</label>
                          <p className="text-xs text-gray-500 mt-1">When off, the daily cron won&apos;t send any review request SMS.</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReviewSettingsEdit({ ...reviewSettingsEdit, review_request_enabled: !reviewSettingsEdit.review_request_enabled })}
                          role="switch"
                          aria-checked={!!reviewSettingsEdit.review_request_enabled}
                          aria-label="Toggle automated review requests"
                          className={`shrink-0 relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                            reviewSettingsEdit.review_request_enabled ? 'bg-green-600' : 'bg-gray-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                              reviewSettingsEdit.review_request_enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>

                      {/* Review Request Template */}
                      <div className="bg-white rounded-lg border border-gray-200 p-6">
                        <label className="block font-bold text-gray-800 mb-2">📱 Review Request Message</label>
                        <textarea
                          value={reviewSettingsEdit.review_request_template || ''}
                          onChange={(e) => setReviewSettingsEdit({ ...reviewSettingsEdit, review_request_template: e.target.value })}
                          className="w-full p-3 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                          rows={12}
                        />
                        <p className="text-xs text-gray-500 mt-2">Sent once after the visit. Placeholders: {'{client_name}'}, {'{google_url}'}, {'{yelp_url}'}</p>
                      </div>

                      {/* Google Review URL */}
                      <div className="bg-white rounded-lg border border-gray-200 p-6">
                        <label className="block font-bold text-gray-800 mb-2">🔗 Google Review Link</label>
                        <input
                          type="text"
                          value={reviewSettingsEdit.google_review_url || ''}
                          onChange={(e) => setReviewSettingsEdit({ ...reviewSettingsEdit, google_review_url: e.target.value })}
                          className="w-full p-3 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="https://g.page/r/..."
                        />
                      </div>

                      {/* Yelp Review URL */}
                      <div className="bg-white rounded-lg border border-gray-200 p-6">
                        <label className="block font-bold text-gray-800 mb-2">🔗 Yelp Review Link</label>
                        <input
                          type="text"
                          value={reviewSettingsEdit.yelp_business_url || ''}
                          onChange={(e) => setReviewSettingsEdit({ ...reviewSettingsEdit, yelp_business_url: e.target.value })}
                          className="w-full p-3 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="https://www.yelp.com/biz/..."
                        />
                      </div>

                      {/* Review Request Time */}
                      <div className="bg-white rounded-lg border border-gray-200 p-6">
                        <label className="block font-bold text-gray-800 mb-2">⏰ Review Request Time (Daily, Los Angeles time)</label>
                        <select
                          value={Number(reviewSettingsEdit.review_request_hour ?? 20)}
                          onChange={(e) => setReviewSettingsEdit({ ...reviewSettingsEdit, review_request_hour: parseInt(e.target.value, 10), review_request_minute: 0 })}
                          className="w-40 p-3 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          {[15, 16, 17, 18, 19, 20, 21, 22].map(h => (
                            <option key={h} value={h}>{((h + 11) % 12) + 1}:00 PM</option>
                          ))}
                        </select>
                        <p className="text-xs text-gray-500 mt-2">Sent on the hour, once a day. Only 3 PM – 10 PM is available.</p>
                      </div>

                      {/* New clients only */}
                      <div className="bg-white rounded-lg border border-gray-200 p-6">
                        <label className="flex items-center gap-3 font-bold text-gray-800 cursor-pointer">
                          <input
                            type="checkbox"
                            className="w-5 h-5"
                            checked={reviewSettingsEdit.new_clients_only === true}
                            onChange={(e) => setReviewSettingsEdit({ ...reviewSettingsEdit, new_clients_only: e.target.checked })}
                          />
                          🆕 Only send to new clients 只寄給新客
                        </label>
                        <p className="text-xs text-gray-500 mt-2">Skips anyone who had a completed visit before today</p>
                      </div>

                      {/* Minimum days between requests (All clients mode) */}
                      <div className="bg-white rounded-lg border border-gray-200 p-6">
                        <label className="block font-bold text-gray-800 mb-2">⏳ 同一位客人至少隔幾天再寄 Minimum days between requests</label>
                        <input
                          type="number" min="0" step="1" placeholder="0 = every visit"
                          value={reviewSettingsEdit.min_days_between_requests ?? ''}
                          onChange={(e) => setReviewSettingsEdit({ ...reviewSettingsEdit, min_days_between_requests: e.target.value === '' ? null : parseInt(e.target.value, 10) })}
                          className="w-40 p-3 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <p className="text-xs text-gray-500 mt-2">Only used when &quot;Only send to new clients&quot; is OFF. e.g. 90 = a regular is asked at most once every 90 days. Blank / 0 = after every visit. You can also tick “已留評價” on a client to never ask them again.</p>
                      </div>

                      {/* Save/Cancel Buttons */}
                      <div className="flex gap-3">
                        <button
                          onClick={async () => {
                            setReviewSettingsSaving(true)
                            try {
                              const res = await fetch('/api/admin/reviews/settings', {
                                method: 'PUT',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify(reviewSettingsEdit)
                              })
                              if (!res.ok) {
                                const error = await res.json()
                                throw new Error(error.error || 'Failed to update settings')
                              }
                              const updated = await res.json()
                              setReviewSettings(updated)
                              setReviewSettingsMode('view')
                              setToast('Settings saved successfully!')
                            } catch (error) {
                              console.error('Settings save error:', error)
                              setToast(`Failed to save settings: ${error instanceof Error ? error.message : 'Unknown error'}`)
                            }
                            setReviewSettingsSaving(false)
                          }}
                          disabled={reviewSettingsSaving}
                          className="flex-1 px-4 py-3 bg-green-600 hover:bg-green-700 disabled:bg-gray-400 text-white rounded-lg font-medium transition-colors"
                        >
                          {reviewSettingsSaving ? '💾 Saving...' : '💾 Save Settings'}
                        </button>
                        <button
                          onClick={() => {
                            setReviewSettingsEdit(reviewSettings)
                            setReviewSettingsMode('view')
                          }}
                          className="flex-1 px-4 py-3 bg-gray-300 hover:bg-gray-400 text-gray-800 rounded-lg font-medium transition-colors"
                        >
                          ❌ Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── REPORTS ───────────────────────────────────────────────────── */}
          {tab === 'reports' && (() => {
            // Filter appointments by date range
            const now = salonNow(); if (now.getHours() < 4) now.setDate(now.getDate() - 1) // salon (LA) time
            const todayStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`
            const weekAgo = new Date(now); weekAgo.setDate(now.getDate() - 6)
            const weekAgoStr = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth()+1).padStart(2,'0')}-${String(weekAgo.getDate()).padStart(2,'0')}`
            const monthStart = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`
            const lastMonthStart = now.getMonth() === 0
              ? `${now.getFullYear()-1}-12-01`
              : `${now.getFullYear()}-${String(now.getMonth()).padStart(2,'0')}-01`
            const lastMonthEnd = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`

            // Bi-weekly payroll periods (Sun→Sat, anchor matches groomer dashboard: 2026-05-24)
            const fmtLocalDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
            const PAYROLL_ANCHOR = new Date(2026, 4, 24) // May 24, 2026 (Sunday)
            const PERIOD_DAYS = 14
            const daysSinceAnchor = Math.floor((now.getTime() - PAYROLL_ANCHOR.getTime()) / (1000 * 60 * 60 * 24))
            const periodsElapsed = Math.floor(daysSinceAnchor / PERIOD_DAYS)
            const thisPayrollStart = new Date(PAYROLL_ANCHOR); thisPayrollStart.setDate(PAYROLL_ANCHOR.getDate() + (periodsElapsed - 1) * PERIOD_DAYS)
            const thisPayrollEnd = new Date(thisPayrollStart); thisPayrollEnd.setDate(thisPayrollStart.getDate() + PERIOD_DAYS - 1)
            const lastPayrollStart = new Date(thisPayrollStart); lastPayrollStart.setDate(thisPayrollStart.getDate() - PERIOD_DAYS)
            const lastPayrollEnd = new Date(thisPayrollStart); lastPayrollEnd.setDate(thisPayrollStart.getDate() - 1)
            const thisPayrollStartStr = fmtLocalDate(thisPayrollStart)
            const thisPayrollEndStr = fmtLocalDate(thisPayrollEnd)
            const lastPayrollStartStr = fmtLocalDate(lastPayrollStart)
            const lastPayrollEndStr = fmtLocalDate(lastPayrollEnd)
            // "Next Pay" = the period currently in progress (hasn't ended yet,
            // so nothing's been paid out on it) — lets staff preview what's
            // already booked for the upcoming pay period.
            const nextPayrollStart = new Date(thisPayrollStart); nextPayrollStart.setDate(thisPayrollStart.getDate() + PERIOD_DAYS)
            const nextPayrollEnd = new Date(nextPayrollStart); nextPayrollEnd.setDate(nextPayrollStart.getDate() + PERIOD_DAYS - 1)
            const nextPayrollStartStr = fmtLocalDate(nextPayrollStart)
            const nextPayrollEndStr = fmtLocalDate(nextPayrollEnd)

            // ── Income by groomer chart data (own range selector) ──────────
            // Follows the date buttons at the top of Reports (Today / Next Pay / This Pay / ... / Custom)
            const chartInRange = (date: string) => {
              if (reportsRange === 'today') return date === todayStr
              if (reportsRange === 'week') return date >= weekAgoStr
              if (reportsRange === 'next_payroll') return date >= nextPayrollStartStr && date <= nextPayrollEndStr
              if (reportsRange === 'this_payroll') return date >= thisPayrollStartStr && date <= thisPayrollEndStr
              if (reportsRange === 'last_payroll') return date >= lastPayrollStartStr && date <= lastPayrollEndStr
              if (reportsRange === 'month') return date >= monthStart
              if (reportsRange === 'last_month') return date >= lastMonthStart && date < lastMonthEnd
              if (reportsRange === 'custom') {
                if (reportsCustomStart && date < reportsCustomStart) return false
                if (reportsCustomEnd && date > reportsCustomEnd) return false
                return true
              }
              return true
            }
            const chartByGroomer: Record<string, { revenue: number; tips: number }> = {}
            reportsAppts.forEach(a => {
              if (a.status === 'cancelled' || a.payment_status !== 'paid') return
              if (!chartInRange(a.appointment_date)) return
              const k = canonicalStaffName(a.assigned_groomer, staff.map(s => s.name)) || '(Unassigned)'
              if (!chartByGroomer[k]) chartByGroomer[k] = { revenue: 0, tips: 0 }
              chartByGroomer[k].revenue += parseFloat(a.payment_amount || '0')
              chartByGroomer[k].tips += parseFloat(a.tip_amount || '0')
            })
            const chartRows = Object.entries(chartByGroomer)
              .map(([name, v]) => ({ name, ...v, total: v.revenue + v.tips }))
              .sort((a, b) => b.total - a.total)
            const chartStoreTotal = chartRows.reduce((sum, r) => sum + r.total, 0)
            // ── Take-home per groomer for the same range: own commission + tip share, minus assist paid out, plus assist earned ──
            const takeHomeBy: Record<string, { comm: number; tip: number; out: number; inn: number }> = {}
            const thRow = (k: string) => (takeHomeBy[k] ||= { comm: 0, tip: 0, out: 0, inn: 0 })
            reportsAppts.forEach(a => {
              if (a.status === 'cancelled' || a.payment_status !== 'paid' || !chartInRange(a.appointment_date)) return
              const owner = canonicalStaffName(a.assigned_groomer, staff.map(s => s.name))
              if (!owner) return
              const ownerStaff = staff.find(s => sameStaff(s.name, owner))
              const rates = ownerStaff ? ratesOn(ownerStaff, a.appointment_date) : { commission: 0, tip: 0 }
              const comm = commissionableAmount(parseFloat(a.payment_amount || '0'), parseFloat((a as { discount_amount?: string | null }).discount_amount || '0'), (a as { discount_bearer?: string | null }).discount_bearer) * rates.commission / 100
              const tip = parseFloat(a.tip_amount || '0') * rates.tip / 100
              const row = thRow(owner)
              row.comm += comm; row.tip += tip
              const ai = assistInfo(a)
              const cut = ai?.amount ?? 0
              if (ai && cut > 0) {
                row.out += cut
                const helper = canonicalStaffName(ai.name, staff.map(s => s.name))
                if (helper) thRow(helper).inn += cut
              }
            })
            const takeHomeRows = Object.entries(takeHomeBy)
              .map(([name, v]) => ({ name, ...v, total: v.comm + v.tip - v.out + v.inn }))
              .sort((x, y) => y.total - x.total)
            const takeHomeSum = takeHomeRows.reduce((sum, r) => sum + r.total, 0)
            const chartMax = Math.max(...chartRows.map(r => r.total), 1)

            // ── Store monthly revenue across the year (2026) ──
            const REVENUE_YEAR = '2026'
            const MONTH_LABELS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
            const monthlyRevenue = Array.from({ length: 12 }, () => 0)
            reportsAppts.forEach(a => {
              if (a.payment_status !== 'paid') return
              const d = a.appointment_date || ''
              if (!d.startsWith(`${REVENUE_YEAR}-`)) return
              if (revenueChartGroomer && !sameStaff(a.assigned_groomer, revenueChartGroomer)) return
              const m = parseInt(d.slice(5, 7), 10) - 1
              if (m >= 0 && m < 12) monthlyRevenue[m] += parseFloat(a.payment_amount || '0')
            })
            const monthlyMax = Math.max(...monthlyRevenue, 1)
            const yearRevenueTotal = monthlyRevenue.reduce((s, v) => s + v, 0)
            const monthsWithRevenue = monthlyRevenue.filter(v => v > 0).length
            const bestMonthIdx = monthlyRevenue.indexOf(Math.max(...monthlyRevenue))
            const revGroomerLabel = revenueChartGroomer || 'All groomers'

            // ── Store monthly tips across the year (2026), optionally per groomer ──
            const monthlyTips = Array.from({ length: 12 }, () => 0)
            const monthlyTipBase = Array.from({ length: 12 }, () => 0) // paid revenue, for tip-rate %
            reportsAppts.forEach(a => {
              const d = a.appointment_date || ''
              if (!d.startsWith(`${REVENUE_YEAR}-`)) return
              if (tipsChartGroomer && !sameStaff(a.assigned_groomer, tipsChartGroomer)) return
              const m = parseInt(d.slice(5, 7), 10) - 1
              if (m < 0 || m > 11) return
              if (a.payment_status === 'paid') {
                monthlyTips[m] += parseFloat(a.tip_amount || '0')
                monthlyTipBase[m] += parseFloat(a.payment_amount || '0')
              }
            })
            const monthlyTipsMax = Math.max(...monthlyTips, 1)
            const yearTipsTotal = monthlyTips.reduce((s, v) => s + v, 0)
            const yearTipBaseTotal = monthlyTipBase.reduce((s, v) => s + v, 0)
            const yearTipRate = yearTipBaseTotal > 0 ? (yearTipsTotal / yearTipBaseTotal) * 100 : 0
            const bestTipMonthIdx = monthlyTips.indexOf(Math.max(...monthlyTips))
            const tipGroomerLabel = tipsChartGroomer || 'All groomers'

            // ── Performance: single-groomer detail (own range selector) ────
            const groomerNames = Array.from(new Set(
              reportsAppts.map(a => a.assigned_groomer).filter((n): n is string => !!n)
            )).sort()
            const activePerfGroomer = perfGroomer || groomerNames[0] || ''
            const perfInRange = (date: string) => {
              if (perfRange === 'today') return date === todayStr
              if (perfRange === 'week') return date >= weekAgoStr
              if (perfRange === 'this_payroll') return date >= thisPayrollStartStr && date <= thisPayrollEndStr
              if (perfRange === 'last_payroll') return date >= lastPayrollStartStr && date <= lastPayrollEndStr
              if (perfRange === 'month') return date >= monthStart
              return date >= lastMonthStart && date < lastMonthEnd
            }
            const perfAppts = reportsAppts
              .filter(a => (a.payment_status === 'paid' || !['cancelled', 'no_show', 'declined'].includes(a.status)) && sameStaff(a.assigned_groomer, activePerfGroomer) && perfInRange(a.appointment_date))
              .sort((a, b) => parseApptTime(a.appointment_date, a.appointment_time).getTime() - parseApptTime(b.appointment_date, b.appointment_time).getTime())
            const perfPaid = perfAppts.filter(a => a.payment_status === 'paid')
            const perfRevenue = perfPaid.reduce((s, a) => s + parseFloat(a.payment_amount || '0'), 0)
            const perfTips = perfPaid.reduce((s, a) => s + parseFloat(a.tip_amount || '0'), 0)
            const perfStaff = staff.find(s => {
              const fullName = s.first_name ? `${s.first_name} ${s.last_name || ''}`.trim() : s.name
              return fullName === activePerfGroomer || s.name === activePerfGroomer
            })
            // Commission uses the rate in force on each appointment's date
            const perfRateFor = (d: string) => perfStaff ? ratesOn(perfStaff, d).commission : 0
            const perfCommission = perfPaid.reduce((s, a) => s + commissionableAmount(parseFloat(a.payment_amount || '0'), parseFloat((a as { discount_amount?: string | null }).discount_amount || '0'), (a as { discount_bearer?: string | null }).discount_bearer) * perfRateFor(a.appointment_date) / 100, 0)
            const perfRatesUsed = Array.from(new Set(perfPaid.map(a => perfRateFor(a.appointment_date)))).sort((x, y) => x - y)
            // Assist: what this groomer pays out on own dogs, earns on others' dogs, and their tip share
            const perfTipShare = perfPaid.reduce((s, a) => s + parseFloat(a.tip_amount || '0') * (perfStaff ? ratesOn(perfStaff, a.appointment_date).tip : 0) / 100, 0)
            const perfAssistOut = perfPaid.reduce((s, a) => s + (assistInfo(a)?.amount ?? 0), 0)
            const perfAssistJobsIn = reportsAppts
              .filter(a => a.payment_status === 'paid' && perfInRange(a.appointment_date) && !!assistInfo(a) && sameStaff((a as { helper_groomer?: string | null }).helper_groomer, activePerfGroomer) && !sameStaff(a.assigned_groomer, activePerfGroomer))
              .sort((a, b) => a.appointment_date.localeCompare(b.appointment_date) || a.appointment_time.localeCompare(b.appointment_time))
            const perfAssistIn = perfAssistJobsIn.reduce((s, a) => s + (assistInfo(a)?.amount ?? 0), 0)
            const perfHasAssist = perfAssistOut > 0 || perfAssistJobsIn.length > 0 || perfAppts.some(a => !!assistInfo(a))
            const perfTotalPay = perfCommission + perfTipShare - perfAssistOut + perfAssistIn
            const perfCommPct = perfRatesUsed.length === 0 ? (perfStaff ? ratesOn(perfStaff, todayStr).commission : 0)
              : perfRatesUsed.length === 1 ? String(perfRatesUsed[0]) : `${perfRatesUsed[0]}–${perfRatesUsed[perfRatesUsed.length - 1]}`
            const perfRangeLabel: Record<string, string> = { today: 'Today', week: 'This Week', this_payroll: 'This Pay', last_payroll: 'Last Pay', month: 'This Month', last_month: 'Last Month' }

            const inRange = (date: string) => {
              if (reportsRange === 'today') return date === todayStr
              if (reportsRange === 'week') return date >= weekAgoStr
              if (reportsRange === 'next_payroll') return date >= nextPayrollStartStr && date <= nextPayrollEndStr
              if (reportsRange === 'this_payroll') return date >= thisPayrollStartStr && date <= thisPayrollEndStr
              if (reportsRange === 'last_payroll') return date >= lastPayrollStartStr && date <= lastPayrollEndStr
              if (reportsRange === 'month') return date >= monthStart
              if (reportsRange === 'last_month') return date >= lastMonthStart && date < lastMonthEnd
              if (reportsRange === 'custom') {
                if (reportsCustomStart && date < reportsCustomStart) return false
                if (reportsCustomEnd && date > reportsCustomEnd) return false
                return true
              }
              return true
            }

            const rangeAppts = reportsAppts.filter(a => {
              if (a.payment_status !== 'paid') return false
              return inRange(a.appointment_date)
            })

            // Group by assigned_groomer name
            const groomerMap: Record<string, { name: string; appts: Appointment[] }> = {}
            rangeAppts.forEach(a => {
              const key = canonicalStaffName(a.assigned_groomer, staff.map(s => s.name)) || '(Unassigned)'
              if (!groomerMap[key]) groomerMap[key] = { name: key, appts: [] }
              groomerMap[key].appts.push(a)
            })

            // Build rows
            const rows = Object.values(groomerMap).map(g => {
              const revenue = g.appts.reduce((sum, a) => sum + parseFloat(a.payment_amount || '0'), 0)
              const tips = g.appts.reduce((sum, a) => sum + parseFloat(a.tip_amount || '0'), 0)
              // Find matching staff member for commission %
              const staffMatch = staff.find(s => {
                const fullName = s.first_name ? `${s.first_name} ${s.last_name || ''}`.trim() : s.name
                return fullName === g.name || s.name === g.name
              })
              // Rates in force on each appointment's date
              const cRateOf = (d: string) => staffMatch ? ratesOn(staffMatch, d).commission : 0
              const tRateOf = (d: string) => staffMatch ? ratesOn(staffMatch, d).tip : 0
              const commission = g.appts.reduce((sum, a) => sum + commissionableAmount(parseFloat(a.payment_amount || '0'), parseFloat((a as { discount_amount?: string | null }).discount_amount || '0'), (a as { discount_bearer?: string | null }).discount_bearer) * cRateOf(a.appointment_date) / 100, 0)
              const tipEarned = g.appts.reduce((sum, a) => sum + parseFloat(a.tip_amount || '0') * tRateOf(a.appointment_date) / 100, 0)
              const rng = (arr: number[]) => { const u = Array.from(new Set(arr)).sort((x, y) => x - y); return u.length === 0 ? '0' : u.length === 1 ? String(u[0]) : `${u[0]}–${u[u.length - 1]}` }
              const commissionPct = rng(g.appts.map(a => cRateOf(a.appointment_date)))
              const tipPct = rng(g.appts.map(a => tRateOf(a.appointment_date)))
              return { name: g.name, count: g.appts.length, revenue, tips, commissionPct, tipPct, commission, tipEarned }
            }).sort((a, b) => b.revenue - a.revenue)

            const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0)
            const totalTips = rows.reduce((s, r) => s + r.tips, 0)
            const totalAppts = rows.reduce((s, r) => s + r.count, 0)

            const rangeLabelMap: Record<string, string> = {
              today: 'Today', week: 'This Week',
              next_payroll: `Next Pay (${nextPayrollStartStr} → ${nextPayrollEndStr})`,
              this_payroll: `This Pay (${thisPayrollStartStr} → ${thisPayrollEndStr})`,
              last_payroll: `Last Pay (${lastPayrollStartStr} → ${lastPayrollEndStr})`,
              month: 'This Month', last_month: 'Last Month', all: 'All Time',
              custom: reportsCustomStart && reportsCustomEnd ? `${reportsCustomStart} → ${reportsCustomEnd}` : 'Custom Range'
            }

            // ── Excel export ────────────────────────────────────────────────
            const exportToExcel = async () => {
              const XLSX = await import('xlsx')
              const methodLabelsLocal: Record<string, string> = { cash: 'Cash', card: 'Credit Card', zelle: 'Zelle', venmo: 'Venmo', check: 'Check' }

              // Sheet 1: Transaction detail (all appts in range)
              const detailRows = allRangeAppts
                .slice()
                .sort((a, b) => parseApptTime(a.appointment_date, a.appointment_time).getTime() - parseApptTime(b.appointment_date, b.appointment_time).getTime())
                .map(a => {
                  const [h, m] = (a.appointment_time || '').split(':')
                  const hour = parseInt(h || '0')
                  const timeStr = `${hour % 12 || 12}:${m || '00'} ${hour >= 12 ? 'PM' : 'AM'}`
                  return {
                    Date: a.appointment_date,
                    Time: timeStr,
                    'Client Name': a.clients?.name ?? '',
                    'Pet Name': a.pets?.name ?? '',
                    Service: serviceMap[a.service] ?? a.service ?? '',
                    Groomer: a.assigned_groomer ?? '',
                    Assist: assistInfo(a) ? `${assistInfo(a)!.name}${assistInfo(a)!.pending ? ' (pending)' : ''}` : '',
                    'Assist Pay ($)': assistInfo(a)?.amount ?? 0,
                    'Payment Method': a.payment_status === 'paid' ? (methodLabelsLocal[a.payment_method || ''] || a.payment_method || '') : 'Unpaid',
                    'Amount ($)': a.payment_status === 'paid' ? parseFloat(a.payment_amount || '0') : 0,
                    'Tip ($)': parseFloat(a.tip_amount || '0'),
                    'Total ($)': (a.payment_status === 'paid' ? parseFloat(a.payment_amount || '0') : 0) + parseFloat(a.tip_amount || '0'),
                    Status: a.payment_status === 'paid' ? 'Paid' : 'Unpaid',
                  }
                })

              // Sheet 2: Payment method summary
              const methodSummary = (['cash', 'card', 'zelle', 'venmo', 'check', 'unpaid'] as const).map(m => {
                const appts = allRangeAppts.filter(a =>
                  m === 'unpaid' ? a.payment_status !== 'paid' : (a.payment_status === 'paid' && a.payment_method === m)
                )
                return {
                  'Payment Method': m === 'unpaid' ? 'Unpaid' : methodLabelsLocal[m],
                  'Appointments': appts.length,
                  'Revenue ($)': appts.reduce((s, a) => s + parseFloat(a.payment_amount || '0'), 0),
                  'Tips ($)': appts.reduce((s, a) => s + parseFloat(a.tip_amount || '0'), 0),
                }
              }).filter(r => r.Appointments > 0)

              // Sheet 3: Per-groomer summary
              const assistJobsInRange = allRangeAppts.filter(a => a.payment_status === 'paid' && assistInfo(a))
              const groomerSummaryRows = rows.map(r => {
                const paidOut = assistJobsInRange.filter(a => sameStaff(a.assigned_groomer, r.name)).reduce((t, a) => t + (assistInfo(a)?.amount ?? 0), 0)
                const earned = assistJobsInRange.filter(a => sameStaff((a as { helper_groomer?: string | null }).helper_groomer, r.name) && !sameStaff(a.assigned_groomer, r.name)).reduce((t, a) => t + (assistInfo(a)?.amount ?? 0), 0)
                return {
                  Groomer: r.name,
                  Appointments: r.count,
                  'Revenue ($)': r.revenue,
                  [`Commission (${r.commissionPct}%) ($)`]: r.commission,
                  'Tips Collected ($)': r.tips,
                  [`Tip Share (${r.tipPct}%) ($)`]: r.tipEarned,
                  'Assist Paid Out ($)': paidOut,
                  'Assist Earned ($)': earned,
                  'Total Pay ($)': r.commission + r.tipEarned - paidOut + earned,
                }
              })
              // Sheet 4: every assist job — who assisted whom, terms, and pay
              const assistRows = assistJobsInRange.map(a => ({
                Date: a.appointment_date,
                'Pet Name': a.pets?.name ?? '',
                Groomer: a.assigned_groomer ?? '',
                Assist: assistInfo(a)!.name,
                Status: assistInfo(a)!.pending ? 'Pending' : 'Confirmed',
                Terms: assistInfo(a)!.terms,
                'Assist Pay ($)': assistInfo(a)!.amount ?? 0,
              }))

              const wb = XLSX.utils.book_new()
              XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Transactions')
              XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(methodSummary), 'Payment Methods')
              XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(groomerSummaryRows), 'Groomer Pay')
              if (assistRows.length > 0) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(assistRows), 'Assist')

              const label = reportsRange === 'custom'
                ? `${reportsCustomStart}-to-${reportsCustomEnd}`
                : reportsRange
              XLSX.writeFile(wb, `kokoni-report-${label}.xlsx`)
            }

            // ── Range payment breakdown ──────────────────────────────────────
            // All appointments in range (paid + unpaid/completed) for full picture
            const allRangeAppts = reportsAppts.filter(a => inRange(a.appointment_date) && (a.payment_status === 'paid' || !['cancelled', 'no_show', 'declined'].includes(a.status)))
            const rangeMethodTotals: Record<string, { count: number; amount: number; tips: number }> = {
              cash: { count: 0, amount: 0, tips: 0 }, card: { count: 0, amount: 0, tips: 0 },
              zelle: { count: 0, amount: 0, tips: 0 }, venmo: { count: 0, amount: 0, tips: 0 },
              check: { count: 0, amount: 0, tips: 0 }, unpaid: { count: 0, amount: 0, tips: 0 },
            }
            allRangeAppts.forEach(a => {
              // Cancelled and no-show appointments were never going to be paid —
              // matching the Cashier tab's own Unpaid list, they're left out of this
              // breakdown entirely so "Unpaid" only reflects visits you might still
              // collect on.
              if (a.status === 'cancelled' || a.status === 'no_show') return
              const isPaid = a.payment_status === 'paid' && a.payment_method
              // A confirmed appointment later in the range that the client hasn't
              // checked in for yet isn't a missed payment — it just hasn't happened.
              // Only count it toward "Unpaid" once they've actually checked in.
              if (!isPaid && !a.checked_in_at) return
              const key = isPaid ? a.payment_method : 'unpaid'
              if (!rangeMethodTotals[key]) rangeMethodTotals[key] = { count: 0, amount: 0, tips: 0 }
              rangeMethodTotals[key].count += 1
              rangeMethodTotals[key].amount += parseFloat(a.payment_amount || '0')
              // Tips go to the method they were actually paid with: an extra tip (e.g. $20 cash on top of a card visit)
              // lands on its own method instead of being lumped under the service payment method.
              const tipTotal = parseFloat(a.tip_amount || '0')
              const extraTip = isPaid ? Math.min(tipTotal, parseFloat(a.extra_tip_amount || '0') || 0) : 0
              const mainTipMethod = (isPaid && ((a as { tip_method?: string | null }).tip_method || a.payment_method)) || key
              const extraTipMethod = a.extra_tip_method || 'cash'
              if (!rangeMethodTotals[mainTipMethod]) rangeMethodTotals[mainTipMethod] = { count: 0, amount: 0, tips: 0 }
              rangeMethodTotals[mainTipMethod].tips += tipTotal - extraTip
              if (extraTip > 0) {
                if (!rangeMethodTotals[extraTipMethod]) rangeMethodTotals[extraTipMethod] = { count: 0, amount: 0, tips: 0 }
                rangeMethodTotals[extraTipMethod].tips += extraTip
              }
            })
            return (
              <div className="space-y-5">
                {/* Date range selector */}
                <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    {(['today', 'next_payroll', 'this_payroll', 'last_payroll', 'month', 'last_month', 'custom'] as const).map(r => (
                      <button
                        key={r}
                        onClick={() => setReportsRange(r)}
                        className={`px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ${reportsRange === r ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-gray-600 border-gray-200 hover:border-sky-300'}`}
                      >
                        {r === 'today' ? 'Today' : r === 'next_payroll' ? '💵 Next Pay' : r === 'this_payroll' ? '💵 This Pay' : r === 'last_payroll' ? '💵 Last Pay' : r === 'month' ? 'This Month' : r === 'last_month' ? 'Last Month' : '📅 Custom'}
                      </button>
                    ))}
                    <div className="ml-auto flex items-center gap-2">
                      <button
                        onClick={exportToExcel}
                        className="flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-full transition-colors"
                      >
                        ⬇️ Export Excel
                      </button>
                      <button onClick={() => fetchReports()} className="text-sm text-sky-600 hover:text-sky-800 font-medium">↻</button>
                    </div>
                  </div>
                  {reportsRange === 'custom' && (
                    <div className="flex items-center gap-3 flex-wrap pt-1">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-gray-500">From</label>
                        <input
                          type="date"
                          value={reportsCustomStart}
                          onChange={e => setReportsCustomStart(e.target.value)}
                          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-gray-500">To</label>
                        <input
                          type="date"
                          value={reportsCustomEnd}
                          onChange={e => setReportsCustomEnd(e.target.value)}
                          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
                        />
                      </div>
                      {reportsCustomStart && reportsCustomEnd && (
                        <span className="text-xs text-gray-400">{allRangeAppts.length} appointments in range</span>
                      )}
                    </div>
                  )}
                </div>

                {reportsLoading ? (
                  <div className="text-center py-12 text-gray-400">Loading reports…</div>
                ) : (
                  <>
                    {/* Summary cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="bg-sky-50 rounded-2xl p-5 border border-sky-100">
                        <p className="text-3xl font-bold text-sky-700">${totalRevenue.toFixed(2)}</p>
                        <p className="text-sm text-sky-600 font-medium mt-1">Total Revenue</p>
                        <p className="text-xs text-sky-400 mt-0.5">{rangeLabelMap[reportsRange]}</p>
                      </div>
                      <div className="bg-emerald-50 rounded-2xl p-5 border border-emerald-100">
                        <p className="text-3xl font-bold text-emerald-700">${totalTips.toFixed(2)}</p>
                        <p className="text-sm text-emerald-600 font-medium mt-1">Total Tips</p>
                        <p className="text-xs text-emerald-400 mt-0.5">{rangeLabelMap[reportsRange]}</p>
                      </div>
                      <div className="bg-violet-50 rounded-2xl p-5 border border-violet-100">
                        <p className="text-3xl font-bold text-violet-700">{totalAppts}</p>
                        <p className="text-sm text-violet-600 font-medium mt-1">Paid Appointments</p>
                        <p className="text-xs text-violet-400 mt-0.5">{rangeLabelMap[reportsRange]}</p>
                      </div>
                    </div>

                    {/* Payment breakdown for range */}
                    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                      <div className="px-5 py-4 border-b border-gray-100 bg-gray-50">
                        <h3 className="font-bold text-gray-800">Payment Breakdown</h3>
                        <p className="text-xs text-gray-400 mt-0.5">{rangeLabelMap[reportsRange]}</p>
                      </div>
                      <div className="px-5 py-4">
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                          {(['cash', 'card', 'zelle', 'venmo', 'check'] as const).map(m => {
                            const colors: Record<string, string> = {
                              cash: 'bg-emerald-50 border-emerald-100 text-emerald-700',
                              card: 'bg-sky-50 border-sky-100 text-sky-700',
                              zelle: 'bg-violet-50 border-violet-100 text-violet-700',
                              venmo: 'bg-blue-50 border-blue-100 text-blue-700',
                              check: 'bg-gray-50 border-gray-100 text-gray-700',
                            }
                            const labels: Record<string, string> = { cash: 'Cash', card: 'Credit Card', zelle: 'Zelle', venmo: 'Venmo', check: 'Check' }
                            const t = rangeMethodTotals[m]
                            return (
                              <div key={m} className={`rounded-xl border px-3 py-2.5 ${colors[m]} ${t.count === 0 && t.tips === 0 ? 'opacity-30' : ''}`}>
                                <p className="text-base font-bold" title="Total received, including tips">${(t.amount + t.tips).toFixed(2)}</p>
                                <p className="text-[11px] font-semibold mt-0.5">{labels[m]}</p>
                                <p className="text-[10px] opacity-70">{t.count} appt{t.count !== 1 ? 's' : ''}</p>
                                {t.tips > 0 && <p className="text-[10px] opacity-70">${t.amount.toFixed(2)} + ${t.tips.toFixed(2)} tip</p>}
                              </div>
                            )
                          })}
                          <button
                            type="button"
                            onClick={() => { if (rangeMethodTotals['unpaid'].count > 0) setShowUnpaidModal(true) }}
                            className={`text-left rounded-xl border px-3 py-2.5 bg-rose-50 border-rose-100 text-rose-700 transition-colors ${rangeMethodTotals['unpaid'].count === 0 ? 'opacity-30 cursor-default' : 'hover:bg-rose-100 cursor-pointer'}`}
                          >
                            <p className="text-base font-bold">{rangeMethodTotals['unpaid'].count}</p>
                            <p className="text-[11px] font-semibold mt-0.5">Unpaid</p>
                            <p className="text-[10px] opacity-70">appt{rangeMethodTotals['unpaid'].count !== 1 ? 's' : ''}</p>
                          </button>
                        </div>
                      </div>
                    </div>

                    {showUnpaidModal && (() => {
                      const unpaidRows = allRangeAppts.filter(a => a.status !== 'cancelled' && a.status !== 'no_show' && !!a.checked_in_at && !(a.payment_status === 'paid' && a.payment_method))
                      return (
                        <div className="fixed inset-0 z-[9000] flex items-center justify-center p-4" onClick={() => setShowUnpaidModal(false)}>
                          <div className="absolute inset-0 bg-black/40" />
                          <div onClick={e => e.stopPropagation()} className="relative bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col">
                            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between flex-shrink-0">
                              <h3 className="font-bold text-gray-800">Unpaid — {unpaidRows.length} appointment{unpaidRows.length !== 1 ? 's' : ''}</h3>
                              <button onClick={() => setShowUnpaidModal(false)} className="text-gray-400 hover:text-gray-600 text-xl leading-none px-2">✕</button>
                            </div>
                            <div className="overflow-y-auto flex-1 divide-y divide-gray-100">
                              {unpaidRows.length === 0 ? (
                                <p className="text-center text-sm text-gray-400 py-8">No unpaid appointments in this period.</p>
                              ) : unpaidRows.map(a => (
                                <button
                                  key={a.id}
                                  onClick={() => { setShowUnpaidModal(false); openApptDetail(a) }}
                                  className="w-full text-left px-5 py-3 hover:bg-gray-50 transition-colors flex items-center justify-between gap-3"
                                >
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-gray-800 truncate">{a.pets?.name ?? 'Pet'}{a.is_new_client && ' ⭐'} <span className="text-gray-400 font-normal">· {a.clients?.name ?? ''}</span></p>
                                    <p className="text-xs text-gray-500 mt-0.5">{a.appointment_date} · {a.appointment_time} · {serviceMap[a.service] ?? a.service}</p>
                                  </div>
                                  <span className="text-xs font-semibold text-rose-500 bg-rose-50 px-2 py-0.5 rounded-full whitespace-nowrap">{a.status === 'completed' ? 'Unpaid' : a.status}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )
                    })()}

                    {/* ── INCOME BY GROOMER CHART ───────────────────────────── */}
                    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                      <div className="px-5 py-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between gap-3 flex-wrap">
                        <div>
                          <h3 className="font-bold text-gray-800">📊 Performance</h3>
                          <p className="text-xs text-gray-400 mt-0.5">Service revenue + tips · store total ${chartStoreTotal.toFixed(2)}</p>
                        </div>
                        <span className="text-xs font-semibold text-gray-500 bg-white border border-gray-200 rounded-lg px-3 py-1.5">{rangeLabelMap[reportsRange]}</span>
                      </div>
                      <div className="px-5 py-4">
                        {chartRows.length === 0 ? (
                          <p className="text-sm text-gray-400 text-center py-4">No paid appointments in this period.</p>
                        ) : (
                          <>
                            {chartRows.map(r => (
                              <div key={r.name} className="mb-3 last:mb-0">
                                <div className="flex items-center justify-between text-sm mb-1">
                                  <span className="font-semibold text-gray-700">✂️ {firstName(r.name)}</span>
                                  <span className="text-gray-500">
                                    ${r.total.toFixed(2)}
                                    <span className="text-gray-300 mx-1">·</span>
                                    <span className="text-gray-400">{chartStoreTotal > 0 ? Math.round(r.total / chartStoreTotal * 100) : 0}% of store</span>
                                  </span>
                                </div>
                                <div className="flex h-6 rounded-lg overflow-hidden bg-gray-50">
                                  <div className="bg-sky-500" style={{ width: `${(r.revenue / chartMax) * 100}%` }} />
                                  <div className="bg-emerald-400" style={{ width: `${(r.tips / chartMax) * 100}%` }} />
                                </div>
                              </div>
                            ))}
                            <div className="flex items-center gap-4 mt-3 text-xs text-gray-500">
                              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-sky-500 inline-block" />Service revenue</span>
                              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block" />Tips</span>
                            </div>
                            {takeHomeRows.length > 0 && (
                              <div className="mt-5 pt-4 border-t border-gray-100">
                                <div className="flex items-center justify-between mb-2">
                                  <p className="text-sm font-bold text-indigo-800">💰 Take-home by groomer <span className="text-xs font-normal text-gray-400">· commission + tip share, after assists</span></p>
                                  <p className="text-sm font-bold text-indigo-700">${takeHomeSum.toFixed(2)}</p>
                                </div>
                                <div className="divide-y divide-gray-100">
                                  {takeHomeRows.map(r => (
                                    <div key={r.name} className="flex items-center justify-between gap-3 py-2">
                                      <div className="min-w-0">
                                        <p className="text-sm font-semibold text-gray-700">✂️ {firstName(r.name)}</p>
                                        <p className="text-xs text-gray-400">
                                          <span className="font-semibold text-emerald-600">Comm ${r.comm.toFixed(2)}</span> + <span className="font-semibold text-sky-600">Tip ${r.tip.toFixed(2)}</span>
                                          {r.out > 0 && <span className="font-semibold text-red-500"> − Assist ${r.out.toFixed(2)}</span>}
                                          {r.inn > 0 && <span className="font-semibold text-emerald-600"> + Assisting ${r.inn.toFixed(2)}</span>}
                                        </p>
                                      </div>
                                      <p className="text-lg font-bold text-indigo-700 whitespace-nowrap">${r.total.toFixed(2)}</p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    {/* ── PERFORMANCE (single groomer detail) ───────────────── */}
                    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                      <div className="px-5 py-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between gap-3 flex-wrap">
                        <h3 className="font-bold text-gray-800">📋 Groomer Report</h3>
                        <div className="flex items-center gap-2 flex-wrap">
                          <select
                            value={activePerfGroomer}
                            onChange={e => setPerfGroomer(e.target.value)}
                            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-600 bg-white"
                          >
                            {groomerNames.length === 0 && <option value="">No groomers</option>}
                            {groomerNames.map(n => <option key={n} value={n}>✂️ {n}</option>)}
                          </select>
                          <select
                            value={perfRange}
                            onChange={e => setPerfRange(e.target.value as typeof perfRange)}
                            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-600 bg-white"
                          >
                            <option value="today">Today</option>
                            <option value="week">This Week</option>
                            <option value="this_payroll">This Pay</option>
                            <option value="last_payroll">Last Pay</option>
                            <option value="month">This Month</option>
                            <option value="last_month">Last Month</option>
                          </select>
                          <button
                            onClick={async () => {
                              const XLSX = await import('xlsx')
                              const rows = perfAppts.map(a => ({
                                Date: a.appointment_date,
                                Time: a.appointment_time,
                                Pet: a.pets?.name ?? '',
                                Client: a.clients?.name ?? '',
                                Service: serviceMap[a.service] ?? a.service ?? '',
                                Status: a.payment_status === 'paid' ? 'Paid' : 'Unpaid',
                                Method: a.payment_method ?? '',
                                Amount: a.payment_status === 'paid' ? parseFloat(a.payment_amount || '0') : 0,
                                Tip: a.payment_status === 'paid' ? parseFloat(a.tip_amount || '0') : 0,
                              }))
                              rows.push({ Date: '', Time: '', Pet: '', Client: '', Service: 'TOTAL', Status: '', Method: '', Amount: perfRevenue, Tip: perfTips } as typeof rows[number])
                              rows.push({ Date: '', Time: '', Pet: '', Client: '', Service: `Commission (${perfCommPct}%)`, Status: '', Method: '', Amount: perfCommission, Tip: 0 } as typeof rows[number])
                              const ws = XLSX.utils.json_to_sheet(rows)
                              const wb = XLSX.utils.book_new()
                              XLSX.utils.book_append_sheet(wb, ws, 'Groomer Report')
                              XLSX.writeFile(wb, `groomer-report-${activePerfGroomer || 'all'}-${perfRange}.xlsx`)
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
                          >
                            ⬇️ Export Excel
                          </button>
                        </div>
                      </div>
                      <div className="px-5 py-4">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                          <div className="bg-gray-50 rounded-xl p-3">
                            <p className="text-xs text-gray-500">Appointments</p>
                            <p className="text-xl font-bold text-gray-800">{perfAppts.length}</p>
                          </div>
                          <div className="bg-gray-50 rounded-xl p-3">
                            <p className="text-xs text-gray-500">Revenue</p>
                            <p className="text-xl font-bold text-gray-800">${perfRevenue.toFixed(2)}</p>
                          </div>
                          <div className="bg-gray-50 rounded-xl p-3">
                            <p className="text-xs text-gray-500">Tips</p>
                            <p className="text-xl font-bold text-gray-800">${perfTips.toFixed(2)}</p>
                            <p className="text-[11px] font-semibold text-emerald-600">{perfRevenue > 0 ? `${(perfTips / perfRevenue * 100).toFixed(1)}% of revenue` : '—'}</p>
                          </div>
                          <div className="bg-violet-50 rounded-xl p-3">
                            <p className="text-xs text-violet-500">Commission ({perfCommPct}%)</p>
                            <p className="text-xl font-bold text-violet-700">${perfCommission.toFixed(2)}</p>
                          </div>
                        </div>
                        {perfHasAssist && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                            <div className="bg-sky-50 rounded-xl p-3">
                              <p className="text-xs text-sky-600">Tip share</p>
                              <p className="text-xl font-bold text-sky-700">${perfTipShare.toFixed(2)}</p>
                            </div>
                            <div className="bg-red-50 rounded-xl p-3">
                              <p className="text-xs text-red-500">Assist paid out</p>
                              <p className="text-xl font-bold text-red-600">−${perfAssistOut.toFixed(2)}</p>
                            </div>
                            <div className="bg-emerald-50 rounded-xl p-3">
                              <p className="text-xs text-emerald-600">Assist earned</p>
                              <p className="text-xl font-bold text-emerald-700">+${perfAssistIn.toFixed(2)}</p>
                            </div>
                            <div className="bg-indigo-50 rounded-xl p-3 border border-indigo-100">
                              <p className="text-xs text-indigo-600 font-semibold">Total pay</p>
                              <p className="text-xl font-bold text-indigo-700">${perfTotalPay.toFixed(2)}</p>
                            </div>
                          </div>
                        )}
                        {perfAppts.length === 0 ? (
                          <p className="text-sm text-gray-400 text-center py-4">No appointments for {activePerfGroomer || 'this groomer'} · {perfRangeLabel[perfRange]}.</p>
                        ) : (
                          <div className="divide-y divide-gray-100">
                            {perfAppts.map(a => {
                              const tStr = (() => {
                                const t = a.appointment_time
                                if (t.toUpperCase().includes('AM') || t.toUpperCase().includes('PM')) return t.trim()
                                const [h, m] = t.split(':'); const hr = parseInt(h)
                                return `${hr % 12 || 12}:${m} ${hr >= 12 ? 'PM' : 'AM'}`
                              })()
                              const isPaid = a.payment_status === 'paid'
                              return (
                                <div key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                                  <div className="flex items-baseline gap-3 min-w-0">
                                    <span className="text-xs text-gray-400 w-16 shrink-0">{tStr}</span>
                                    <span className="truncate min-w-0">
                                      <span className="font-semibold text-gray-700">{a.pets?.name ?? 'Pet'}{a.is_new_client && ' ⭐'}</span>
                                      <span className="text-gray-400 text-xs ml-1.5">{serviceMap[a.service] ?? a.service}</span>
                                      {assistInfo(a) && <span className="ml-1.5">{assistTag(a)}</span>}
                                    </span>
                                  </div>
                                  {isPaid ? (
                                    <span className="text-gray-600 whitespace-nowrap">
                                      ${parseFloat(a.payment_amount || '0').toFixed(2)} {a.payment_method}
                                      {parseFloat(a.tip_amount || '0') > 0 && <span className="text-emerald-600"> +${parseFloat(a.tip_amount || '0').toFixed(2)} tip</span>}
                                    </span>
                                  ) : (
                                    <span className="text-xs font-semibold text-rose-500 bg-rose-50 px-2 py-0.5 rounded-full whitespace-nowrap">Unpaid</span>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        )}
                        {perfAssistJobsIn.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-gray-100">
                            <p className="text-xs font-bold uppercase tracking-wide text-amber-600 mb-1">🤝 Assisted others</p>
                            <div className="divide-y divide-gray-100">
                              {perfAssistJobsIn.map(a => (
                                <div key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                                  <span className="truncate min-w-0">
                                    <span className="text-xs text-gray-400 mr-2">{a.appointment_date}</span>
                                    <span className="font-semibold text-gray-700">{a.pets?.name ?? 'Pet'}</span>
                                    <span className="text-gray-400 text-xs ml-1.5">for {firstName(a.assigned_groomer)} · {assistInfo(a)?.terms}</span>
                                  </span>
                                  <span className="font-semibold text-emerald-600 whitespace-nowrap">+${(assistInfo(a)?.amount ?? 0).toFixed(2)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>


                    {/* ── STORE MONTHLY REVENUE (YEAR) ──────────────────────── */}
                    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                      <div className="px-5 py-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between gap-3 flex-wrap">
                        <div>
                          <h3 className="font-bold text-gray-800">📈 Monthly Revenue · {REVENUE_YEAR}</h3>
                          <p className="text-xs text-gray-400 mt-0.5">
                            {revGroomerLabel} · {REVENUE_YEAR} total ${yearRevenueTotal.toFixed(2)}
                            {yearRevenueTotal > 0 && <> · best {MONTH_LABELS[bestMonthIdx]} ${monthlyRevenue[bestMonthIdx].toFixed(0)}</>}
                            {monthsWithRevenue > 0 && <> · avg ${(yearRevenueTotal / monthsWithRevenue).toFixed(0)}/active mo</>}
                          </p>
                        </div>
                        <select
                          value={revenueChartGroomer}
                          onChange={e => setRevenueChartGroomer(e.target.value)}
                          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-600 bg-white"
                        >
                          <option value="">All groomers (store)</option>
                          {groomerNames.map(n => (
                            <option key={n} value={n}>{n}</option>
                          ))}
                        </select>
                      </div>
                      <div className="px-5 py-5">
                        {yearRevenueTotal === 0 ? (
                          <p className="text-sm text-gray-400 text-center py-4">No paid revenue recorded for {revGroomerLabel} in {REVENUE_YEAR} yet.</p>
                        ) : (
                          <>
                            <div className="flex items-end gap-1.5 h-44">
                              {monthlyRevenue.map((v, i) => (
                                <div key={i} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full">
                                  <span className="text-[9px] font-semibold text-gray-400 mb-1 leading-none">{v > 0 ? (v >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${Math.round(v)}`) : ''}</span>
                                  <div
                                    className={`w-full rounded-t-md transition-all ${i === bestMonthIdx ? 'bg-sky-600' : 'bg-sky-400'} hover:bg-sky-700`}
                                    style={{ height: `${v > 0 ? Math.max((v / monthlyMax) * 88, 2) : 0}%` }}
                                    title={`${MONTH_LABELS[i]} ${REVENUE_YEAR}: $${v.toFixed(2)}`}
                                  />
                                </div>
                              ))}
                            </div>
                            <div className="flex gap-1.5 mt-1.5">
                              {MONTH_LABELS.map((m, i) => (
                                <span key={i} className={`flex-1 min-w-0 text-center text-[10px] ${i === bestMonthIdx ? 'text-sky-600 font-bold' : 'text-gray-400'}`}>{m}</span>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {/* ── STORE MONTHLY TIPS (YEAR) · per-groomer ──────────────── */}
                    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                      <div className="px-5 py-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between gap-3 flex-wrap">
                        <div>
                          <h3 className="font-bold text-gray-800">💸 Monthly Tips · {REVENUE_YEAR}</h3>
                          <p className="text-xs text-gray-400 mt-0.5">
                            {tipGroomerLabel} · {REVENUE_YEAR} tips ${yearTipsTotal.toFixed(2)}
                            <span className="text-emerald-500 font-semibold"> · tip rate {yearTipRate.toFixed(1)}%</span>
                          </p>
                        </div>
                        <select
                          value={tipsChartGroomer}
                          onChange={e => setTipsChartGroomer(e.target.value)}
                          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-600 bg-white"
                        >
                          <option value="">All groomers (store)</option>
                          {groomerNames.map(n => (
                            <option key={n} value={n}>{n}</option>
                          ))}
                        </select>
                      </div>
                      <div className="px-5 py-5">
                        {yearTipsTotal === 0 ? (
                          <p className="text-sm text-gray-400 text-center py-4">No tips recorded for {tipGroomerLabel} in {REVENUE_YEAR} yet.</p>
                        ) : (
                          <>
                            <div className="flex items-end gap-1.5 h-44">
                              {monthlyTips.map((v, i) => {
                                const rate = monthlyTipBase[i] > 0 ? (v / monthlyTipBase[i]) * 100 : 0
                                return (
                                  <div key={i} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full">
                                    <span className="text-[9px] font-semibold text-emerald-500 mb-1 leading-none">{v > 0 ? `${rate.toFixed(0)}%` : ''}</span>
                                    <div
                                      className={`w-full rounded-t-md transition-all ${i === bestTipMonthIdx ? 'bg-emerald-600' : 'bg-emerald-400'} hover:bg-emerald-700`}
                                      style={{ height: `${v > 0 ? Math.max((v / monthlyTipsMax) * 88, 2) : 0}%` }}
                                      title={`${MONTH_LABELS[i]} ${REVENUE_YEAR}: $${v.toFixed(2)} tips · ${rate.toFixed(1)}% of revenue`}
                                    />
                                  </div>
                                )
                              })}
                            </div>
                            <div className="flex gap-1.5 mt-1.5">
                              {MONTH_LABELS.map((m, i) => (
                                <span key={i} className={`flex-1 min-w-0 text-center text-[10px] ${i === bestTipMonthIdx ? 'text-emerald-600 font-bold' : 'text-gray-400'}`}>{m}</span>
                              ))}
                            </div>
                            <p className="text-[11px] text-gray-400 mt-3">Bars show monthly tips; the % above each bar is tips ÷ paid revenue for that month.</p>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Detail report toggle */}
                    <button
                      onClick={() => setReportsShowDetails(v => !v)}
                      className="w-full flex items-center justify-center gap-2 py-2.5 rounded-2xl border-2 border-dashed border-gray-200 text-sm font-semibold text-gray-500 hover:border-sky-300 hover:text-sky-600 transition-colors"
                    >
                      {reportsShowDetails ? '▲ Hide detail report' : '▼ Show detail report'}
                    </button>

                    {reportsShowDetails && (<>
                    {/* ── PET COUNT SUMMARY ──────────────────────────────────── */}
                    {(() => {
                      const allPetsInRange = allRangeAppts.length
                      const paidPetsInRange = allRangeAppts.filter(a => a.payment_status === 'paid').length
                      const unpaidPetsInRange = allRangeAppts.filter(a => a.payment_status !== 'paid').length
                      const uniqueClients = new Set(allRangeAppts.map(a => a.client_phone)).size
                      const uniquePets = new Set(allRangeAppts.filter(a => a.pets?.name).map(a => a.pet_id || a.pets?.name)).size
                      const avgSpend = paidPetsInRange > 0 ? totalRevenue / paidPetsInRange : 0
                      // New vs returning clients
                      const clientFirstAppt: Record<string, string> = {}
                      reportsAppts.forEach(a => {
                        if (!clientFirstAppt[a.client_phone] || a.appointment_date < clientFirstAppt[a.client_phone]) {
                          clientFirstAppt[a.client_phone] = a.appointment_date
                        }
                      })
                      const rangeStart = reportsRange === 'week' ? weekAgoStr : reportsRange === 'next_payroll' ? nextPayrollStartStr : reportsRange === 'this_payroll' ? thisPayrollStartStr : reportsRange === 'last_payroll' ? lastPayrollStartStr : reportsRange === 'month' ? monthStart : '2000-01-01'
                      const newClients = allRangeAppts.filter(a => clientFirstAppt[a.client_phone] >= rangeStart)
                      const newClientCount = new Set(newClients.map(a => a.client_phone)).size

                      return (
                        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                          <div className="px-5 py-4 border-b border-gray-100 bg-amber-50/60">
                            <h3 className="font-bold text-gray-800">🐾 Pet Count Summary</h3>
                            <p className="text-xs text-gray-400 mt-0.5">{rangeLabelMap[reportsRange]}</p>
                          </div>
                          <div className="px-5 py-4">
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                              <div className="rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-center">
                                <p className="text-2xl font-black text-amber-700">{allPetsInRange}</p>
                                <p className="text-[11px] font-semibold text-amber-600 mt-1">Total Pets</p>
                              </div>
                              <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-center">
                                <p className="text-2xl font-black text-emerald-700">{paidPetsInRange}</p>
                                <p className="text-[11px] font-semibold text-emerald-600 mt-1">Paid</p>
                              </div>
                              <div className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-center">
                                <p className="text-2xl font-black text-rose-600">{unpaidPetsInRange}</p>
                                <p className="text-[11px] font-semibold text-rose-500 mt-1">Unpaid</p>
                              </div>
                              <div className="rounded-xl border border-violet-100 bg-violet-50 px-4 py-3 text-center">
                                <p className="text-2xl font-black text-violet-700">{newClientCount}</p>
                                <p className="text-[11px] font-semibold text-violet-600 mt-1">New Clients</p>
                              </div>
                              <div className="rounded-xl border border-sky-100 bg-sky-50 px-4 py-3 text-center">
                                <p className="text-2xl font-black text-sky-700">${avgSpend.toFixed(0)}</p>
                                <p className="text-[11px] font-semibold text-sky-600 mt-1">Avg / Pet</p>
                              </div>
                            </div>
                            <div className="mt-3 flex items-center gap-4 text-xs text-gray-400">
                              <span>{uniqueClients} unique client{uniqueClients !== 1 ? 's' : ''}</span>
                              <span>{uniquePets} unique pet{uniquePets !== 1 ? 's' : ''}</span>
                            </div>
                          </div>
                        </div>
                      )
                    })()}

                    {/* ── BREED TRACKER ─────────────────────────────────────── */}
                    {(() => {
                      const breedCount: Record<string, { count: number; revenue: number; pets: Set<string> }> = {}
                      allRangeAppts.forEach(a => {
                        const breed = a.pets?.breed || 'Unknown'
                        if (!breedCount[breed]) breedCount[breed] = { count: 0, revenue: 0, pets: new Set() }
                        breedCount[breed].count += 1
                        if (a.payment_status === 'paid') {
                          breedCount[breed].revenue += parseFloat(a.payment_amount || '0')
                        }
                        if (a.pets?.name) breedCount[breed].pets.add(a.pets.name)
                      })
                      const breedRows = Object.entries(breedCount)
                        .map(([breed, v]) => ({ breed, ...v, uniquePets: v.pets.size }))
                        .sort((a, b) => b.count - a.count)
                        .slice(0, 15)

                      return breedRows.length > 0 ? (
                        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                          <div className="px-5 py-4 border-b border-gray-100 bg-pink-50/60">
                            <h3 className="font-bold text-gray-800">🐕 Top Breeds</h3>
                            <p className="text-xs text-gray-400 mt-0.5">{rangeLabelMap[reportsRange]} · Top {breedRows.length} breeds</p>
                          </div>
                          <div className="px-5 py-4">
                            <div className="flex flex-wrap gap-2">
                              {breedRows.map(row => (
                                <div key={row.breed} className="flex items-center gap-2 bg-gray-50 border border-gray-100 rounded-xl px-3 py-2">
                                  <span className="text-sm font-semibold text-gray-700">{row.breed}</span>
                                  <span className="text-xs font-bold text-white bg-pink-400 rounded-full w-6 h-6 flex items-center justify-center">{row.count}</span>
                                  {row.revenue > 0 && <span className="text-xs text-gray-400">${row.revenue.toFixed(0)}</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      ) : null
                    })()}
                    </>)}

                  </>
                )}
              </div>
            )
          })()}

          {/* ── CALENDAR ─────────────────────────────────────────────────── */}
          {tab === 'calendar' && (() => {
            const [year, month] = calendarMonth.split('-').map(Number)
            const firstDay = new Date(year, month-1, 1).getDay()
            const daysInMonth = new Date(year, month, 0).getDate()
            const _td = new Date(); const today = `${_td.getFullYear()}-${String(_td.getMonth()+1).padStart(2,'0')}-${String(_td.getDate()).padStart(2,'0')}`
            const monthName = new Date(year, month-1).toLocaleDateString('en-US',{month:'long',year:'numeric'})
            const byDate: Record<string, Appointment[]> = {}
            calendarAppts.forEach(a => { if(!byDate[a.appointment_date]) byDate[a.appointment_date]=[]; byDate[a.appointment_date].push(a) })
            const prevMonth = () => { const d=new Date(year,month-2); setCalendarMonth(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`); setSelectedDay(null) }
            const nextMonth = () => { const d=new Date(year,month); setCalendarMonth(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`); setSelectedDay(null) }
            const totalCells = Math.ceil((firstDay+daysInMonth)/7)*7
            const CAL_MONTH_DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
            const activeGroomers = staff.filter(s => s.is_active && s.role === 'groomer')
            // Mirrors the staff calendar's own workFor()/groomerWindows logic (and the /api/slots
            // route's), so "no staff" on this month view means the same thing it means everywhere
            // else — a real, bookable-hours gap, not just "nobody happens to have an appointment".
            const isStaffWorking = (s: StaffMember, dateStr: string, dow: number): boolean => {
              if (blockedDates.some(bd => bd.date === dateStr)) return false // store closed that day overrides any staff schedule / special hours
              if (s.days_off?.includes(dateStr)) return false
              const special = s.special_hours?.[dateStr]
              if (special?.start && special?.end) return special.end > special.start
              const workHours = s.work_hours || {}
              if (Object.keys(workHours).length === 0) return true // no schedule configured → assume working
              const wh = workHours[CAL_MONTH_DAY_NAMES[dow]]
              return !!(wh?.start && wh?.end && wh.end > wh.start)
            }
            // This person's working hours that day in minutes ({start,end}); null = off, 'all' = no schedule set
            const staffWindowMin = (s: StaffMember, dateStr: string, dow: number): { start: number; end: number } | null | 'all' => {
              if (!isStaffWorking(s, dateStr, dow)) return null
              const hm = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0) }
              const special = s.special_hours?.[dateStr]
              if (special?.start && special?.end) return { start: hm(special.start), end: hm(special.end) }
              const wh = (s.work_hours || {})[CAL_MONTH_DAY_NAMES[dow]]
              if (wh?.start && wh?.end) return { start: hm(wh.start), end: hm(wh.end) }
              return 'all'
            }
            return (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <button onClick={prevMonth} className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-gray-200 text-gray-600 text-xl font-bold">‹</button>
                    <h2 className="font-bold text-gray-800 text-xl">{monthName}</h2>
                    <button onClick={nextMonth} className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-gray-200 text-gray-600 text-xl font-bold">›</button>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="hidden sm:flex items-center gap-3 text-xs font-medium">
                      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-sky-100 border border-sky-300 inline-block"/>Simply Cute</span>
                      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-teal-100 border border-teal-300 inline-block"/>Bath &amp; Brush</span>
                      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-pink-100 border border-pink-300 inline-block"/>Asian Fusion</span>
                      <span className="flex items-center gap-1"><span className="text-amber-500">⭐</span>First Visit</span>
                    </div>
                    <button onClick={fetchCalendar} className="text-sm text-sky-600 hover:text-sky-800 font-medium">↻ Refresh</button>
                  </div>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                  <div className="grid grid-cols-7 border-b border-gray-200">
                    {DAY_NAMES.map(d=><div key={d} className="text-center text-xs font-semibold text-gray-500 py-3 border-r border-gray-100 last:border-r-0">{d}</div>)}
                  </div>
                  <div className="grid grid-cols-7">
                    {Array.from({length:totalCells}).map((_,i)=>{
                      const dayNum=i-firstDay+1
                      const isValid=dayNum>=1&&dayNum<=daysInMonth
                      if(!isValid) return <div key={`e-${i}`} className="min-h-28 bg-gray-50 border-r border-b border-gray-100 last:border-r-0"/>
                      const dateStr=`${calendarMonth}-${String(dayNum).padStart(2,'0')}`
                      const dayAppts=byDate[dateStr]||[]
                      const dayBlockedCount=blockedTimes.filter(b=>b.date===dateStr).length
                      const isToday=dateStr===today
                      const isSelected=dateStr===selectedDay
                      const dayDow = new Date(dateStr+'T12:00:00').getDay()
                      const blockedDay = blockedDates.find(bd => bd.date === dateStr)
                      const isStoreClosedDay = !!blockedDay || (!openDays.includes(dayDow) && !specialOpenDates.includes(dateStr))
                      // Only flag "no staff" on a day the store is actually open — a closed day
                      // (e.g. Tue/Sat) gets its own label instead, so the two reasons a day looks
                      // empty (closed vs. open-but-unstaffed) are never confused for each other.
                      const noStaffThisDay = !isStoreClosedDay && activeGroomers.length > 0 && !activeGroomers.some(s => isStaffWorking(s, dateStr, dayDow))
                      return (
                        <div key={dayNum} onClick={()=>setSelectedDay(isSelected?null:dateStr)}
                          className={`min-h-16 md:min-h-28 p-1 md:p-2 border-r border-b border-gray-100 last:border-r-0 transition-colors cursor-pointer ${i%7===6?'border-r-0':''}
                            ${isSelected?'bg-sky-50 ring-2 ring-inset ring-sky-300':isToday?'bg-sky-50/50':isStoreClosedDay?'bg-gray-50':'bg-white hover:bg-gray-50'}`}>
                          <div className="flex items-center gap-1 mb-1">
                            <div className={`text-sm font-bold w-7 h-7 flex items-center justify-center rounded-full
                              ${isToday?'bg-sky-600 text-white':isSelected?'bg-sky-500 text-white':isStoreClosedDay?'text-gray-400':'text-gray-700'}`}>
                              {dayNum}
                            </div>
                            {!isStoreClosedDay && staffWorksOn(staff as unknown as Parameters<typeof staffWorksOn>[0], 'Wylie', dateStr) && (
                              <span className="text-xs font-black text-emerald-600 bg-emerald-100 rounded px-1 leading-4" title="Wylie is in">W</span>
                            )}
                          </div>
                          {isStoreClosedDay ? (
                            <div className="text-xs text-gray-400 font-medium mb-0.5">Closed{blockedDay?.reason ? <span className="block font-normal text-[10px] text-gray-400 truncate">{blockedDay.reason}</span> : null}</div>
                          ) : noStaffThisDay ? (
                            <div className="text-xs text-rose-500 font-semibold mb-0.5" title="No groomer is scheduled to work this day">⚠️ No staff</div>
                          ) : null}
                          {dayAppts.length>0 && (
                            <div className="flex items-center gap-1 mb-0.5">
                              <span className="text-xs text-sky-600 font-semibold">{dayAppts.length} appt{dayAppts.length!==1?'s':''}</span>
                              {dayAppts.some(a => a.is_new_client) && (
                                <span className="text-xs text-amber-500 font-bold leading-none" title="Has first-time client">⭐</span>
                              )}
                            </div>
                          )}
                          {dayBlockedCount>0 && (
                            <div className="text-xs text-rose-400 font-medium mb-0.5">🚫 {dayBlockedCount} blocked</div>
                          )}
                          {[...dayAppts].sort((a,b)=>parseApptTime(dateStr,a.appointment_time).getTime()-parseApptTime(dateStr,b.appointment_time).getTime()).slice(0,2).map((a,idx)=>(
                            <div key={idx} className={`text-xs rounded px-1 py-0.5 mb-0.5 truncate font-medium flex items-center gap-0.5 ${
                              a.service==='simply_cute' ? 'bg-sky-100 text-sky-700' :
                              a.service==='bath_brush'  ? 'bg-teal-100 text-teal-700' :
                              a.service==='asian_fusion'? 'bg-pink-100 text-pink-700' :
                                                          'bg-gray-100 text-gray-600'}`}>
                              {a.is_new_client && <span className="text-amber-500 flex-shrink-0">⭐</span>}
                              {a.appointment_time.replace(':00','').replace(' AM','a').replace(' PM','p')} {a.service==='bath_brush'?'B&B':a.service==='asian_fusion'?'AF':a.service==='simply_cute'?'SC':(serviceMap[a.service]??a.service).slice(0,4)}
                            </div>
                          ))}
                          {dayAppts.length>2 && (
                            <div className="text-[10px] text-gray-400 font-medium px-1">+{dayAppts.length-2} more</div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>

            {/* ── Day detail MODAL ─────────────────────────────────────────── */}
            {selectedDay && (() => {
              const toMinsD = (t: string) => {
                const m = t.match(/(\d+):(\d+)\s*(AM|PM)/i)
                if (!m) return -1
                let h = parseInt(m[1]); const min = parseInt(m[2]); const pm = m[3].toUpperCase() === 'PM'
                if (pm && h !== 12) h += 12; if (!pm && h === 12) h = 0
                return h * 60 + min
              }
              const parseDurStr = (s?: string | null): number | null => {
                if (!s) return null
                const hMatch = s.match(/(\d+(?:\.\d+)?)\s*h/i)
                if (hMatch) return Math.round(parseFloat(hMatch[1]) * 60)
                const mMatch = s.match(/(\d+)\s*m/i)
                if (mMatch) return parseInt(mMatch[1])
                const num = parseFloat(s)
                return isNaN(num) ? null : Math.round(num)
              }
              // Real per-appointment length (mirrors /api/slots + the staff calendar), so a
              // 1.5h Bath & Brush spans 3 half-hour rows instead of only showing at its start.
              const apptDurationMin = (serviceId: string, sizeTier?: string | null): number => {
                const svc = services.find(sv => sv.id === serviceId)
                if (!svc?.tiers?.length) return parseDurStr(svc?.duration) ?? 45
                const tier = svc.tiers.find(t => t.label === sizeTier) || svc.tiers[0]
                return parseDurStr(tier?.duration) ?? 45
              }
              const openMinsD = toMinsD(openTime), closeMinsD = toMinsD(closeTime)
              const halfHourSlots = TIME_OPTIONS.filter(t => toMinsD(t) % 30 === 0).filter(slot => {
                const m = toMinsD(slot)
                if (openMinsD === -1 || closeMinsD === -1) return true
                return m >= openMinsD && m <= closeMinsD
              })
              const dayAppts = byDate[selectedDay] || []
              const unassignedAppts = dayAppts.filter(a => !a.assigned_groomer && !a.assigned_bather)

              const startAddAppt = (time: string) => {
                const d = selectedDay
                setSelectedDay(null) // close day popup first so its backdrop doesn't block modal
                setBlockingSlot(null); setBlockReason('')
                setAddApptPhone(''); setAddApptClientName(''); setAddApptEmail('')
                setAddApptPetId(''); setAddApptPetName(''); setAddApptBreed(''); setAddApptWeight('')
                setAddApptVaccine('pending'); setAddApptClientData(null)
                setAddApptService(services[0]?.id ?? 'bath_brush')
                setAddingApptSlot({date:d, time})
              }

              type Seg = { appt: Appointment; kind: 'solo' | 'top' | 'mid' | 'bottom'; mates: Appointment[] }
              // Lays one groomer's appointments across every half-hour row each actually
              // covers (by real duration), so a 1.5h appointment reads as one merged box
              // spanning 3 rows instead of squeezing into a single row regardless of length.
              const buildGrid = (colAppts: Appointment[]): (Seg[] | null)[] => {
                const grid: (Seg[] | null)[] = halfHourSlots.map(() => null)
                // Dogs booked together (same group_id) at the same time with this same
                // groomer collapse into ONE card listing both dogs; each stays its own
                // appointment underneath (own service, price, notes).
                const merged: { appt: Appointment; mates: Appointment[] }[] = []
                colAppts.forEach(a => {
                  const m = a.group_id
                    ? merged.find(x => x.appt.group_id === a.group_id && x.appt.appointment_time === a.appointment_time)
                    : undefined
                  if (m) m.mates.push(a); else merged.push({ appt: a, mates: [] })
                })
                merged.forEach(({ appt, mates }) => {
                  const startMin = toMinsD(appt.appointment_time)
                  if (startMin === -1) return
                  const dur = [appt, ...mates].reduce((s, d) => s + apptDurationMin(d.service, d.size_tier), 0)
                  const endMin = startMin + dur
                  const coveredIdx: number[] = []
                  halfHourSlots.forEach((slot, idx) => {
                    const sMin = toMinsD(slot)
                    const nextMin = idx + 1 < halfHourSlots.length ? toMinsD(halfHourSlots[idx + 1]) : sMin + 30
                    if (startMin < nextMin && endMin > sMin) coveredIdx.push(idx)
                  })
                  // Appointment outside the open-hours timeline (e.g. booked before opening): pin it to the nearest row instead of hiding it
                  if (coveredIdx.length === 0 && halfHourSlots.length > 0) coveredIdx.push(startMin < toMinsD(halfHourSlots[0]) ? 0 : halfHourSlots.length - 1)
                  if (coveredIdx.length === 0) return
                  coveredIdx.forEach((idx, i) => {
                    const kind: Seg['kind'] = coveredIdx.length === 1 ? 'solo' : i === 0 ? 'top' : i === coveredIdx.length - 1 ? 'bottom' : 'mid'
                    if (!grid[idx]) grid[idx] = []
                    grid[idx]!.push({ appt, kind, mates })
                  })
                })
                return grid
              }

              const segShapeClass = (kind: Seg['kind']) =>
                kind === 'solo' ? 'rounded-xl' :
                kind === 'top' ? 'rounded-t-xl border-b-0' :
                kind === 'bottom' ? 'rounded-b-xl border-t-0' :
                'rounded-none border-t-0 border-b-0'
              const segColorClass = (appt: Appointment) =>
                appt.is_new_client
                  ? 'bg-amber-50 border-2 border-amber-300'
                  : appt.service==='simply_cute' ? 'bg-sky-50 border border-sky-200' :
                    appt.service==='bath_brush'  ? 'bg-teal-50 border border-teal-200' :
                    appt.service==='asian_fusion'? 'bg-pink-50 border border-pink-200' :
                    'bg-gray-50 border border-gray-200'
              const fmtRangeD = (mins: number) => {
                let h = Math.floor(mins / 60), m = mins % 60
                const ap = h >= 12 ? 'PM' : 'AM'
                let h12 = h % 12; if (h12 === 0) h12 = 12
                return `${h12}:${m.toString().padStart(2, '0')} ${ap}`
              }

              const dayDowD = new Date(selectedDay + 'T12:00:00').getDay()
              const columns: { key: string; label: string; icon: string; colorClass: string; appts: Appointment[]; off?: boolean; staffName?: string; win?: { start: number; end: number } | null | 'all' }[] = [
                ...activeGroomers.map((s, i) => ({
                  key: s.id,
                  staffName: s.name,
                  win: staffWindowMin(s, selectedDay, dayDowD),
                  label: s.name.split(' ')[0],
                  icon: s.name.slice(0,1).toUpperCase(),
                  colorClass: i % 2 === 0 ? 'bg-sky-500' : 'bg-teal-500',
                  off: !isStaffWorking(s, selectedDay, dayDowD), // marked off / not scheduled this day
                  appts: dayAppts.filter(a => sameStaff(a.assigned_groomer, s.name)),
                })),
                ...(unassignedAppts.length > 0 ? [{
                  key: '__unassigned',
                  label: 'Unassigned',
                  icon: '?',
                  colorClass: 'bg-gray-400',
                  appts: unassignedAppts,
                }] : []),
                // Appointments assigned to someone who has no column here (inactive staff, bather-only, a team name, etc.)
                // — previously these silently vanished from the day view.
                ...(() => {
                  const shownIds = new Set<string>()
                  activeGroomers.forEach(s => dayAppts.forEach(a => { if (sameStaff(a.assigned_groomer, s.name)) shownIds.add(a.id) }))
                  unassignedAppts.forEach(a => shownIds.add(a.id))
                  const other = dayAppts.filter(a => !shownIds.has(a.id))
                  return other.length > 0 ? [{
                    key: '__other',
                    label: [...new Set(other.map(a => a.assigned_groomer || a.assigned_bather || '?'))].join(', ').slice(0, 24),
                    icon: '•',
                    colorClass: 'bg-amber-400',
                    appts: other,
                  }] : []
                })(),
              ]

              return (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                {/* Backdrop */}
                <div className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                  onClick={() => { setSelectedDay(null); setBlockingSlot(null); setBlockReason('') }} />

                {/* Modal */}
                <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col overflow-hidden"
                  style={{maxHeight: '95vh'}}>

                  {/* Header */}
                  <div className="bg-sky-50 border-b border-gray-200 px-5 py-3 flex items-center justify-between flex-shrink-0">
                    <div>
                      <h3 className="font-bold text-sky-800 text-base">
                        {new Date(selectedDay+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}
                      </h3>
                      <p className="text-xs text-sky-500 mt-0.5">
                        {dayAppts.length} appointment{dayAppts.length!==1?'s':''}
                        {blockedTimes.filter(b=>b.date===selectedDay).length > 0 &&
                          <span className="ml-2 text-rose-400">· {blockedTimes.filter(b=>b.date===selectedDay).length} blocked</span>}
                      </p>
                    </div>
                    <button onClick={() => { setSelectedDay(null); setBlockingSlot(null); setBlockReason('') }}
                      className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-sky-100 text-gray-400 hover:text-gray-700 text-xl font-bold transition-colors">✕</button>
                  </div>

                  {/* Groomer columns — each with its own every-30-min timeline. Appointments
                      render as one merged box spanning the rows their real duration covers.
                      The green "+" (add) button only shows on genuinely empty rows now —
                      it no longer appears on rows already covered by an appointment. */}
                  <div className="flex-1 overflow-auto">
                    <div className="flex divide-x divide-gray-200" style={{minWidth: `${columns.length * 240}px`}}>
                      {columns.map(col => {
                        const grid = buildGrid(col.appts)
                        return (
                          <div key={col.key} className={`flex-1 min-w-[220px] flex flex-col ${col.off ? 'bg-gray-100' : ''}`}>
                            <div className={`sticky top-0 z-10 border-b border-gray-100 px-3 py-2 flex items-center gap-2 ${col.off ? 'bg-gray-200' : 'bg-white'}`}>
                              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0 ${col.colorClass}`}>{col.icon}</div>
                              <span className="text-xs font-bold text-gray-800 truncate">{col.label}</span>
                              {/* Work hours for this day — click to change. Same one-day override (special_hours)
                                  as the ✎ in Recent Confirmed, so changing it in either place updates both. */}
                              {col.staffName && (() => {
                                const sm = staff.find(x => x.id === col.key)
                                if (!sm) return null
                                const hasOverride = !!sm.special_hours?.[selectedDay]
                                const winObj = col.win && col.win !== 'all' ? col.win : null
                                if (editingHoursStaffId === col.key) return (
                                  <span className="flex items-center gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                                    <input type="time" value={editHoursStart} onChange={e => setEditHoursStart(e.target.value)} className="text-[11px] border border-gray-300 rounded px-1 py-0.5 w-[84px]" />
                                    <span className="text-[10px] text-gray-400">–</span>
                                    <input type="time" value={editHoursEnd} onChange={e => setEditHoursEnd(e.target.value)} className="text-[11px] border border-gray-300 rounded px-1 py-0.5 w-[84px]" />
                                    <button onClick={() => saveTodaysHours(col.key, selectedDay, editHoursStart, editHoursEnd)} disabled={savingHours || !editHoursStart || !editHoursEnd || editHoursEnd <= editHoursStart}
                                      className="text-[11px] font-bold px-2 py-0.5 rounded bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50">{savingHours ? '…' : 'Save'}</button>
                                    {hasOverride && <button onClick={() => resetTodaysHours(col.key, selectedDay)} disabled={savingHours} title="Back to their regular weekly hours"
                                      className="text-[11px] font-semibold px-2 py-0.5 rounded bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-50">Reset</button>}
                                    <button onClick={() => setEditingHoursStaffId(null)} className="text-[11px] text-gray-400 hover:text-gray-600 px-1">✕</button>
                                  </span>
                                )
                                return (
                                  <button onClick={() => { setEditingHoursStaffId(col.key); setEditHoursStart(winObj ? minToHHMM(winObj.start) : '09:00'); setEditHoursEnd(winObj ? minToHHMM(winObj.end) : '17:00') }}
                                    title="Change this day's hours"
                                    className={`text-[10px] font-semibold rounded-full px-1.5 py-0.5 flex-shrink-0 hover:underline ${winObj ? 'text-sky-700 bg-sky-50' : col.win === 'all' ? 'text-gray-500 bg-gray-100' : 'text-rose-500 bg-rose-50'}`}>
                                    {winObj ? `${fmtRangeD(winObj.start)}–${fmtRangeD(winObj.end)}` : col.win === 'all' ? 'All day' : 'Off · set hours'}{hasOverride && ' ✎'}
                                  </button>
                                )
                              })()}
                              {col.off && <span className="text-[10px] font-bold text-gray-500 bg-gray-300/70 rounded-full px-2 py-0.5 flex-shrink-0">Off</span>}
                              <span className="text-[10px] font-semibold text-gray-400 ml-auto flex-shrink-0">{col.appts.length} appt{col.appts.length!==1?'s':''}</span>
                            </div>
                            <div className="flex flex-col">
                              {halfHourSlots.map((slot, idx) => {
                                const segs = grid[idx]
                                // A whole-store block (no staff) shows in every column; a one-person block only in that person's column
                                const blocked = blockedTimes.find(b => b.date === selectedDay && b.time === slot && !!b.staff && !!col.staffName && sameStaff(b.staff, col.staffName))
                                  ?? blockedTimes.find(b => b.date === selectedDay && b.time === slot && !b.staff)
                                const isBlocking = blockingSlot?.date === selectedDay && blockingSlot?.time === slot && (blockingSlot?.staff || null) === (col.staffName || null)
                                // Outside this person's working hours that day → shaded, no block button
                                const slotMinD = toMinsD(slot)
                                const offHours = !!col.win && col.win !== 'all' && (slotMinD < col.win.start || slotMinD >= col.win.end)
                                const noSep = !!segs?.some(s => s.kind === 'top' || s.kind === 'mid')
                                return (
                                  <div key={slot} className={`flex items-stretch min-h-[44px] group transition-opacity ${
                                    noSep ? '' : 'border-b border-gray-50'
                                  } ${segs ? '' : blocked ? 'bg-rose-50/60' : (col.off || offHours) ? 'bg-gray-100 bg-[repeating-linear-gradient(135deg,transparent_0,transparent_6px,rgba(0,0,0,0.035)_6px,rgba(0,0,0,0.035)_12px)]' : 'hover:bg-gray-50/60'}`}>
                                    {/* Time label */}
                                    <div className="w-16 flex-shrink-0 flex items-center justify-end pr-2 py-1">
                                      <span className="text-[11px] font-semibold text-gray-400">{slot}</span>
                                    </div>
                                    {/* Slot content */}
                                    {/* Multi-row pills: no vertical padding where a pill continues into the
                                        next/previous row, so one appointment is a single unbroken block. */}
                                    <div className={`flex-1 min-w-0 border-l border-gray-100 px-2 flex items-stretch gap-1.5 ${noSep ? 'pb-0' : 'pb-1'} ${segs?.some(s => s.kind === 'mid' || s.kind === 'bottom') ? 'pt-0' : 'pt-1'}`}>
                                      {segs ? (
                                        segs.map(({appt, kind, mates}, si) => (
                                          <div key={appt.id + '-' + si} className="flex-1 min-w-0 flex items-stretch gap-1.5">
                                            <button onClick={() => { openApptDetail(appt); setSelectedDay(null) }}
                                              className={`flex-1 min-w-0 flex items-center gap-2 px-2 py-1 text-left transition-all hover:shadow-sm group/pill ${segColorClass(appt)} ${segShapeClass(kind)}`}>
                                              {(kind === 'solo' || kind === 'top') && (
                                                <>
                                                  {appt.pets?.photo_url
                                                    ? <img src={appt.pets.photo_url} className="w-7 h-7 rounded-full object-cover flex-shrink-0" alt="" />
                                                    : <div className="w-7 h-7 rounded-full bg-white/70 flex items-center justify-center text-sm flex-shrink-0">🐶</div>}
                                                  <div className="flex-1 min-w-0">
                                                    <p className="font-semibold text-gray-800 text-xs truncate">
                                                      {[appt, ...mates].map((d, di) => (
                                                        <span key={d.id}>
                                                          {di > 0 && <span className="text-gray-400 font-normal"> + </span>}
                                                          <span onClick={mates.length > 0 ? (e) => { e.stopPropagation(); openApptDetail(d); setSelectedDay(null) } : undefined}
                                                            className={mates.length > 0 ? 'hover:underline cursor-pointer' : ''}>
                                                            {d.pets?.name}{d.is_new_client && ' ⭐'}
                                                          </span>
                                                        </span>
                                                      ))}
                                                    </p>
                                                    <p className="text-[11px] text-gray-500 truncate">
                                                      {mates.length > 0
                                                        ? [appt, ...mates].map(d => serviceMap[d.service]??d.service).filter((s, i, arr) => arr.indexOf(s) === i).join(' / ')
                                                        : (serviceMap[appt.service]??appt.service)} · {appt.clients?.name}
                                                    </p>
                                                    <p className="text-[10px] text-sky-600 font-semibold mt-0.5">
                                                      {(() => {
                                                        const st = toMinsD(appt.appointment_time)
                                                        const dur = [appt, ...mates].reduce((s, d) => s + apptDurationMin(d.service, d.size_tier), 0)
                                                        return st === -1 ? appt.appointment_time : `${fmtRangeD(st)} – ${fmtRangeD(st+dur)}`
                                                      })()}
                                                    </p>
                                                  </div>
                                                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium flex-shrink-0 ${STATUS_COLORS[appt.status]??'bg-gray-100 text-gray-500'}`}>{appt.status}</span>
                                                  <span className="text-gray-300 group-hover/pill:text-sky-400 text-base flex-shrink-0">›</span>
                                                </>
                                              )}
                                            </button>
                                          </div>
                                        ))
                                      ) : blocked ? (
                                        <div className="flex-1 flex items-center gap-2">
                                          <span className="text-[11px] font-semibold text-rose-400 truncate">🚫 {blocked.reason || 'Blocked'}{!blocked.staff && <span className="ml-1 text-[10px] font-bold text-rose-500 bg-rose-100 rounded px-1">整間店 Store</span>}</span>
                                          <button onClick={() => unblockTimeSlot(selectedDay, slot, blocked.staff || null)}
                                            className="ml-auto text-[10px] text-gray-400 hover:text-rose-500 font-medium px-1.5 py-0.5 rounded-lg hover:bg-rose-50 transition-colors flex-shrink-0"
                                            title="Unblock">
                                            ✕
                                          </button>
                                        </div>
                                      ) : isBlocking ? (
                                        <div className="flex-1 flex items-center gap-1">
                                          <input type="text" value={blockReason} onChange={e => setBlockReason(e.target.value)}
                                            placeholder="Reason"
                                            className="flex-1 min-w-0 text-[11px] border border-rose-200 rounded-lg px-1.5 py-1 focus:outline-none focus:ring-2 focus:ring-rose-300"
                                            autoFocus
                                            onKeyDown={e => { if (e.key==='Enter') blockTimeSlot(selectedDay,slot,blockReason, col.staffName || null); if (e.key==='Escape') { setBlockingSlot(null); setBlockReason('') } }} />
                                          <button onClick={() => blockTimeSlot(selectedDay,slot,blockReason, col.staffName || null)} disabled={savingBlock}
                                            className="text-sm bg-rose-500 hover:bg-rose-600 text-white w-8 h-8 rounded-lg font-bold disabled:opacity-50 flex-shrink-0 flex items-center justify-center" title="Block">
                                            {savingBlock ? '…' : '✓'}
                                          </button>
                                          <button onClick={() => { setBlockingSlot(null); setBlockReason('') }}
                                            className="text-[10px] text-gray-400 hover:text-gray-600 px-0.5 flex-shrink-0">✕</button>
                                        </div>
                                      ) : (col.off || offHours) ? (
                                        <div className="flex-1 flex items-center">
                                          <button onClick={() => startAddAppt(slot)} title={col.off ? 'Staff is off — add anyway' : 'Outside work hours — add anyway'}
                                            className="w-5 h-5 rounded-full text-gray-400 hover:bg-gray-300 text-xs font-bold flex items-center justify-center opacity-40 hover:opacity-100">+</button>
                                        </div>
                                      ) : (
                                        <div className="flex-1 flex items-center gap-1.5">
                                          <button onClick={() => startAddAppt(slot)}
                                            className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-bold flex items-center justify-center"
                                            title="Add appointment">
                                            +
                                          </button>
                                          <button onClick={() => blockTimeSlot(selectedDay, slot, '', col.staffName || null)} disabled={savingBlock} /* one tap — no reason box (it didn't fit on phones) */
                                            className="flex-shrink-0 w-6 h-6 rounded-full bg-rose-100 hover:bg-rose-500 text-rose-500 hover:text-white text-sm font-bold flex items-center justify-center"
                                            title={col.staffName ? `Block this time for ${col.label}` : 'Block this time for the whole store'}>
                                            −
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </div>
              )
            })()}
              </div>
            )
          })()}

          {/* ── DELETED & NO-SHOWS ───────────────────────────────────────── */}
          {tab === 'deleted_noshow' && (() => {
            const q = delNoShowSearch.trim().toLowerCase()
            const qDigits = delNoShowSearch.replace(/\D/g, '')
            const matchesQuery = (petName?: string | null, clientName?: string | null, phone?: string | null) => {
              if (!q) return true
              const phoneDigits = (phone || '').replace(/\D/g, '')
              return (petName || '').toLowerCase().includes(q) ||
                (clientName || '').toLowerCase().includes(q) ||
                (!!qDigits && phoneDigits.includes(qDigits))
            }
            const filteredNoShow = noShowAppts.filter(a => matchesQuery(a.pets?.name, a.clients?.name, a.client_phone))
            const filteredDeleted = deletedApptsData.filter(r => matchesQuery(r.appointment?.pets?.name, r.appointment?.clients?.name, r.client_phone))
            return (
              <div>
                <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                  <div className="flex items-center gap-1 bg-gray-100 rounded-xl p-1">
                    <button onClick={() => setDelNoShowView('no_show')}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${delNoShowView==='no_show' ? 'bg-white shadow text-gray-800' : 'text-gray-500 hover:text-gray-700'}`}>
                      🚫 No-Shows ({noShowAppts.length})
                    </button>
                    <button onClick={() => setDelNoShowView('deleted')}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${delNoShowView==='deleted' ? 'bg-white shadow text-gray-800' : 'text-gray-500 hover:text-gray-700'}`}>
                      🗑️ Deleted ({deletedApptsData.length})
                    </button>
                  </div>
                  <div className="relative flex-1 max-w-xs">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">🔍</span>
                    <input type="text" placeholder="Search by pet, client, or phone..."
                      value={delNoShowSearch} onChange={e => setDelNoShowSearch(e.target.value)}
                      className="w-full border border-gray-200 rounded-xl pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white shadow-sm" />
                  </div>
                </div>

                {delNoShowView === 'no_show' ? (
                  loadingNoShowAppts ? (
                    <p className="text-gray-400 text-sm">Loading...</p>
                  ) : filteredNoShow.length === 0 ? (
                    <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-sm text-gray-400">
                      No no-show appointments{q ? ' match your search' : ' on record'}.
                    </div>
                  ) : (
                    <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-50 overflow-hidden">
                      {filteredNoShow.map(a => (
                        <button key={a.id} onClick={() => openApptDetail(a)}
                          className="w-full flex items-center gap-3 px-5 py-3 text-left hover:bg-gray-50 transition-colors">
                          {a.pets?.photo_url
                            ? <img src={a.pets.photo_url} className="w-9 h-9 rounded-full object-cover flex-shrink-0" alt="" />
                            : <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-base flex-shrink-0">🐶</div>}
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-gray-800 truncate">{a.pets?.name ?? 'Pet'}{a.is_new_client && ' ⭐'} <span className="font-normal text-gray-400">· {a.clients?.name ?? a.client_phone}</span></p>
                            <p className="text-xs text-gray-500 truncate">{serviceMap[a.service] ?? a.service} · {formatDate(a.appointment_date)} · {a.appointment_time}</p>
                          </div>
                          {(() => {
                            const k = (a.client_phone || '').replace(/\D/g, '').slice(-10)
                            const cnt = k ? noShowAppts.filter(x => (x.client_phone || '').replace(/\D/g, '').slice(-10) === k).length : 1
                            const isBlocked = !!blockedEntryFor(a.client_phone)
                            return (
                              <>
                                <span className={`text-xs px-2 py-0.5 rounded-full font-semibold flex-shrink-0 ${cnt >= 2 ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-700'}`}>No-shows ×{cnt}</span>
                                {isBlocked
                                  ? <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-gray-800 text-white flex-shrink-0">🚫 Blocked</span>
                                  : <span role="button" tabIndex={0}
                                      onClick={e => { e.stopPropagation(); blockFromNoShow(a.client_phone, a.clients?.name, cnt) }}
                                      className="text-xs px-2 py-1 rounded-lg font-semibold border border-red-300 text-red-600 hover:bg-red-50 flex-shrink-0">🚫 Move to block list</span>}
                              </>
                            )
                          })()}
                          <span className="text-gray-300 text-lg flex-shrink-0">›</span>
                        </button>
                      ))}
                    </div>
                  )
                ) : (
                  loadingDeletedAppts ? (
                    <p className="text-gray-400 text-sm">Loading...</p>
                  ) : filteredDeleted.length === 0 ? (
                    <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-sm text-gray-400">
                      No deleted appointments{q ? ' match your search' : ' on record yet'}.
                    </div>
                  ) : (
                    <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-50 overflow-hidden">
                      {filteredDeleted.map(r => {
                        const a = r.appointment || {}
                        return (
                          <div key={r.id} className="flex items-center gap-3 px-5 py-3">
                            {a.pets?.photo_url
                              ? <img src={a.pets.photo_url} className="w-9 h-9 rounded-full object-cover flex-shrink-0 opacity-70" alt="" />
                              : <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-base flex-shrink-0 opacity-70">🐶</div>}
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold text-gray-700 truncate">{a.pets?.name ?? 'Pet'}{a.is_new_client && ' ⭐'} <span className="font-normal text-gray-400">· {a.clients?.name ?? r.client_phone ?? '—'}</span></p>
                              <p className="text-xs text-gray-500 truncate">
                                {a.service ? (serviceMap[a.service] ?? a.service) : '—'}
                                {a.appointment_date ? ` · ${formatDate(a.appointment_date)}` : ''}
                                {a.appointment_time ? ` · ${a.appointment_time}` : ''}
                              </p>
                            </div>
                            <span className="text-xs text-gray-400 flex-shrink-0 whitespace-nowrap">Deleted {new Date(r.deleted_at).toLocaleDateString()}</span>
                          </div>
                        )
                      })}
                    </div>
                  )
                )}
              </div>
            )
          })()}

          {/* ── BLOCK LIST 黑名單 ───────────────────────────────────────────── */}
          {tab === 'blocklist' && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <h2 className="text-lg font-bold text-gray-800 mb-1">🚫 Block List 黑名單</h2>
                <p className="text-xs text-gray-400 mb-4">
                  Blocked clients see “No dates available” when booking online, can’t self check-in at the kiosk (it says “Please see the front desk”), and get no automatic texts.
                  You’ll get a push notification if they try. Staff see a warning when booking them from here.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <input value={blockPhone} inputMode="tel" placeholder="Phone 電話"
                    onChange={e => {
                      const v = e.target.value
                      setBlockPhone(v)
                      if (v.replace(/\D/g, '').length >= 10) {
                        fetch(`/api/admin/blocklist?lookup=${encodeURIComponent(v)}`).then(r => r.json()).then(d => { setBlockName(d.name || '') }).catch(() => {})
                      } else setBlockName('')
                    }}
                    className="border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  <input value={blockName} onChange={e => setBlockName(e.target.value)} placeholder="Name 姓名 (auto-filled)"
                    className="border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  <input value={blkReason} onChange={e => setBlkReason(e.target.value)} placeholder="Reason 原因 (e.g. payment dispute)"
                    className="border border-gray-200 rounded-lg px-3 py-2 text-sm md:col-span-1" />
                  <button onClick={addToBlocklist} disabled={blockSaving}
                    className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg px-4 py-2">
                    {blockSaving ? 'Adding…' : '🚫 Add to block list'}
                  </button>
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <p className="text-sm font-semibold text-gray-700 mb-3">{blocklist.length} blocked</p>
                {blocklist.length === 0 ? (
                  <p className="text-sm text-gray-400">No one is on the block list.</p>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {blocklist.map(b => (
                      editBlkPhone === b.phone ? (
                      <div key={b.phone} className="py-3 flex flex-wrap items-center gap-2">
                        <span className="text-xs text-gray-500">{b.phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3')}</span>
                        <input value={editBlkName} onChange={e => setEditBlkName(e.target.value)} placeholder="Name 姓名"
                          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm w-44" />
                        <input value={editBlkReason} onChange={e => setEditBlkReason(e.target.value)} placeholder="Reason 原因"
                          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm flex-1 min-w-[200px]" />
                        <button onClick={saveBlockEdit} className="text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 px-3 py-1.5 rounded-lg">Save 儲存</button>
                        <button onClick={() => setEditBlkPhone(null)} className="text-xs font-semibold text-gray-600 border border-gray-200 hover:bg-gray-50 px-3 py-1.5 rounded-lg">Cancel</button>
                      </div>
                      ) : (
                      <div key={b.phone} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-gray-800">{b.name || 'Unknown'} <span className="font-normal text-gray-500">· {b.phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3')}</span></p>
                          {b.reason && <p className="text-xs text-red-600 mt-0.5">{b.reason}</p>}
                          <p className="text-[11px] text-gray-400 mt-0.5">Added {new Date(b.added_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}{b.added_by ? ` by ${b.added_by}` : ''}</p>
                          {(b.pets?.length ?? 0) > 0 && (
                            <div className="flex flex-wrap items-center gap-2 mt-2">
                              {b.pets!.map((p, i) => (
                                <span key={i} className="flex items-center gap-1.5 bg-gray-50 border border-gray-100 rounded-full pl-1 pr-2.5 py-0.5">
                                  {p.photo_url
                                    ? <img src={p.photo_url} className="w-6 h-6 rounded-full object-cover" alt="" />
                                    : <span className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center text-xs">🐶</span>}
                                  <span className="text-xs font-medium text-gray-700">{p.name}</span>
                                </span>
                              ))}
                            </div>
                          )}
                          {(() => {
                            const h = b.history || []
                            const done = h.filter(x => x.status === 'completed').length
                            const ns = h.filter(x => x.status === 'no_show').length
                            return (
                              <div className="mt-2">
                                <button onClick={() => setBlkHistoryOpen(blkHistoryOpen === b.phone ? null : b.phone)} className="text-xs font-semibold text-sky-700 hover:underline">
                                  {blkHistoryOpen === b.phone ? '▾' : '▸'} History 紀錄 · {done} completed{ns ? ` · ${ns} no-show` : ''} · {h.length} total
                                </button>
                                {blkHistoryOpen === b.phone && (
                                  <div className="mt-1.5 border border-gray-100 rounded-lg divide-y divide-gray-50 max-h-60 overflow-y-auto">
                                    {h.length === 0 ? <p className="text-xs text-gray-400 px-3 py-2">No appointments on record.</p> : h.map((x, i) => (
                                      <div key={i} className="px-3 py-1.5 flex items-center gap-2 text-xs">
                                        <span className="text-gray-500 w-28 flex-shrink-0">{formatDate(x.date)}{x.time ? ` · ${x.time}` : ''}</span>
                                        <span className="font-medium text-gray-800">{x.pet ?? 'Pet'}</span>
                                        <span className="text-gray-500 truncate flex-1">{serviceMap[x.service ?? ''] ?? x.service}</span>
                                        <span className={`px-2 py-0.5 rounded-full font-medium ${x.status === 'completed' ? 'bg-emerald-100 text-emerald-700' : x.status === 'no_show' ? 'bg-rose-100 text-rose-600' : 'bg-gray-100 text-gray-600'}`}>{x.status}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )
                          })()}
                        </div>
                        <div className="flex gap-2">
                          <button onClick={() => { setEditBlkPhone(b.phone); setEditBlkName(b.name || ''); setEditBlkReason(b.reason || '') }} className="text-xs font-semibold text-sky-700 border border-sky-200 hover:bg-sky-50 px-3 py-1.5 rounded-lg">Edit 編輯</button>
                          <button onClick={() => removeFromBlocklist(b)} className="text-xs font-semibold text-gray-600 border border-gray-200 hover:bg-gray-50 px-3 py-1.5 rounded-lg">Remove 移除</button>
                        </div>
                      </div>
                      )
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── SETTINGS ─────────────────────────────────────────────────── */}
          {tab === 'settings' && (
            <div className="max-w-3xl space-y-5">
              {settingsLoading ? <p className="text-gray-400">Loading...</p> : (
                <>
                  {/* ── BUSINESS HOURS ───────────────────────────────── */}
                  <div className="bg-white rounded-2xl border border-gray-200 p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="font-bold text-gray-800">Business Hours</h3>
                        <p className="text-xs text-gray-400 mt-0.5">Set which days and hours you accept appointments</p>
                      </div>
                      <button onClick={async () => {
                        try {
                          const responses = await Promise.all([
                            fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'open_days', value: JSON.stringify(openDays) }) }),
                            fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'open_time', value: openTime }) }),
                            fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'close_time', value: closeTime }) }),
                            fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'appointment_interval', value: String(appointmentInterval) }) }),
                          ])
                          for (let i = 0; i < responses.length; i++) {
                            if (!responses[i].ok) {
                              const error = await responses[i].json()
                              console.error(`Failed to save business hours setting ${i}:`, error)
                              alert(`Error saving business hours: ${error.error || 'Unknown error'}`)
                              return
                            }
                          }
                          console.log('✓ Business hours saved successfully')
                          setHoursSaved(true); setTimeout(() => setHoursSaved(false), 2000)
                        } catch (error) {
                          console.error('Failed to save business hours:', error)
                          alert(`Error saving business hours: ${error instanceof Error ? error.message : 'Unknown error'}`)
                        }
                      }} className={`text-sm font-semibold px-5 py-2 rounded-xl transition-colors ${hoursSaved ? 'bg-emerald-500 text-white' : 'bg-sky-700 hover:bg-sky-800 text-white'}`}>
                        {hoursSaved ? '✓ Saved!' : 'Save Hours'}
                      </button>
                    </div>
                    <div className="mb-4">
                      <p className="text-xs text-gray-500 font-medium mb-2">Open Days</p>
                      <div className="flex gap-2 flex-wrap">
                        {DAY_NAMES.map((day, idx) => (
                          <button key={idx} onClick={() => setOpenDays(prev => prev.includes(idx) ? prev.filter(d => d !== idx) : [...prev, idx].sort((a, b) => a - b))}
                            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${openDays.includes(idx) ? 'bg-sky-700 text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
                            {day}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 mb-4">
                      <div>
                        <p className="text-xs text-gray-500 font-medium mb-1.5">Opening Time</p>
                        <select value={openTime} onChange={e => setOpenTime(e.target.value)}
                          className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white">
                          {TIME_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-medium mb-1.5">Closing Time</p>
                        <select value={closeTime} onChange={e => setCloseTime(e.target.value)}
                          className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white">
                          {TIME_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500 font-medium mb-1.5">Appointment Interval</p>
                      <div className="flex gap-2">
                        {([15, 30] as const).map(val => (
                          <button key={val} onClick={() => setAppointmentInterval(val)}
                            className={`flex-1 py-2 rounded-xl text-sm font-semibold border transition-colors ${appointmentInterval === val ? 'bg-sky-700 text-white border-sky-700' : 'bg-gray-50 text-gray-600 border-gray-200 hover:border-sky-300'}`}>
                            Every {val} min
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* ── SERVICES & PRICING (merged) ──────────────────── */}
                  <div className="bg-white rounded-2xl border border-gray-200 p-5">
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <h3 className="font-bold text-gray-800">Services & Pricing</h3>
                        <p className="text-xs text-gray-400 mt-0.5">Name, duration, and price tiers per service</p>
                      </div>
                      <button onClick={saveServices}
                        className={`text-sm font-semibold px-5 py-2 rounded-xl transition-colors ${servicesSaved ? 'bg-emerald-500 text-white' : 'bg-sky-700 hover:bg-sky-800 text-white'}`}>
                        {servicesSaved ? '✓ Saved!' : 'Save Services'}
                      </button>
                    </div>

                    {/* Live preview: what booking page customers see */}
                    <div className="mb-4 bg-sky-50 border border-sky-100 rounded-xl px-4 py-2.5 flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-sky-500 shrink-0">👤 Customers see:</span>
                      {services.filter(s => s.visible !== false).length === 0
                        ? <span className="text-xs text-red-500 font-medium">⚠️ No services visible!</span>
                        : services.filter(s => s.visible !== false).map(s => (
                          <span key={s.id} className="text-xs bg-white border border-sky-200 text-sky-700 font-medium px-2 py-0.5 rounded-full">{s.name}</span>
                        ))
                      }
                    </div>
                    {(() => {
                      const ServiceCard = ({ svc, idx }: { svc: ServiceDef; idx: number }) => (
                        <div className="border border-gray-200 rounded-2xl overflow-hidden">
                          {/* Service header row */}
                          <div className="bg-gray-50 px-4 py-3 flex items-center gap-3">
                            <input type="text" value={svc.name}
                              onChange={e => setServices(prev => prev.map((s, i) => i === idx ? { ...s, name: e.target.value } : s))}
                              placeholder="Service name"
                              className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-sky-300 bg-white" />
                            {/* Move between catalogs */}
                            <button
                              onClick={() => setServices(prev => prev.map((s, i) => i === idx ? { ...s, category: s.category === 'addon' ? 'main' : 'addon' } : s))}
                              title="Move to the other catalog"
                              className="shrink-0 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-500 hover:border-gray-300 hover:bg-gray-100 transition-colors">
                              {svc.category === 'addon' ? '↑ Make main' : '↓ Make add-on'}
                            </button>
                            {/* Visibility toggle — auto-saves immediately to services JSON + hidden_service_ids list */}
                            <button
                              onClick={async () => {
                                const newVisible = svc.visible !== false ? false : true
                                const updated = services.map((s, i) => i === idx ? { ...s, visible: newVisible } : s)
                                setServices(updated)
                                try {
                                  // Save 1: update the services array with visible flag
                                  const r1 = await fetch('/api/admin/settings', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ key: 'services', value: JSON.stringify(updated) }),
                                  })
                                  const d1 = await r1.json()
                                  if (d1.error) throw new Error(d1.error)
                                  // Save 2: also write a standalone hidden_service_ids list (belt-and-suspenders)
                                  const hiddenIds = updated.filter(s => s.visible === false).map(s => s.id)
                                  const r2 = await fetch('/api/admin/settings', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ key: 'hidden_service_ids', value: JSON.stringify(hiddenIds) }),
                                  })
                                  const d2 = await r2.json()
                                  if (d2.error) throw new Error(d2.error)
                                  showToast(newVisible ? '👁 Now visible to customers' : '🔒 Hidden from booking page')
                                } catch {
                                  showToast('⚠️ Save failed — try again')
                                  // Revert state on failure
                                  setServices(services)
                                }
                              }}
                              title={svc.visible === false ? 'Admin only — customers cannot see this' : 'Visible to customers'}
                              className={`shrink-0 flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-colors ${
                                svc.visible === false
                                  ? 'bg-gray-100 border-gray-200 text-gray-400 hover:border-gray-300'
                                  : 'bg-sky-50 border-sky-200 text-sky-600 hover:bg-sky-100'
                              }`}>
                              {svc.visible === false ? '🔒 Admin only' : '👁 Customer'}
                            </button>
                            <button onClick={() => setServices(prev => prev.filter((_, i) => i !== idx))}
                              className="text-gray-300 hover:text-rose-500 text-2xl leading-none flex-shrink-0">×</button>
                          </div>
                          {/* Description */}
                          <div className="px-4 py-2.5 border-b border-gray-100">
                            <input type="text" value={svc.desc}
                              onChange={e => setServices(prev => prev.map((s, i) => i === idx ? { ...s, desc: e.target.value } : s))}
                              placeholder="Description shown on booking form…"
                              className="w-full text-sm text-gray-600 placeholder-gray-300 focus:outline-none" />
                          </div>
                          {/* Price tiers — each row has size label, price, and duration */}
                          <div className="px-4 py-3 space-y-2">
                            <div className="grid grid-cols-3 gap-2 mb-1">
                              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide col-span-1">Size</p>
                              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-center">Price</p>
                              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-center">Duration</p>
                            </div>
                            {(svc.tiers || []).map((tier, ti) => (
                              <div key={ti} className="grid grid-cols-3 gap-2 items-center">
                                <input type="text" value={tier.label}
                                  onChange={e => setServices(prev => prev.map((s, i) => i === idx ? { ...s, tiers: (s.tiers||[]).map((t, j) => j === ti ? { ...t, label: e.target.value } : t) } : s))}
                                  placeholder="e.g. Small (under 15 lbs)"
                                  className="border border-gray-100 rounded-lg px-3 py-1.5 text-sm bg-gray-50 focus:outline-none focus:ring-2 focus:ring-sky-200" />
                                <div className="flex items-center gap-1 border border-gray-200 rounded-lg px-2.5 py-1.5 bg-white">
                                  <span className="text-gray-400 text-xs">$</span>
                                  <input type="number" min="0" step="1" value={tier.price}
                                    onChange={e => setServices(prev => prev.map((s, i) => i === idx ? { ...s, tiers: (s.tiers||[]).map((t, j) => j === ti ? { ...t, price: e.target.value } : t) } : s))}
                                    placeholder="0"
                                    className="flex-1 text-sm text-right focus:outline-none bg-transparent text-gray-800 font-semibold min-w-0" />
                                </div>
                                <div className="flex items-center gap-1">
                                  <div className="flex-1 flex items-center gap-1 border border-gray-200 rounded-lg px-2.5 py-1.5 bg-white">
                                    <span className="text-gray-300 text-xs">⏱</span>
                                    <input type="text" value={tier.duration || ''}
                                      onChange={e => setServices(prev => prev.map((s, i) => i === idx ? { ...s, tiers: (s.tiers||[]).map((t, j) => j === ti ? { ...t, duration: e.target.value } : t) } : s))}
                                      placeholder="1 hr"
                                      className="flex-1 text-sm focus:outline-none bg-transparent text-gray-700 min-w-0" />
                                  </div>
                                  <button onClick={() => setServices(prev => prev.map((s, i) => i === idx ? { ...s, tiers: (s.tiers||[]).filter((_, j) => j !== ti) } : s))}
                                    className="text-gray-300 hover:text-rose-400 text-xl leading-none px-1">×</button>
                                </div>
                              </div>
                            ))}
                            <button onClick={() => setServices(prev => prev.map((s, i) => i === idx ? { ...s, tiers: [...(s.tiers||[]), { label: '', price: '', duration: '' }] } : s))}
                              className="text-xs text-sky-500 hover:text-sky-700 font-medium mt-1">
                              + Add size tier
                            </button>
                          </div>
                        </div>
                      )
                      return (
                        <>
                          {/* Main Services catalog */}
                          <div className="mb-6">
                            <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Main Services</p>
                            <div className="space-y-4">
                              {services.map((svc, idx) => inferServiceCategory(svc) === 'main'
                                ? <ServiceCard key={svc.id} svc={svc} idx={idx} /> : null)}
                            </div>
                            <button onClick={() => setServices(prev => [...prev, { id: `service_${Date.now()}`, name: '', desc: '', price: '', tiers: DEFAULT_TIERS.map(t => ({...t})), category: 'main' }])}
                              className="w-full mt-4 border-2 border-dashed border-sky-200 hover:border-sky-400 text-sky-500 hover:text-sky-600 font-semibold py-2.5 rounded-xl text-sm transition-colors">
                              + Add Main Service
                            </button>
                          </div>

                          {/* Add-on Services catalog */}
                          <div>
                            <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Add-on Services</p>
                            <div className="space-y-4">
                              {services.map((svc, idx) => inferServiceCategory(svc) === 'addon'
                                ? <ServiceCard key={svc.id} svc={svc} idx={idx} /> : null)}
                            </div>
                            <button onClick={() => setServices(prev => [...prev, { id: `service_${Date.now()}`, name: '', desc: '', price: '', tiers: [{ label: 'Standard', price: '', duration: '' }], category: 'addon' }])}
                              className="w-full mt-4 border-2 border-dashed border-gray-200 hover:border-gray-400 text-gray-500 hover:text-gray-600 font-semibold py-2.5 rounded-xl text-sm transition-colors">
                              + Add Add-on Service
                            </button>
                          </div>
                        </>
                      )
                    })()}
                  </div>

                  {/* ── STAFF ───────────────────────────────────── */}
                  <div className="bg-white rounded-2xl border border-gray-200 p-5">
                    <h3 className="font-bold text-gray-800 mb-1">Staff</h3>
                    <p className="text-xs text-gray-400 mb-4">Manage your groomers and staff</p>
                    <div className="flex gap-2 mb-4">
                      <input type="text" placeholder="Staff name" value={newStaffName}
                        onChange={e => setNewStaffName(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && addStaff()}
                        className="flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300" />
                      <select value={newStaffRole} onChange={e => setNewStaffRole(e.target.value)}
                        className="border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300">
                        <option value="groomer">Groomer</option>
                        
                        <option value="receptionist">Receptionist</option>
                        <option value="manager">Manager</option>
                      </select>
                      <button onClick={addStaff} disabled={!newStaffName.trim()}
                        className="bg-sky-700 hover:bg-sky-800 disabled:opacity-40 text-white font-semibold px-4 rounded-xl text-sm transition-colors">
                        Add
                      </button>
                    </div>
                    {staff.length === 0
                      ? <p className="text-sm text-gray-400 text-center py-3">No staff added yet</p>
                      : <div className="space-y-2">
                          {staff.map(member => (
                            <div key={member.id} className={`flex items-center justify-between p-3 rounded-xl border ${member.is_active ? 'border-gray-100 bg-gray-50' : 'border-gray-100 bg-white opacity-50'}`}>
                              <div>
                                <p className="font-medium text-gray-800 text-sm">{member.name}</p>
                                <p className="text-xs text-gray-400 capitalize">{member.role}</p>
                              </div>
                              <button onClick={() => toggleStaff(member.id, !member.is_active)}
                                className={`text-xs font-medium px-3 py-1.5 rounded-full transition-colors ${
                                  member.is_active ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                                }`}>
                                {member.is_active ? 'Deactivate' : 'Reactivate'}
                              </button>
                            </div>
                          ))}
                        </div>
                    }
                  </div>

                  <div className="bg-white rounded-2xl border border-gray-200 p-5">
                    <h3 className="font-bold text-gray-800 mb-3">Days Off / Blocked Dates</h3>
                    <div className="flex gap-3 mb-4">
                      <input type="date" value={newBlockDate} onChange={e=>setNewBlockDate(e.target.value)}
                        className="border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300" />
                      <input type="text" placeholder="Reason (optional)" value={newBlockReason} onChange={e=>setNewBlockReason(e.target.value)}
                        className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300" />
                      <button onClick={async()=>{
                        if(!newBlockDate)return
                        await fetch('/api/admin/blocked-dates',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({date:newBlockDate,reason:newBlockReason||null})})
                        setNewBlockDate(''); setNewBlockReason(''); fetchSettings()
                      }} disabled={!newBlockDate}
                        className="bg-rose-500 hover:bg-rose-600 disabled:opacity-40 text-white font-semibold px-4 py-2 rounded-xl text-sm">
                        Block Date
                      </button>
                    </div>
                    {blockedDates.length===0
                      ? <p className="text-sm text-gray-400">No blocked dates</p>
                      : <div className="space-y-2">
                          {blockedDates.map(bd=>(
                            <div key={bd.date} className="flex items-center justify-between bg-rose-50 border border-rose-100 rounded-xl px-4 py-2.5">
                              <div>
                                <p className="font-medium text-gray-800 text-sm">{new Date(bd.date+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'})}</p>
                                {bd.reason && <p className="text-xs text-gray-500">{bd.reason}</p>}
                              </div>
                              <button onClick={async()=>{
                                await fetch('/api/admin/blocked-dates',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({date:bd.date})})
                                fetchSettings()
                              }} className="text-xs text-rose-500 hover:text-rose-700 font-medium">Remove</button>
                            </div>
                          ))}
                        </div>
                    }
                  </div>

                  {/* ── TAGS ───────────────────────────────────────── */}
                  <div className="bg-white rounded-2xl border border-gray-200 p-5">
                    <div className="mb-4">
                      <h3 className="font-bold text-gray-800">🏷️ Tags</h3>
                      <p className="text-xs text-gray-400 mt-0.5">Create color-coded tags to categorize pets (e.g. Aggressive, Senior, Matted). Tags help you filter and research your clients.</p>
                    </div>

                    {/* Create tag form */}
                    <div className="bg-sky-50 border border-sky-100 rounded-xl p-3 mb-4 space-y-2">
                      <p className="text-xs font-semibold text-sky-700">New tag</p>
                      <input
                        placeholder="Tag name (e.g. Aggressive, Senior)"
                        value={newTagName}
                        onChange={e => setNewTagName(e.target.value)}
                        className="w-full border border-sky-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300"
                      />
                      <div>
                        <p className="text-xs text-gray-500 mb-1">Color</p>
                        <div className="flex flex-wrap gap-1.5">
                          {['sky','rose','amber','violet','emerald','teal','pink','gray','indigo','orange'].map(c => {
                            const swatch: Record<string,string> = {
                              sky:'bg-sky-500', rose:'bg-rose-500', amber:'bg-amber-500', violet:'bg-violet-500',
                              emerald:'bg-emerald-500', teal:'bg-teal-500', pink:'bg-pink-500', gray:'bg-gray-500',
                              indigo:'bg-indigo-500', orange:'bg-orange-500',
                            }
                            return (
                              <button
                                key={c}
                                type="button"
                                onClick={() => setNewTagColor(c)}
                                className={`w-7 h-7 rounded-full ${swatch[c]} ${newTagColor === c ? 'ring-2 ring-offset-2 ring-sky-600' : ''}`}
                                title={c}
                              />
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

                    {/* Existing tags list */}
                    {tags.length === 0
                      ? <p className="text-sm text-gray-400">No tags yet. Add one above.</p>
                      : <div className="flex flex-wrap gap-2">
                          {tags.map(tag => {
                            const tagStyle: Record<string,string> = {
                              sky:'bg-sky-100 text-sky-700 border-sky-200',
                              rose:'bg-rose-100 text-rose-700 border-rose-200',
                              amber:'bg-amber-100 text-amber-700 border-amber-200',
                              violet:'bg-violet-100 text-violet-700 border-violet-200',
                              emerald:'bg-emerald-100 text-emerald-700 border-emerald-200',
                              teal:'bg-teal-100 text-teal-700 border-teal-200',
                              pink:'bg-pink-100 text-pink-700 border-pink-200',
                              gray:'bg-gray-100 text-gray-700 border-gray-200',
                              indigo:'bg-indigo-100 text-indigo-700 border-indigo-200',
                              orange:'bg-orange-100 text-orange-700 border-orange-200',
                            }
                            return (
                              <div key={tag.id} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm font-medium ${tagStyle[tag.color] || tagStyle.sky}`}>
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
                            )
                          })}
                        </div>}
                  </div>
                </>
              )}
            </div>
          )}

        </div>
      </div>

      {/* ── Deleted Clients (snapshot log kept whenever a client is removed) ── */}
      {showDeletedClients && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setShowDeletedClients(false)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 flex-shrink-0">
              <h3 className="font-bold text-gray-800">🗑️ Deleted Clients</h3>
              <button onClick={() => setShowDeletedClients(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-400 text-lg">×</button>
            </div>
            <div className="px-5 pt-3 flex-shrink-0">
              <input
                type="text" placeholder="Search by name or phone…"
                value={deletedClientsSearch}
                onChange={e => setDeletedClientsSearch(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 mb-3"
              />
            </div>
            <div className="overflow-y-auto flex-1 px-5 pb-5 space-y-2">
              {loadingDeletedClients ? (
                <p className="text-sm text-gray-400 text-center py-8">Loading…</p>
              ) : (() => {
                const q = deletedClientsSearch.trim().toLowerCase()
                const qDigits = deletedClientsSearch.replace(/\D/g, '')
                const filtered = deletedClientsData.filter(r => {
                  if (!q) return true
                  const name = (r.client?.name || '').toLowerCase()
                  const phoneDigits = (r.phone || '').replace(/\D/g, '')
                  return name.includes(q) || (qDigits && phoneDigits.includes(qDigits))
                })
                if (filtered.length === 0) return <p className="text-sm text-gray-400 text-center py-8">No deleted clients found</p>
                return filtered.map(r => {
                  const isExpanded = expandedDeletedId === r.id
                  const pets = r.pets || []
                  const appts = r.appointments || []
                  return (
                    <div key={r.id} className="border border-gray-200 rounded-xl overflow-hidden">
                      <button
                        onClick={() => setExpandedDeletedId(isExpanded ? null : r.id)}
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50 text-left">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-gray-800 truncate">{r.client?.name || r.phone}</p>
                          <p className="text-xs text-gray-400">{r.phone} · {pets.length} pet{pets.length === 1 ? '' : 's'} · {appts.length} appt{appts.length === 1 ? '' : 's'}</p>
                        </div>
                        <span className="text-xs text-gray-400 flex-shrink-0 whitespace-nowrap">
                          Deleted {new Date(r.deleted_at).toLocaleDateString()} {isExpanded ? '▲' : '▼'}
                        </span>
                      </button>
                      {isExpanded && (
                        <div className="border-t border-gray-100 px-4 py-3 bg-gray-50 space-y-3 text-sm">
                          <div>
                            <p className="text-xs font-bold uppercase text-gray-400 mb-1">Client Info</p>
                            <p className="text-gray-700">Name: {r.client?.name || '—'}</p>
                            <p className="text-gray-700">Phone: {r.phone}</p>
                            {r.client?.email && <p className="text-gray-700">Email: {r.client.email}</p>}
                            {r.client?.address && <p className="text-gray-700">Address: {r.client.address}</p>}
                          </div>
                          {pets.length > 0 && (
                            <div>
                              <p className="text-xs font-bold uppercase text-gray-400 mb-1">Pets</p>
                              {pets.map(p => (
                                <p key={p.id} className="text-gray-700">🐾 {p.name}{p.breed ? ` (${p.breed})` : ''}{p.weight ? ` · ${p.weight}` : ''}</p>
                              ))}
                            </div>
                          )}
                          {appts.length > 0 && (
                            <div>
                              <p className="text-xs font-bold uppercase text-gray-400 mb-1">Appointments ({appts.length})</p>
                              {appts.slice(0, 10).map(a => (
                                <p key={a.id} className="text-gray-700">{a.appointment_date} · {a.service}{a.payment_amount ? ` · $${a.payment_amount}` : ''}</p>
                              ))}
                              {appts.length > 10 && <p className="text-gray-400 text-xs">+ {appts.length - 10} more</p>}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
