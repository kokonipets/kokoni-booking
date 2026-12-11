'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { TagPill, TagPicker, type Tag as PetTag } from '@/lib/tags'
import { readAuthRaw, clearAuth } from '@/lib/authStorage'
import { commissionableAmount, helperCut, stackedCoupons, restoreCoupons, promoCouponFor, ratesOn } from '@/lib/commission'
import { displayName } from '@/lib/staff-name'

type Appointment = {
  id: string
  client_phone: string
  service: string
  appointment_date: string
  appointment_time: string
  status: string
  grooming_status: string | null
  groomer_confirmed?: boolean | null
  created_at?: string | null
  confirmed_at?: string | null
  assigned_groomer: string | null
  assigned_bather: string | null
  helper_groomer?: string | null
  helper_pay_type?: string | null
  helper_flat_amount?: number | string | null
  helper_commission_percent?: number | string | null
  helper_tip_percent?: number | string | null
  helper_status?: string | null
  clients: { name: string; phone: string; email: string | null } | null
  pets: { id?: string; name: string; breed: string | null; weight: string | null; photo_url: string | null } | null
  notes_list?: { id: string; text: string; author?: string; price?: string; is_addon?: boolean }[] | null
  notes?: string | null
  payment_amount?: string | null
  size_tier?: string | null
  payment_method?: string | null
  payment_status?: string | null
  tip_amount?: string | null
  checked_in_at?: string | null
  grooming_started_at?: string | null
  grooming_finished_at?: string | null
  checked_out_at?: string | null
  is_new_client?: boolean | null
  grooming_quality?: {
    groomer_diary?: string | null
    groomer_diary_english?: string | null
    groomer_diary_traditional?: string | null
    groomer_diary_simplified?: string | null
    groomer_diary_author?: string | null
    groomer_diary_updated_at?: string | null
    supervisor_note?: string | null
    supervisor_note_author?: string | null
    supervisor_note_updated_at?: string | null
    [key: string]: unknown
  } | null
}

type AuthUser = {
  id: string
  staff_id: string
  name: string
  role: string
  email: string
  pay_type?: 'hourly' | 'salary'
  hourly_rate?: number
  commission_percent?: number
  tip_percent?: number
  permissions?: Record<string, boolean>
}

type NavKey = 'today' | 'pending' | 'calendar' | 'earnings' | 'payroll'

const TIME_OPTIONS = [
  '7:00 AM', '7:15 AM', '7:30 AM', '7:45 AM',
  '8:00 AM', '8:15 AM', '8:30 AM', '8:45 AM',
  '9:00 AM', '9:15 AM', '9:30 AM', '9:45 AM',
  '10:00 AM', '10:15 AM', '10:30 AM', '10:45 AM',
  '11:00 AM', '11:15 AM', '11:30 AM', '11:45 AM',
  '12:00 PM', '12:15 PM', '12:30 PM', '12:45 PM',
  '1:00 PM', '1:15 PM', '1:30 PM', '1:45 PM',
  '2:00 PM', '2:15 PM', '2:30 PM', '2:45 PM',
  '3:00 PM', '3:15 PM', '3:30 PM', '3:45 PM',
  '4:00 PM', '4:15 PM', '4:30 PM', '4:45 PM',
  '5:00 PM', '5:15 PM', '5:30 PM', '5:45 PM',
  '6:00 PM', '6:15 PM', '6:30 PM', '6:45 PM',
  '7:00 PM', '7:15 PM', '7:30 PM', '7:45 PM',
  '8:00 PM',
]

const WEIGHT_OPTIONS = ['Small (under 15 lbs)', 'Medium (10-25 lbs)', 'Large (25-60 lbs)', 'XLarge (60+ lbs)']

// ─── Quality Check Config (Bilingual EN / ZH) ─────────────────────────────
const QUALITY_CHECK_ITEMS = [
  { key: 'nails_trimmed',   emoji: '✂️',  en: 'Nails Trimmed',   zh: '剪指甲' },
  { key: 'ears_cleaned',    emoji: '👂',  en: 'Ears Cleaned',    zh: '清耳朵' },
  { key: 'tangles_free',    emoji: '🪮',  en: 'Tangles Free',    zh: '無毛結' },
  { key: 'sanitary_trim',   emoji: '🧼',  en: 'Sanitary Trim',   zh: '衛生修剪' },
  { key: 'paw_pad_trim',    emoji: '🐾',  en: 'Paw Pad Trim',    zh: '腳掌修剪' },
  { key: 'perfume_spray',   emoji: '🌸',  en: 'Perfume Spray',   zh: '噴香水' },
] as const
type QualityCheckKey = typeof QUALITY_CHECK_ITEMS[number]['key']
const EMPTY_QUALITY_CHECKS = (): Record<QualityCheckKey, boolean> => ({
  nails_trimmed: false, ears_cleaned: false, tangles_free: false,
  sanitary_trim: false, paw_pad_trim: false, perfume_spray: false,
})

// ─── Health Check Config (Bilingual EN / ZH) ──────────────────────────────
const HEALTH_CHECK_SECTIONS = [
  {
    key: 'eyes', emoji: '👁️', label: 'Eyes', labelZh: '眼睛',
    issues: [
      { key: 'redness_swelling',   en: 'Redness / Swelling',         zh: '紅腫' },
      { key: 'tear_duct',          en: 'Tear duct inflammation',      zh: '淚腺發炎' },
      { key: 'cant_open',          en: "Can't open eyes",             zh: '眼睛睜不開' },
      { key: 'visible_wound',      en: 'Visible wound',               zh: '有可見的傷口' },
    ],
  },
  {
    key: 'ears', emoji: '👂', label: 'Ears', labelZh: '耳朵',
    issues: [
      { key: 'severe_odor',        en: 'Severe odor inside',          zh: '裡面有嚴重臭味' },
      { key: 'redness_swelling',   en: 'Redness / Swelling',         zh: '紅腫' },
      { key: 'very_dirty',         en: 'Very dirty inside',           zh: '裡面非常髒' },
      { key: 'visible_wound',      en: 'Visible wound',               zh: '有可見的傷口' },
    ],
  },
  {
    key: 'nose', emoji: '👃', label: 'Nose', labelZh: '鼻子',
    issues: [
      { key: 'visible_wound',      en: 'Visible wound',               zh: '有可見的傷口' },
    ],
  },
  {
    key: 'mouth', emoji: '😬', label: 'Mouth / Teeth', labelZh: '嘴巴/牙齒',
    issues: [
      { key: 'visible_wound',      en: 'Visible wound',               zh: '有可見的傷口' },
      { key: 'bad_breath',         en: 'Severe bad breath',           zh: '嚴重口臭' },
    ],
  },
  {
    key: 'paws', emoji: '🐾', label: 'Paw Pads', labelZh: '腳掌',
    issues: [
      { key: 'visible_wound',      en: 'Visible wound',               zh: '有可見的傷口' },
    ],
  },
  {
    key: 'skin', emoji: '🧴', label: 'Skin & Coat', labelZh: '皮膚/毛髮',
    issues: [
      { key: 'visible_wound',      en: 'Visible wound',               zh: '有可見的傷口' },
      { key: 'bumps_etc',          en: 'Bumps, matting, hot spots, parasites', zh: '腫塊、毛結、熱點、寄生蟲' },
    ],
  },
] as const

type HealthCheckKey = typeof HEALTH_CHECK_SECTIONS[number]['key']
const EMPTY_HEALTH_CHECKS = (): Record<HealthCheckKey, string[]> => ({
  eyes: [], ears: [], nose: [], mouth: [], paws: [], skin: [],
})

const DOG_BREEDS_G = [
  'Affenpinscher','Afghan Hound','Airedale Terrier','Akita','Alaskan Malamute',
  'American Bulldog','American Eskimo Dog','American Pit Bull Terrier','Australian Cattle Dog',
  'Australian Shepherd','Australian Terrier','Basenji','Basset Hound','Beagle',
  'Bearded Collie','Belgian Malinois','Bernese Mountain Dog','Bichon Frise','Bloodhound',
  'Border Collie','Border Terrier','Boston Terrier','Boxer','Brittany','Brussels Griffon',
  'Bull Terrier','Bulldog','Bullmastiff','Cairn Terrier','Cavalier King Charles Spaniel',
  'Chihuahua','Chinese Crested','Chow Chow','Cockapoo','Cocker Spaniel','Collie','Corgi',
  'Dachshund','Dalmatian','Doberman Pinscher','Doodle','French Bulldog','German Shepherd',
  'German Shorthaired Pointer','Golden Retriever','Goldendoodle','Great Dane','Great Pyrenees',
  'Greyhound','Havanese','Irish Setter','Italian Greyhound','Jack Russell Terrier',
  'Labradoodle','Labrador Retriever','Lhasa Apso','Maltese','Maltipoo','Mastiff',
  'Miniature Pinscher','Miniature Schnauzer','Mixed Breed','Newfoundland','Old English Sheepdog',
  'Papillon','Pekingese','Pembroke Welsh Corgi','Pit Bull','Pomeranian','Pomsky','Poodle',
  'Portuguese Water Dog','Pug','Rottweiler','Saint Bernard','Samoyed','Schnauzer',
  'Scottish Terrier','Shetland Sheepdog','Shiba Inu','Shih Tzu','Siberian Husky',
  'Silky Terrier','Soft Coated Wheaten Terrier','Staffordshire Bull Terrier',
  'Toy Poodle','Vizsla','Weimaraner','Welsh Corgi','West Highland White Terrier',
  'Whippet','Wire Fox Terrier','Yorkshire Terrier',
]

function BreedInputG({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const suggestions = value.length >= 2 ? DOG_BREEDS_G.filter(b => b.toLowerCase().includes(value.toLowerCase())).slice(0, 7) : []
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])
  return (
    <div ref={ref} className="relative flex-1">
      <input type="text" value={value} onChange={e => { onChange(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
        placeholder="Breed" autoComplete="off" className={className} />
      {open && suggestions.length > 0 && (
        <ul className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
          {suggestions.map(b => (
            <li key={b} onMouseDown={e => { e.preventDefault(); onChange(b); setOpen(false) }}
              className="px-3 py-2 text-sm text-gray-700 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer">{b}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

const SERVICE_LABELS: Record<string, string> = {
  simply_cute: 'Simply Cute',
  bath_brush: 'Bath & Brush',
  asian_fusion: 'Asian Fusion Style',
}

// Current time in the salon's timezone (Pacific/LA), as a Date whose local
// getters report LA wall-clock values — so earnings "today" is correct even
// when the device is in another timezone.
function salonNow(): Date {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date())
  const g = (t: string) => p.find(x => x.type === t)?.value ?? '00'
  const h = g('hour') === '24' ? '00' : g('hour')
  return new Date(+g('year'), +g('month') - 1, +g('day'), +h, +g('minute'), +g('second'))
}

// "Wylie" and "Wylie Shen" are the same person (staff are matched on first name here)
function sameStaffName(a?: string | null, b?: string | null) {
  const f = (x?: string | null) => (x ?? '').trim().split(/\s+/)[0].toLowerCase()
  return !!f(a) && f(a) === f(b)
}

function formatDate(d: string) {
  return new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

function formatTime(time: string) {
  // Already in 12-hour format (e.g. "10:45 AM") — return as-is
  if (time.toUpperCase().includes('AM') || time.toUpperCase().includes('PM')) return time.trim()
  const [h, m] = time.split(':')
  const hour = parseInt(h)
  const period = hour >= 12 ? 'PM' : 'AM'
  const displayHour = hour % 12 || 12
  return `${displayHour}:${m} ${period}`
}

function formatRequestedAt(isoStr?: string | null) {
  if (!isoStr) return null
  const d = new Date(isoStr)
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Los_Angeles' })
}

export default function GroomerDashboard() {
  const router = useRouter()
  const [user, setUser] = useState<AuthUser | null>(null)
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<NavKey>('today')
  // Payroll statements the admin has sent to this groomer
  type SentStatement = { id: string; period_start: string; period_end: string; pay_date: string | null; total_pay: number | string; sent_at: string; summary: { appts?: number; revenue?: number; commission?: number; tips?: number; tipShare?: number; commRate?: number; tipRate?: number; assistOut?: number; assistIn?: number } | null }
  const [sentStatements, setSentStatements] = useState<SentStatement[]>([])
  const [sentLoading, setSentLoading] = useState(false)
  const [sentError, setSentError] = useState('')
  const [openStatementId, setOpenStatementId] = useState<string | null>(null)
  const [pdfBusyId, setPdfBusyId] = useState<string | null>(null)
  // Which statements this groomer has already looked at (per device)
  const [seenPayrollIds, setSeenPayrollIds] = useState<string[] | null>(null)
  const [newPayrollIds, setNewPayrollIds] = useState<string[]>([])
  const payrollSeenKey = `kokoni_payroll_seen_${(user?.name || '').trim().split(/\s+/)[0]?.toLowerCase() || 'x'}`
  useEffect(() => {
    if (!user?.name) return
    try { setSeenPayrollIds(JSON.parse(localStorage.getItem(payrollSeenKey) || '[]')) } catch { setSeenPayrollIds([]) }
  }, [user?.name, payrollSeenKey])
  // Load sent statements on open, when switching tabs, and every minute (so the red badge shows up on its own)
  useEffect(() => {
    if (!user?.name) return
    let cancelled = false
    const load = (showSpinner: boolean) => {
      if (showSpinner) { setSentLoading(true); setSentError('') }
      fetch(`/api/groomer/payroll-statements?staff_name=${encodeURIComponent(user.name)}`, { cache: 'no-store' })
        .then(r => r.json())
        .then(d => { if (!cancelled) { if (d.error) { if (showSpinner) setSentError(d.error) } else setSentStatements(d.statements ?? []) } })
        .catch(() => { if (!cancelled && showSpinner) setSentError('Could not load payroll statements') })
        .finally(() => { if (!cancelled && showSpinner) setSentLoading(false) })
    }
    load(activeTab === 'payroll')
    const t = setInterval(() => load(false), 60000)
    return () => { cancelled = true; clearInterval(t) }
  }, [activeTab, user?.name])
  const payrollUnread = seenPayrollIds ? sentStatements.filter(st => !seenPayrollIds.includes(st.id)).length : 0
  // Opening the Payroll tab clears the badge (cards that were new keep a small "New" tag for this visit)
  useEffect(() => {
    if (activeTab !== 'payroll' || !seenPayrollIds || sentStatements.length === 0) return
    const unseen = sentStatements.map(st => st.id).filter(id => !seenPayrollIds.includes(id))
    if (unseen.length === 0) return
    setNewPayrollIds(prev => Array.from(new Set([...prev, ...unseen])))
    const next = Array.from(new Set([...seenPayrollIds, ...unseen]))
    setSeenPayrollIds(next)
    try { localStorage.setItem(payrollSeenKey, JSON.stringify(next)) } catch { /* ignore */ }
  }, [activeTab, sentStatements, seenPayrollIds, payrollSeenKey])
  const prevPendingCountRef = useRef<number | null>(null)
  const [updateLoading, setUpdateLoading] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [earningsRange, setEarningsRange] = useState<'today' | 'week' | 'this_payroll' | 'next_payroll' | 'last_payroll' | 'month' | 'year'>('today')
  const [showEarnDetail, setShowEarnDetail] = useState(false)
  const [myRates, setMyRates] = useState<{ commission_percent: number; tip_percent: number; rate_history?: { effective_from: string; commission_percent: number; tip_percent: number }[] } | null>(null)
  const [todayFilter, setTodayFilter] = useState<'all' | 'mine' | 'assist'>('all')
  const [calendarMonth, setCalendarMonth] = useState(new Date())
  const [calendarSelected, setCalendarSelected] = useState<string | null>(null)
  // Store days off (weekly closed days + specific closed dates) so the calendar can mark them "Closed"
  const [storeOpenDays, setStoreOpenDays] = useState<number[] | null>(null)
  const [storeSpecialOpen, setStoreSpecialOpen] = useState<string[]>([])
  const [storeBlockedDates, setStoreBlockedDates] = useState<string[]>([])
  const isStoreClosed = (dateStr: string) => {
    if (storeBlockedDates.includes(dateStr)) return true
    if (!storeOpenDays) return false
    const dow = new Date(dateStr + 'T12:00:00').getDay()
    return !storeOpenDays.includes(dow) && !storeSpecialOpen.includes(dateStr)
  }
  const selectedDayPanelRef = useRef<HTMLDivElement>(null)
  const [calView, setCalView] = useState<'3day' | 'week' | 'month'>('month')
  const [selectedAppt, setSelectedAppt] = useState<Appointment | null>(null)
  // When true, the popup is showing a past visit opened from history — view only, no editing.
  const [popupReadOnly, setPopupReadOnly] = useState(false)
  // Popup editing states
  const [popupServiceVal, setPopupServiceVal] = useState('')
  const [popupChangingService, setPopupChangingService] = useState(false)
  const [savingPopupServiceChange, setSavingPopupServiceChange] = useState(false)
  const [popupBasePrice, setPopupBasePrice] = useState('')
  const [popupBaseTier, setPopupBaseTier] = useState('')
  const [popupAddOns, setPopupAddOns] = useState<{id:string;name:string;price:string}[]>([])
  const [popupAddonDraft, setPopupAddonDraft] = useState({ text: '', price: '' })
  const [popupTotalSaved, setPopupTotalSaved] = useState(false)
  const [popupDiscount, setPopupDiscount] = useState(false)
  const [popupIsFirstTime, setPopupIsFirstTime] = useState(false)
  // Past visits reuse the same Appointment shape so clicking one can reopen it
  // in this same popup (openApptPopup below).
  const [petHistory, setPetHistory] = useState<Appointment[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  // The appointment the popup was originally opened for — lets us jump back
  // to "today's" visit after drilling into one or more read-only past visits.
  const [popupHomeAppt, setPopupHomeAppt] = useState<Appointment | null>(null)
  type Coupon = { id: string; name: string; code: string | null; discount_type: 'percent' | 'fixed'; discount_value: number; active: boolean; first_visit_only?: boolean; discount_bearer?: 'store' | 'groomer' | 'split' }
  const [availableCoupons, setAvailableCoupons] = useState<Coupon[]>([])
  const [popupCouponId, setPopupCouponId] = useState<string | null>(null)
  const [popupCouponId2, setPopupCouponId2] = useState<string | null>(null) // optional second (stacked) coupon
  const [savingPopupPayment, setSavingPopupPayment] = useState(false)
  const [popupPriceNote, setPopupPriceNote] = useState('')
  const [editingPopupNote, setEditingPopupNote] = useState(false)
  const [popupNoteText, setPopupNoteText] = useState('')
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [editingNoteText, setEditingNoteText] = useState('')
  const [savingEditNote, setSavingEditNote] = useState(false)
  const [popupNoteTranslations, setPopupNoteTranslations] = useState<{ english: string; traditional: string; simplified: string; detected: string } | null>(null)
  const [translatingPopupNote, setTranslatingPopupNote] = useState(false)
  const [savingPopupNote, setSavingPopupNote] = useState(false)
  // 'none' | 'staff-new' (adding new groomer note) | 'customer-edit' (editing customer request)
  const [noteEditorMode, setNoteEditorMode] = useState<'none' | 'staff-new' | 'customer-edit'>('none')
  const noteTranslateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const noteIsComposingRef = useRef(false)
  const noteInputRef = useRef<HTMLTextAreaElement>(null)
  // Editing the internal groomer diary note from the appointment popup — kept available
  // even after checkout/payment, since groomers sometimes need to add/fix a note afterward.
  const [editingGroomerDiary, setEditingGroomerDiary] = useState(false)
  const [popupGroomerDiaryText, setPopupGroomerDiaryText] = useState('')
  const [popupGroomerDiaryTranslations, setPopupGroomerDiaryTranslations] = useState<{ english: string; traditional: string; simplified: string; detected: string } | null>(null)
  const [translatingPopupGroomerDiary, setTranslatingPopupGroomerDiary] = useState(false)
  const [savingPopupGroomerDiary, setSavingPopupGroomerDiary] = useState(false)
  const popupGroomerDiaryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const apptPopupBodyRef = useRef<HTMLDivElement>(null)
  const [popupPetName, setPopupPetName] = useState('')
  const [editingPetInfo, setEditingPetInfo] = useState(false)
  const [popupBreed, setPopupBreed] = useState('')
  const [popupWeight, setPopupWeight] = useState('')
  const [popupPetTags, setPopupPetTags] = useState<PetTag[]>([])
  const [savingPetInfo, setSavingPetInfo] = useState(false)
  const [uploadingPetId, setUploadingPetId] = useState<string | null>(null)
  const [uploadDonePetId, setUploadDonePetId] = useState<string | null>(null)
  const [petPhotoLightbox, setPetPhotoLightbox] = useState<{ petId: string; url: string; name?: string } | null>(null)

  const uploadPetPhotoPopup = async (petId: string, file: File) => {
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
        setAppointments(prev => prev.map(a =>
          a.pets?.id === petId ? { ...a, pets: a.pets ? { ...a.pets, photo_url: data.url } : a.pets } : a
        ))
        setSelectedAppt(prev => prev && prev.pets?.id === petId ? { ...prev, pets: prev.pets ? { ...prev.pets, photo_url: data.url } : prev.pets } : prev)
        setUploadDonePetId(petId)
        setTimeout(() => setUploadDonePetId(null), 2000)
        showToast('✓ Photo updated')
      } else {
        showToast('⚠️ Upload failed')
      }
    } catch { showToast('⚠️ Upload error') }
    finally { setUploadingPetId(null) }
  }
  // Service definitions loaded from settings (for tier/size pricing)
  const [serviceDefs, setServiceDefs] = useState<{id:string;name:string;tiers:{label:string;price:string;duration?:string}[];visible?:boolean;category?:'main'|'addon'}[]>([])
  // Older saved services predate the category field — infer it the same way admin/desk does.
  const inferServiceCategory = (s: { id: string; name?: string; category?: 'main' | 'addon' }): 'main' | 'addon' => {
    if (s.category === 'main' || s.category === 'addon') return s.category
    if (s.id === 'simply_cute' || s.id === 'bath_brush' || s.id === 'asian_fusion') return 'main'
    if (/starting from/i.test(s.name ?? '')) return 'main'
    return 'addon'
  }
  // Dynamic lookup: static labels + anything added via Settings
  const serviceMap: Record<string, string> = {
    ...SERVICE_LABELS,
    ...Object.fromEntries(serviceDefs.filter(s => s.name).map(s => [s.id, s.name])),
  }
  // All staff for assignment dropdowns
  const [allStaff, setAllStaff] = useState<string[]>([])
  // Helper (partner) groomer — appointments where I'm the helper, plus the add/edit form state
  const [helperAppts, setHelperAppts] = useState<Appointment[]>([])
  const [helperEditing, setHelperEditing] = useState(false)
  const [helperName, setHelperName] = useState('')
  const [helperPayType, setHelperPayType] = useState<'flat' | 'percent'>('percent')
  const [helperFlat, setHelperFlat] = useState('')
  const [helperCommPct, setHelperCommPct] = useState('')
  const [helperTipPct, setHelperTipPct] = useState('')
  const [savingHelper, setSavingHelper] = useState(false)
  const [showPastVisits, setShowPastVisits] = useState(false)
  useEffect(() => { setHelperEditing(false); setShowPastVisits(false) }, [selectedAppt?.id])
  const [assigningStaff, setAssigningStaff] = useState(false)
  // Reschedule modal state
  const [rescheduleAppt, setRescheduleAppt] = useState<Appointment | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState<string>('')  // YYYY-MM-DD
  const [rescheduleTime, setRescheduleTime] = useState<string>('')
  const [rescheduleLoading, setRescheduleLoading] = useState(false)
  const [rescheduleSlots, setRescheduleSlots] = useState<string[]>([])

  // Health check modal state
  const [healthCheckAppt, setHealthCheckAppt] = useState<Appointment | null>(null)
  const [healthChecks, setHealthChecks] = useState<Record<HealthCheckKey, string[]>>(EMPTY_HEALTH_CHECKS())
  const [healthClearSections, setHealthClearSections] = useState<Set<HealthCheckKey>>(new Set())
  const [groomerNotes, setGroomerNotes] = useState('')
  const [healthNotesTranslations, setHealthNotesTranslations] = useState<{ english: string; traditional: string; simplified: string; detected: string } | null>(null)
  const [translatingHealthNotes, setTranslatingHealthNotes] = useState(false)
  const healthNotesTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [submittingHealthCheck, setSubmittingHealthCheck] = useState(false)

  // Quality check modal state (when groomer hits "Done")
  const [qualityCheckAppt, setQualityCheckAppt] = useState<Appointment | null>(null)
  const [qualityChecks, setQualityChecks] = useState<Record<QualityCheckKey, boolean>>(EMPTY_QUALITY_CHECKS())
  const [groomerDiary, setGroomerDiary] = useState('')
  const [groomerDiaryTranslations, setGroomerDiaryTranslations] = useState<{ english: string; traditional: string; simplified: string } | null>(null)
  const [translatingGroomerDiary, setTranslatingGroomerDiary] = useState(false)
  const groomerDiaryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [customerNote, setCustomerNote] = useState('')
  const [customerNoteTranslations, setCustomerNoteTranslations] = useState<{ english: string; traditional: string; simplified: string } | null>(null)
  const [translatingCustomerNote, setTranslatingCustomerNote] = useState(false)
  const customerNoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [submittingQualityCheck, setSubmittingQualityCheck] = useState(false)

  // Track appointments the groomer has explicitly accepted — persisted in localStorage
  const [acceptedIds, setAcceptedIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('groomer_accepted_ids')
      return saved ? new Set<string>(JSON.parse(saved)) : new Set<string>()
    } catch { return new Set<string>() }
  })

  const loadAppointments = useCallback(async (staffName: string, silent = false) => {
    try {
      if (!silent) setLoading(true)
      const res = await fetch(`/api/groomer/appointments?staff_name=${encodeURIComponent(staffName)}`)
      const data = await res.json()
      const appts: Appointment[] = data.appointments || []

      // Count how many need acceptance right now (use groomer_confirmed from DB)
      const todayLA = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
      const pendingCount = appts.filter(a =>
        a.appointment_date >= todayLA && (a.status === 'pending' || a.status === 'rescheduled' ||
        (a.status === 'confirmed' && !a.groomer_confirmed))
      ).length

      prevPendingCountRef.current = pendingCount

      // Update home screen app badge (iOS 16.4+ / Android Chrome PWA)
      if ('setAppBadge' in navigator) {
        if (pendingCount > 0) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (navigator as any).setAppBadge(pendingCount).catch(() => {})
        } else {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (navigator as any).clearAppBadge().catch(() => {})
        }
      }

      setAppointments(appts)
      setHelperAppts((data.helper_appointments || []) as Appointment[])
      if (data.my_rates) setMyRates(data.my_rates)
    } catch (err) {
      console.error(err)
      if (!silent) showToast('Failed to load appointments')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const authData = readAuthRaw('groomer')
    if (!authData) { router.push('/login'); return }
    const userData = JSON.parse(authData) as AuthUser
    setUser(userData)
    loadAppointments(userData.name || userData.staff_id)

    // Load all staff for assignment dropdowns
    fetch('/api/admin/staff').then(r => r.json()).then(d => {
      setAllStaff((d.staff ?? []).map((s: { name: string }) => s.name).filter(Boolean))
    }).catch(() => {})

    // Load service definitions on mount so names display correctly on all tabs
    fetch('/api/admin/settings').then(r => r.json()).then(d => {
      const settingsObj: Record<string, string> = d?.settings ?? {}
      const svcValue = settingsObj['services']
      if (svcValue) { try { setServiceDefs(JSON.parse(svcValue)) } catch { /**/ } }
      if (settingsObj['open_days']) { try { setStoreOpenDays(JSON.parse(settingsObj['open_days'])) } catch { /**/ } }
      if (settingsObj['special_open_dates']) { try { setStoreSpecialOpen(JSON.parse(settingsObj['special_open_dates'])) } catch { /**/ } }
    }).catch(() => {})
    fetch('/api/admin/blocked-dates').then(r => r.json()).then(d => {
      setStoreBlockedDates(((d.blocked_dates ?? []) as { date: string }[]).map(b => b.date))
    }).catch(() => {})

    // Load active coupons for groomer popup discount selector
    fetch('/api/admin/coupons').then(r => r.json()).then(d => {
      setAvailableCoupons((d.coupons ?? []).filter((c: Coupon) => c.active))
    }).catch(() => {})

    // Poll every 25 seconds for new pending appointments (was 15s; eased off to reduce steady DB load)
    const interval = setInterval(() => {
      const latest = readAuthRaw('groomer')
      if (!latest) return
      const u = JSON.parse(latest) as AuthUser
      loadAppointments(u.name || u.staff_id, true)
    }, 25000)
    return () => clearInterval(interval)
  }, [router, loadAppointments])

  // Refresh appointments whenever the Pending tab is opened
  useEffect(() => {
    if (activeTab === 'pending') {
      const authData = readAuthRaw('groomer')
      if (!authData) return
      const userData = JSON.parse(authData) as AuthUser
      loadAppointments(userData.name || userData.staff_id, true)
    }
  }, [activeTab, loadAppointments])

  // Scroll the selected day's appointment list into view — on the month view the
  // calendar grid can fill the whole screen, so without this the day panel opens
  // off-screen below and just looks like tapping a date "did nothing."
  useEffect(() => {
    if (calendarSelected) {
      requestAnimationFrame(() => {
        selectedDayPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    }
  }, [calendarSelected])

  // ── PWA: register service worker + subscribe to push notifications ────────
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return
    const authData = readAuthRaw('groomer')
    if (!authData) return
    const userData = JSON.parse(authData) as AuthUser
    const staffName = userData.name || userData.staff_id

    const setupPush = async () => {
      try {
        const reg = await navigator.serviceWorker.register('/staff-sw.js')
        await navigator.serviceWorker.ready

        const permission = await Notification.requestPermission()
        if (permission !== 'granted') return

        const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
        if (!vapidKey) return

        const b64 = vapidKey.replace(/-/g, '+').replace(/_/g, '/')
        const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0))

        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: raw,
        })

        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ staff_name: staffName, subscription: sub.toJSON() }),
        })
      } catch (e) {
        console.warn('Push setup failed:', e)
      }
    }

    setupPush()
  }, [])

  // Persist accepted appointment IDs across page reloads
  useEffect(() => {
    try {
      localStorage.setItem('groomer_accepted_ids', JSON.stringify([...acceptedIds]))
    } catch {}
  }, [acceptedIds])

  const handleAction = async (appointmentId: string, action: string) => {
    // If "complete", show health check modal instead of directly completing
    if (action === 'start') {
      // Show health check modal when starting appointment
      const appt = appointments.find(a => a.id === appointmentId)
      if (appt) {
        setHealthCheckAppt(appt)
        setHealthChecks(EMPTY_HEALTH_CHECKS())
        setHealthClearSections(new Set())
        setGroomerNotes('')
        setHealthNotesTranslations(null)
        if (healthNotesTimerRef.current) clearTimeout(healthNotesTimerRef.current)
      }
      return
    }

    if (action === 'complete') {
      // Show quality check modal when completing appointment
      const appt = appointments.find(a => a.id === appointmentId)
      if (appt) {
        if (!appt.payment_amount) {
          showToast('⚠️ Please enter price first')
          return
        }
        setQualityCheckAppt(appt)
        setQualityChecks(EMPTY_QUALITY_CHECKS())
        setGroomerDiary('')
        setGroomerDiaryTranslations(null)
        setCustomerNote('')
        setCustomerNoteTranslations(null)
        // Prefill from any existing notes so edits don't lose prior content
        {
          const q = (appt as unknown as { grooming_quality?: {
            groomer_diary?: string|null
            groomer_diary_english?: string|null; groomer_diary_traditional?: string|null; groomer_diary_simplified?: string|null
            customer_note_raw?: string|null
            customer_note_english?: string|null; customer_note_traditional?: string|null; customer_note_simplified?: string|null
          } }).grooming_quality
          if (q?.groomer_diary) setGroomerDiary(q.groomer_diary)
          if (q?.groomer_diary_english || q?.groomer_diary_traditional || q?.groomer_diary_simplified) {
            setGroomerDiaryTranslations({ english: q.groomer_diary_english ?? '', traditional: q.groomer_diary_traditional ?? '', simplified: q.groomer_diary_simplified ?? '' })
          }
          if (q?.customer_note_raw) setCustomerNote(q.customer_note_raw)
          if (q?.customer_note_english || q?.customer_note_traditional || q?.customer_note_simplified) {
            setCustomerNoteTranslations({ english: q.customer_note_english ?? '', traditional: q.customer_note_traditional ?? '', simplified: q.customer_note_simplified ?? '' })
          }
        }
      }
      return
    }

    try {
      setUpdateLoading(appointmentId)

      // Map groomer actions to the grooming pipeline API
      const groomingMap: Record<string, string> = {
        start:    'incare',
      }
      const groomingStatus = groomingMap[action]

      const body = groomingStatus
        ? { action: 'grooming-status', grooming_status: groomingStatus }
        : { action }

      const res = await fetch(`/api/admin/appointments/${appointmentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.ok) {
        // Update local state
        if (groomingStatus) {
          setAppointments(prev =>
            prev.map(a => a.id === appointmentId ? { ...a, grooming_status: groomingStatus } : a)
          )
        } else if (action === 'confirm') {
          setAppointments(prev =>
            prev.map(a => a.id === appointmentId ? { ...a, status: 'confirmed', groomer_confirmed: true } : a)
          )
        }
        showToast(action === 'start' ? '▶ Started!' : 'Updated!')
      } else {
        const err = await res.json().catch(() => ({}))
        showToast(err.needs_confirm ? 'Already checked out — please ask the front desk.' : (err.error || 'Failed to update'))
      }
    } catch (err) {
      console.error(err)
      showToast('Failed to update')
    } finally {
      setUpdateLoading(null)
    }
  }

  const submitHealthCheck = async () => {
    if (!healthCheckAppt) return
    setSubmittingHealthCheck(true)
    try {
      // Submit health check and start grooming
      const res = await fetch(`/api/admin/appointments/${healthCheckAppt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'grooming-status',
          grooming_status: 'incare',
          health_check: {
            eyes: healthChecks.eyes,
            ears: healthChecks.ears,
            nose: healthChecks.nose,
            mouth: healthChecks.mouth,
            paws: healthChecks.paws,
            skin: healthChecks.skin,
            cleared_sections: Array.from(healthClearSections),
            groomer_notes: groomerNotes,
            groomer_notes_english: healthNotesTranslations?.detected !== 'english' ? (healthNotesTranslations?.english ?? null) : null,
            groomer_notes_chinese: healthNotesTranslations?.detected !== 'traditional' ? (healthNotesTranslations?.traditional ?? null) : null,
          },
        }),
      })
      if (res.ok) {
        setAppointments(prev =>
          prev.map(a => a.id === healthCheckAppt.id ? { ...a, grooming_status: 'incare' } : a)
        )
        showToast('▶ Grooming started!')
      } else {
        const error = await res.json().catch(() => ({}))
        showToast(error.error || 'Failed to start grooming')
      }
    } catch (err) {
      console.error(err)
      showToast('Error starting grooming')
    } finally {
      setSubmittingHealthCheck(false)
      setHealthCheckAppt(null) // Close modal regardless of success/error
    }
  }

  const submitQualityCheck = async () => {
    if (!qualityCheckAppt) return
    setSubmittingQualityCheck(true)
    try {
      // Submit quality check and mark appointment as ready for pickup
      const res = await fetch(`/api/admin/appointments/${qualityCheckAppt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'grooming-status',
          grooming_status: 'ready',
          grooming_quality: {
            ...qualityChecks,
            groomer_diary: groomerDiary,
            groomer_diary_english: groomerDiaryTranslations?.english ?? groomerDiary,
            groomer_diary_traditional: groomerDiaryTranslations?.traditional ?? '',
            groomer_diary_simplified: groomerDiaryTranslations?.simplified ?? '',
            customer_note_raw: customerNote,
            customer_note_english: customerNoteTranslations?.english ?? customerNote,
            customer_note_traditional: customerNoteTranslations?.traditional ?? '',
            customer_note_simplified: customerNoteTranslations?.simplified ?? '',
          },
        }),
      })
      if (res.ok) {
        setAppointments(prev =>
          prev.map(a => a.id === qualityCheckAppt.id ? { ...a, grooming_status: 'ready' } : a)
        )
        showToast('✓ Ready for pickup!')
      } else {
        const error = await res.json().catch(() => ({}))
        showToast(error.error || 'Failed to mark ready')
      }
    } catch (err) {
      console.error(err)
      showToast('Error marking ready')
    } finally {
      setSubmittingQualityCheck(false)
      setQualityCheckAppt(null) // Close modal regardless of success/error
    }
  }

  // Groomer accept: pending/rescheduled → call confirm API; confirmed → save groomer_confirmed to DB
  const handleAccept = async (appt: Appointment) => {
    if (appt.status === 'pending' || appt.status === 'rescheduled') {
      await handleAction(appt.id, 'confirm')
      if (appt.status === 'rescheduled') showToast('✓ Reschedule accepted!')
    } else {
      // Already confirmed by admin — record groomer's confirmation in DB
      setUpdateLoading(appt.id)
      try {
        const res = await fetch(`/api/admin/appointments/${appt.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'groomer-accept' }),
        })
        if (res.ok) {
          // Update local state so appointment disappears from pending immediately
          setAppointments(prev =>
            prev.map(a => a.id === appt.id ? { ...a, groomer_confirmed: true } : a)
          )
          showToast('✓ Accepted!')
        } else {
          showToast('⚠️ Could not accept. Try again.')
        }
      } catch { showToast('⚠️ Error accepting appointment') }
      finally { setUpdateLoading(null) }
    }
    setAcceptedIds(prev => new Set([...prev, appt.id]))
  }

  // Groomer declines: clear their assignment so admin knows to reassign
  const handleDecline = async (appt: Appointment) => {
    if (!user) return
    setUpdateLoading(appt.id)
    try {
      const res = await fetch(`/api/admin/appointments/${appt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'groomer-decline', groomer_name: user.name || user.staff_id }),
      })
      if (res.ok) {
        // Remove from local appointments so it disappears from pending
        setAppointments(prev => prev.filter(a => a.id !== appt.id))
        showToast('Appointment declined — admin will reassign.')
      } else {
        showToast('⚠️ Could not decline. Try again.')
      }
    } catch { showToast('⚠️ Error declining appointment') }
    finally { setUpdateLoading(null) }
  }

  // ── Popup editing helpers ────────────────────────────────────────────────

  // Groomer notes (internal diary) stay editable for 72 hours after checkout —
  // long enough to fix a typo or add something remembered later — then lock so
  // old visits can't be silently rewritten weeks after the fact. No checkout
  // timestamp yet (still in progress) always counts as editable.
  const GROOMER_NOTE_EDIT_WINDOW_MS = 72 * 60 * 60 * 1000
  const isGroomerNoteEditable = (checkedOutAt?: string | null) => {
    if (!checkedOutAt) return true
    return Date.now() - new Date(checkedOutAt).getTime() < GROOMER_NOTE_EDIT_WINDOW_MS
  }

  const openApptPopup = async (appt: Appointment, opts?: { readOnly?: boolean }) => {
    setPopupReadOnly(!!opts?.readOnly)
    // Only remember a "home" appointment when opening a real (non-read-only) visit.
    // Drilling further from a past visit into an earlier one keeps pointing back
    // at the original current-visit appointment, not the intermediate one.
    if (!opts?.readOnly) setPopupHomeAppt(appt)
    // Reset scroll to top — the popup body div is reused (not remounted) when
    // jumping from one visit's detail straight into another via Past Visits.
    requestAnimationFrame(() => { apptPopupBodyRef.current?.scrollTo({ top: 0 }) })
    setPopupServiceVal(appt.service)
    setPopupChangingService(false)
    // Load saved add-ons from notes_list (is_addon: true entries)
    const savedAddOns = (appt.notes_list ?? [])
      .filter(n => n.is_addon)
      .map(n => ({ id: n.id, name: n.text, price: n.price ?? '' }))
    setPopupAddOns(savedAddOns)
    setPopupAddonDraft({ text: '', price: '' })
    setPopupTotalSaved(!!appt.payment_amount)
    setPopupDiscount(false)
    // Booked from a promo link (e.g. ?promo=DOUBLE11) → pre-select that coupon.
    // A discount already saved on the appointment (restored below) wins over this.
    setPopupCouponId(promoCouponFor(appt as { promo_code?: string | null; payment_status?: string | null }, availableCoupons)?.id ?? null)
    setPopupCouponId2(null)
    setPopupIsFirstTime(false)
    setPopupPriceNote('')
    setEditingPopupNote(false)
    setPopupNoteText('')
    setPopupNoteTranslations(null)
    setTranslatingPopupNote(false)
    setSavingPopupNote(false)
    setPopupPetName(appt.pets?.name ?? '')
    setEditingPetInfo(false)
    setPopupBreed(appt.pets?.breed ?? '')
    setPopupWeight(appt.pets?.weight ?? '')
    setSavingPetInfo(false)
    setSelectedAppt(appt)
    setPopupPetTags([])
    setPetHistory([])

    // Fetch pet tags
    if (appt.pets?.id) {
      fetch(`/api/admin/pet-tags?pet_id=${appt.pets.id}`)
        .then(r => r.json())
        .then(d => setPopupPetTags((d.tags ?? []) as PetTag[]))
        .catch(() => {/**/})
    }

    // Fetch this pet's past visit history (service + price last time, etc.)
    if (appt.pets?.id) {
      setLoadingHistory(true)
      fetch(`/api/groomer/pet-history?pet_id=${appt.pets.id}&exclude_id=${appt.id}`)
        .then(r => r.json())
        .then(d => setPetHistory((d.visits ?? []) as Appointment[]))
        .catch(() => setPetHistory([]))
        .finally(() => setLoadingHistory(false))
    }

    // Auto-translate legacy customer note if missing translation
    const apptAny = appt as unknown as { notes?: string | null; notes_english?: string | null; notes_chinese?: string | null }
    if (apptAny.notes && apptAny.notes.trim() && !apptAny.notes_english && !apptAny.notes_chinese) {
      ;(async () => {
        try {
          const tRes = await fetch('/api/translate', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: apptAny.notes }),
          })
          const tData = await tRes.json()
          if (tData.english || tData.traditional) {
            const newEng = tData.detected !== 'english' ? (tData.english || null) : null
            const newChi = tData.detected !== 'traditional' ? (tData.traditional || null) : null
            await fetch(`/api/admin/appointments/${appt.id}`, {
              method: 'PATCH', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'update-note-translations', noteId: '__legacy__', notes_english: newEng, notes_chinese: newChi }),
            })
            setSelectedAppt(prev => prev && prev.id === appt.id
              ? ({ ...prev, notes_english: newEng, notes_chinese: newChi } as unknown as typeof prev)
              : prev)
          }
        } catch (e) { console.error('Customer note auto-translate failed:', e) }
      })()
    }

    // Pre-fill price: use current appointment amount minus saved add-ons, else fetch last paid amount for this pet
    // $0 is a real saved total (100%-off coupon), so check for null/empty, not falsy
    if (appt.payment_amount != null && String(appt.payment_amount) !== '') {
      const addonTotal = savedAddOns.reduce((s, a) => s + (parseFloat(a.price) || 0), 0)
      // payment_amount is post-discount; add the saved discount back to rebuild the
      // pre-discount base, then restore the discount/coupon so the total re-derives.
      const savedDiscount = parseFloat((appt as { discount_amount?: string | null }).discount_amount || '') || 0
      const base = parseFloat(String(appt.payment_amount)) + savedDiscount - addonTotal
      setPopupBasePrice(base > 0 ? base.toString() : String(appt.payment_amount))
      setPopupBaseTier((appt as { size_tier?: string | null }).size_tier || '')
      if (savedDiscount > 0) {
        const label = (appt as { discount_label?: string | null }).discount_label || ''
        const savedPct = parseFloat((appt as { discount_percent?: string | null }).discount_percent || '')
        // Match the saved discount to a coupon: by exact name, else by the same
        // percent (older labels like "New customer 20% off" won't match the new
        // code names, but the 20% value still does).
        const restored = restoreCoupons(label, savedPct, availableCoupons)
        if (restored.length > 0) { setPopupCouponId(restored[0].id); setPopupCouponId2(restored[1]?.id ?? null); setPopupDiscount(false) }
        else { setPopupDiscount(true); setPopupCouponId(null); setPopupCouponId2(null) }
      }
      // First-visit status is about the PET's visit history, not about whether
      // THIS appointment already happens to have a price saved (e.g. a kiosk
      // estimate at booking, or an earlier partial "Save Price" click before
      // add-ons/discount were entered). Without this check, a genuine
      // first-time pet loses access to the first-visit coupon the moment any
      // price gets saved on their appointment, which is exactly the "adding
      // an add-on blocks 20% off" symptom (Save Price got clicked once to
      // lock in the tier price, then reopening to add the add-on + discount
      // found popupIsFirstTime reset to its false default).
      if (appt.pets?.id) {
        try {
          const fRes = await fetch(`/api/groomer/last-payment?pet_id=${appt.pets.id}&exclude_id=${appt.id}`)
          const fData = await fRes.json()
          setPopupIsFirstTime(!fData.amount)
        } catch { /**/ }
      }
    } else if (appt.pets?.id) {
      setPopupBasePrice('')
      setPopupBaseTier('')
      try {
        const res = await fetch(`/api/groomer/last-payment?pet_id=${appt.pets.id}&exclude_id=${appt.id}`)
        const data = await res.json()
        if (data.amount) {
          // Prefer last visit's SIZE tile (priced from this service's price list); else last base price
          let tierMatch: { label: string; price: string } | undefined
          if (data.size_tier) {
            let defs = serviceDefs
            if (defs.length === 0) {
              try { const sr = await fetch('/api/admin/settings').then(r => r.json()); defs = JSON.parse((sr.settings ?? {})['services'] || '[]') } catch { defs = [] }
            }
            tierMatch = defs.find(sv => sv.id === appt.service)?.tiers?.find(t => t.label === data.size_tier && t.price)
          }
          if (tierMatch) {
            setPopupBasePrice(tierMatch.price)
            setPopupBaseTier(tierMatch.label)
          } else {
            setPopupBasePrice(data.amount)
            setPopupBaseTier('')
          }
          setPopupTotalSaved(false) // show as a suggestion, not confirmed
          setPopupIsFirstTime(false)
        } else {
          setPopupIsFirstTime(true) // no previous paid appointment — first-time!
        }
      } catch { /**/ }
    } else {
      setPopupBasePrice('')
      setPopupBaseTier('')
    }

    // Load service definitions if not yet loaded
    if (serviceDefs.length === 0) {
      try {
        const res = await fetch('/api/admin/settings')
        const data = await res.json()
        const settingsObj: Record<string, string> = data?.settings ?? {}
        const svcValue = settingsObj['services']
        if (svcValue) setServiceDefs(JSON.parse(svcValue))
      } catch { /**/ }
    }
  }

  const closeApptPopup = () => {
    setSelectedAppt(null)
    setPopupHomeAppt(null)
  }

  // ── Notes: auto-translate (800ms debounce) ────────────────────────────────
  const triggerAutoTranslate = useCallback((text: string) => {
    if (noteTranslateTimerRef.current) clearTimeout(noteTranslateTimerRef.current)
    if (!text.trim()) { setPopupNoteTranslations(null); return }
    noteTranslateTimerRef.current = setTimeout(async () => {
      setTranslatingPopupNote(true)
      try {
        const res = await fetch('/api/translate', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        })
        const data = await res.json()
        if (data.english !== undefined || data.traditional !== undefined) {
          setPopupNoteTranslations({
            english: data.english || '',
            traditional: data.traditional || '',
            simplified: data.simplified || '',
            detected: data.detected || 'unknown',
          })
        }
      } catch {/**/}
      finally { setTranslatingPopupNote(false) }
    }, 800)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const savePopupNote = async () => {
    const noteText = noteInputRef.current?.value?.trim() ?? ''
    if (!selectedAppt || !noteText) return
    setSavingPopupNote(true)
    try {
      const newNote = {
        id: `note-${Date.now()}`,
        text: noteText,
        author: user?.name || 'Groomer',
        created_at: new Date().toISOString(),
        notes_english: popupNoteTranslations?.detected !== 'english' ? (popupNoteTranslations?.english ?? null) : null,
        notes_chinese: popupNoteTranslations?.detected !== 'traditional' ? (popupNoteTranslations?.traditional ?? null) : null,
      }
      const res = await fetch(`/api/admin/appointments/${selectedAppt.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add-note', note: newNote }),
      })
      const data = await res.json()
      if (data.success) {
        const updatedList = data.notes_list ?? [...(selectedAppt.notes_list ?? []), newNote]
        const updated = { ...selectedAppt, notes_list: updatedList }
        setSelectedAppt(updated)
        setAppointments(prev => prev.map(a => a.id === selectedAppt.id ? updated : a))
        setPopupNoteText('')
        setPopupNoteTranslations(null)
        setEditingPopupNote(false)
        setNoteEditorMode('none')
        showToast('✓ Note saved!')
      }
    } catch {/**/}
    finally { setSavingPopupNote(false) }
  }

  // The assistant accepts / declines an assist request. Declining removes the assist (the owner is notified).
  const [respondingHelperId, setRespondingHelperId] = useState<string | null>(null)
  const respondHelper = async (id: string, accept: boolean) => {
    setRespondingHelperId(id)
    try {
      const res = await fetch(`/api/admin/appointments/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'helper-respond', accept }),
      })
      const data = await res.json()
      if (!res.ok || data.error) { showToast('Could not respond — please try again'); return }
      setHelperAppts(prev => accept ? prev.map(a => a.id === id ? { ...a, helper_status: 'accepted' } : a) : prev.filter(a => a.id !== id))
      showToast(accept ? '✓ Assist confirmed' : 'Assist declined')
      if (user) loadAppointments(user.name || user.staff_id, true)
    } catch { showToast('Could not respond — please try again') }
    finally { setRespondingHelperId(null) }
  }

  // Add / change / remove the helper (partner) groomer on the open appointment. Helper pay comes out of the owner's share.
  const saveHelper = async (remove = false) => {
    if (!selectedAppt) return
    if (!remove && !helperName) { showToast('Pick an assist groomer'); return }
    setSavingHelper(true)
    try {
      const res = await fetch(`/api/admin/appointments/${selectedAppt.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(remove
          ? { action: 'set-helper', helper_groomer: null }
          : { action: 'set-helper', helper_groomer: helperName, helper_pay_type: helperPayType, helper_flat_amount: helperFlat, helper_commission_percent: helperCommPct, helper_tip_percent: helperTipPct }),
      })
      const data = await res.json()
      if (!res.ok || data.error) { showToast('Could not save assist (run the helper SQL?)'); return }
      const patch = {
        helper_groomer: data.helper_groomer ?? null, helper_pay_type: data.helper_pay_type ?? null,
        helper_flat_amount: data.helper_flat_amount ?? null, helper_commission_percent: data.helper_commission_percent ?? null,
        helper_tip_percent: data.helper_tip_percent ?? null, helper_status: data.helper_status ?? null,
      }
      const updated = { ...selectedAppt, ...patch }
      setSelectedAppt(updated)
      setAppointments(prev => prev.map(a => a.id === selectedAppt.id ? updated : a))
      setHelperEditing(false)
      showToast(remove ? '✓ Assist removed' : '✓ Assist saved')
    } catch { showToast('Could not save assist') }
    finally { setSavingHelper(false) }
  }

  // Save/update the customer request (legacy appointments.notes field)
  const saveCustomerRequest = async () => {
    const text = noteInputRef.current?.value?.trim() ?? ''
    if (!selectedAppt) return
    setSavingPopupNote(true)
    try {
      const notes_english = popupNoteTranslations?.detected !== 'english' ? (popupNoteTranslations?.english ?? null) : null
      const notes_chinese = popupNoteTranslations?.detected !== 'traditional' ? (popupNoteTranslations?.traditional ?? null) : null
      const res = await fetch(`/api/admin/appointments/${selectedAppt.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update-notes', notes: text, notes_english, notes_chinese }),
      })
      const data = await res.json()
      if (data.success) {
        const updated = { ...selectedAppt, notes: text, notes_english, notes_chinese } as typeof selectedAppt
        setSelectedAppt(updated)
        setAppointments(prev => prev.map(a => a.id === selectedAppt.id ? updated : a))
        setPopupNoteText(''); setPopupNoteTranslations(null); setNoteEditorMode('none'); setEditingPopupNote(false)
        showToast('✓ Customer request saved!')
      }
    } catch {/**/}
    finally { setSavingPopupNote(false) }
  }

  // Save the internal groomer diary note — works regardless of grooming/checkout status,
  // via a dedicated API action so it never re-triggers the "ready for pickup" SMS or
  // reverts the checkout status the way reusing the grooming-status action would.
  const saveGroomerDiary = async () => {
    if (!selectedAppt) return
    setSavingPopupGroomerDiary(true)
    try {
      const groomer_diary = popupGroomerDiaryText.trim()
      const groomer_diary_english = popupGroomerDiaryTranslations?.detected !== 'english' ? (popupGroomerDiaryTranslations?.english ?? groomer_diary) : groomer_diary
      const groomer_diary_traditional = popupGroomerDiaryTranslations?.detected !== 'traditional' ? (popupGroomerDiaryTranslations?.traditional ?? '') : groomer_diary
      const groomer_diary_simplified = popupGroomerDiaryTranslations?.simplified ?? ''
      const res = await fetch(`/api/admin/appointments/${selectedAppt.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update-groomer-diary', groomer_diary, groomer_diary_english, groomer_diary_traditional, groomer_diary_simplified, groomer_diary_author: user?.name || user?.staff_id || '' }),
      })
      const data = await res.json()
      if (data.success) {
        const updated = { ...selectedAppt, grooming_quality: data.grooming_quality ?? { ...(selectedAppt.grooming_quality ?? {}), groomer_diary, groomer_diary_english, groomer_diary_traditional, groomer_diary_simplified } } as typeof selectedAppt
        setSelectedAppt(updated)
        setAppointments(prev => prev.map(a => a.id === selectedAppt.id ? updated : a))
        setEditingGroomerDiary(false)
        showToast('✓ Groomer notes saved!')
      } else {
        showToast('❌ Save failed — please try again')
      }
    } catch {
      showToast('❌ Save failed — check connection')
    } finally {
      setSavingPopupGroomerDiary(false)
    }
  }

  const deletePopupNote = async (noteId: string) => {
    if (!selectedAppt) return
    setSavingPopupNote(true)
    try {
      const res = await fetch(`/api/admin/appointments/${selectedAppt.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete-note', noteId }),
      })
      const data = await res.json()
      if (data.success) {
        const updated = { ...selectedAppt, notes_list: data.notes_list ?? (selectedAppt.notes_list ?? []).filter((n: { id: string }) => n.id !== noteId) }
        setSelectedAppt(updated)
        setAppointments(prev => prev.map(a => a.id === selectedAppt.id ? updated : a))
        showToast('✓ Note deleted')
      }
    } catch {/**/}
    finally { setSavingPopupNote(false) }
  }

  const updatePopupNote = async (noteId: string, text: string) => {
    if (!selectedAppt || !text.trim()) return
    setSavingEditNote(true)
    try {
      // 1. Update the note text
      const res = await fetch(`/api/admin/appointments/${selectedAppt.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update-note', noteId, text: text.trim() }),
      })
      const data = await res.json()
      if (data.success) {
        let updatedList = data.notes_list ?? (selectedAppt.notes_list ?? []).map((n: { id: string }) => n.id === noteId ? { ...n, text: text.trim() } : n)
        const updated = { ...selectedAppt, notes_list: updatedList }
        setSelectedAppt(updated)
        setAppointments(prev => prev.map(a => a.id === selectedAppt.id ? updated : a))
        setEditingNoteId(null)
        setEditingNoteText('')
        showToast('✓ Note updated!')

        // 2. Re-translate in background (non-blocking)
        try {
          const tRes = await fetch('/api/translate', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: text.trim() }),
          })
          const tData = await tRes.json()
          if (tData.english || tData.traditional) {
            const newEnglish = tData.detected !== 'english' ? (tData.english || null) : null
            const newChinese = tData.detected !== 'traditional' ? (tData.traditional || null) : null
            await fetch(`/api/admin/appointments/${selectedAppt.id}`, {
              method: 'PATCH', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'update-note-translations', noteId, notes_english: newEnglish, notes_chinese: newChinese }),
            })
            // Update local state with new translations
            updatedList = updatedList.map((n: { id: string }) => n.id === noteId ? { ...n, notes_english: newEnglish, notes_chinese: newChinese } : n)
            const updatedWithTranslations = { ...selectedAppt, notes_list: updatedList }
            setSelectedAppt(updatedWithTranslations)
            setAppointments(prev => prev.map(a => a.id === selectedAppt.id ? updatedWithTranslations : a))
          }
        } catch { /* translation failed silently */ }
      }
    } catch {/**/}
    finally { setSavingEditNote(false) }
  }

  const handleLogout = () => {
    clearAuth('groomer')
    router.push('/login')
  }

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 3000)
  }

  // ── Derived data ────────────────────────────────────────────────────────
  // Use salon (LA) time, not the viewer's device clock, so "today" and "late"
  // are correct when staff view from another timezone (e.g. traveling).
  const _now = salonNow()
  const today = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, '0')}-${String(_now.getDate()).padStart(2, '0')}`

  // Today tab — only show appointments the groomer has already accepted (groomer_confirmed)
  // Unaccepted appointments stay in Pending until the groomer confirms them
  const todayAppts = appointments.filter(a =>
    a.appointment_date === today &&
    // paid appointments always show (e.g. a walk-in that was reassigned after checkout) even if the groomer hasn't tapped Accept
    (a.groomer_confirmed === true || a.payment_status === 'paid') &&
    a.status !== 'cancelled'
  )
  const parseApptMins = (t: string) => {
    const upper = t.toUpperCase().trim()
    const [timePart, meridiem] = upper.split(' ')
    const [hStr, mStr] = timePart.split(':')
    let h = parseInt(hStr); const m = parseInt(mStr || '0')
    if (meridiem === 'PM' && h !== 12) h += 12
    if (meridiem === 'AM' && h === 12) h = 0
    return h * 60 + m
  }
  const nowMins = _now.getHours() * 60 + _now.getMinutes()
  const isLate = (a: Appointment) =>
    a.payment_status !== 'paid' &&
    !(a as { is_walk_in?: boolean | null }).is_walk_in &&
    !a.grooming_status &&
    !a.checked_in_at &&
    a.status !== 'cancelled' &&
    a.status !== 'completed' &&
    parseApptMins(a.appointment_time) < nowMins - 5
  const isVeryLate = (a: Appointment) =>
    isLate(a) && parseApptMins(a.appointment_time) < nowMins - 15
  const todayLate = todayAppts
    .filter(isLate)
    .sort((a, b) => parseApptMins(a.appointment_time) - parseApptMins(b.appointment_time))
  const isWaiting = (a: { checked_in_at?: string | null; grooming_status?: string | null; status?: string; payment_status?: string | null }) =>
    a.payment_status !== 'paid' && !!a.checked_in_at && !a.grooming_status && a.status !== 'completed' && a.status !== 'cancelled'
  const todayWaiting = todayAppts
    .filter(isWaiting)
    .sort((a, b) => parseApptMins(a.appointment_time) - parseApptMins(b.appointment_time))
  const todayComingUp = todayAppts
    .filter(a =>
      !isLate(a) &&
      !isWaiting(a) &&
      a.payment_status !== 'paid' &&
      a.grooming_status !== 'incare' &&
      a.grooming_status !== 'ready' &&
      a.grooming_status !== 'done' &&
      a.status !== 'completed' &&
      a.status !== 'cancelled'
    )
    .sort((a, b) => parseApptMins(a.appointment_time) - parseApptMins(b.appointment_time))
  const todayInProgress = todayAppts
    .filter(a => a.grooming_status === 'incare')
    .sort((a, b) => parseApptMins(a.appointment_time) - parseApptMins(b.appointment_time))
  const todayDone = todayAppts
    .filter(a => a.grooming_status === 'ready' || a.grooming_status === 'done' || a.status === 'completed' || a.payment_status === 'paid')
    .sort((a, b) => parseApptMins(a.appointment_time) - parseApptMins(b.appointment_time))

  // Pending (today + future appointments that need acceptance)
  const upcomingAppts = appointments
    .filter(a => a.appointment_date >= today && a.status !== 'cancelled' && a.status !== 'completed')
    .sort((a, b) => a.appointment_date.localeCompare(b.appointment_date) || a.appointment_time.localeCompare(b.appointment_time))
  // Count appointments that still need the groomer's explicit acceptance
  // Use groomer_confirmed from DB as source of truth (not localStorage)
  const pendingBadge = upcomingAppts.filter(a =>
    a.status === 'rescheduled' ||
    (a.status === 'pending') ||
    (a.status === 'confirmed' && !a.groomer_confirmed)
  ).length
  // ── Assist requests / today's assist jobs (this person is the ASSIST on someone else's appointment) ──
  const assistRequests = helperAppts.filter(a => a.helper_status === 'pending' && a.appointment_date >= today)
  const todayAssistJobs = helperAppts.filter(a => a.appointment_date === today && a.helper_status !== 'pending')
  const todayAssistEarn = todayAssistJobs.reduce((s, a) => {
    const e = (a as unknown as { helper_earn?: { comm: number; tip: number } }).helper_earn
    return s + Number(e?.comm || 0) + Number(e?.tip || 0)
  }, 0)
  type TodayAppt = (typeof todayAppts)[number]
  const isDoneStatus = (a: TodayAppt) => a.grooming_status === 'ready' || a.grooming_status === 'done' || a.status === 'completed'
  const assistProg = todayAssistJobs.filter(a => a.grooming_status === 'incare') as TodayAppt[]
  const assistDone = todayAssistJobs.filter(a => a.grooming_status !== 'incare' && isDoneStatus(a as TodayAppt)) as TodayAppt[]
  const assistWait = todayAssistJobs.filter(a => a.grooming_status !== 'incare' && !isDoneStatus(a as TodayAppt) && isWaiting(a)) as TodayAppt[]
  const assistUp = todayAssistJobs.filter(a => a.grooming_status !== 'incare' && !isDoneStatus(a as TodayAppt) && !isWaiting(a)) as TodayAppt[]
  const showMine = todayFilter !== 'assist'
  const showAssist = todayFilter !== 'mine'
  const secCount = (mine: TodayAppt[], assist: TodayAppt[]) => (showMine ? mine.length : 0) + (showAssist ? assist.length : 0)
  const assistRow = (a: TodayAppt) => (
    <ApptCard
      key={a.id}
      appt={a}
      onAction={handleAction}
      onTap={(x) => openApptPopup(x, { readOnly: true })}
      loadingId={updateLoading}
      serviceLabels={serviceMap}
      assistFor={a.assigned_groomer ? a.assigned_groomer.trim().split(/\s+/)[0] : '—'}
    />
  )
  const mixed = (mine: TodayAppt[], assist: TodayAppt[], renderMine: (a: TodayAppt) => React.ReactNode) =>
    [...(showMine ? mine.map(a => ({ a, mine: true })) : []), ...(showAssist ? assist.map(a => ({ a, mine: false })) : [])]
      .sort((x, y) => parseApptMins(x.a.appointment_time) - parseApptMins(y.a.appointment_time))
      .map(({ a, mine: isMine }) => isMine
        ? <div key={a.id} className={todayAssistJobs.length > 0 ? 'border-l-4 border-sky-400 rounded-xl' : ''}>{renderMine(a)}</div>
        : assistRow(a))
  const renderAssistPanel = (includeToday: boolean) => (assistRequests.length > 0 || (includeToday && todayAssistJobs.length > 0)) ? (
    <div className="space-y-3">
      {assistRequests.map(a => (
        <div key={a.id} className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-amber-600">🤝 Assist request</p>
          <p className="text-sm font-semibold text-gray-800">
            {displayName(a.assigned_groomer) || 'A groomer'} wants you to assist with {a.pets?.name ?? 'a pet'}
          </p>
          <p className="text-xs text-gray-500">{formatDate(a.appointment_date)} · {a.appointment_time}</p>
          <p className="text-xs text-amber-700">
            {a.helper_pay_type === 'flat'
              ? `You get a one-time $${Number(a.helper_flat_amount || 0).toFixed(2)}`
              : `You get ${Number(a.helper_commission_percent || 0)}% of their commission + ${Number(a.helper_tip_percent || 0)}% of their tip share`}
          </p>
          <div className="flex gap-2 pt-1">
            <button onClick={() => respondHelper(a.id, true)} disabled={respondingHelperId === a.id}
              className="flex-1 bg-emerald-500 text-white font-semibold text-sm py-2.5 rounded-xl disabled:opacity-50">Accept</button>
            <button onClick={() => respondHelper(a.id, false)} disabled={respondingHelperId === a.id}
              className="flex-1 bg-white text-red-500 border border-red-200 font-semibold text-sm py-2.5 rounded-xl disabled:opacity-50">Decline</button>
          </div>
        </div>
      ))}
      {includeToday && todayAssistJobs.length > 0 && (
        <div className="bg-white border border-amber-200 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-600">🤝 Assisting today</p>
            <p className="text-sm font-bold text-emerald-600">+${todayAssistEarn.toFixed(2)}</p>
          </div>
          <div className="space-y-1">
            {todayAssistJobs.map(a => {
              const e = (a as unknown as { helper_earn?: { comm: number; tip: number } }).helper_earn
              const amt = Number(e?.comm || 0) + Number(e?.tip || 0)
              return (
                <div key={a.id} className="flex justify-between gap-3 text-xs text-gray-600">
                  <span className="min-w-0 truncate">{a.appointment_time} · {a.pets?.name ?? 'Pet'} · for {displayName(a.assigned_groomer) || '—'}</span>
                  <span className="font-semibold whitespace-nowrap">{a.payment_status === 'paid' ? `+$${amt.toFixed(2)}` : 'not paid yet'}</span>
                </div>
              )
            })}
          </div>
          <p className="text-[11px] text-gray-400 mt-2">Your assist earnings count once the client has paid.</p>
        </div>
      )}
    </div>
  ) : null

  // How many of today's appointments are still waiting for acceptance
  const todayUnacceptedCount = appointments.filter(a =>
    a.appointment_date === today &&
    a.status !== 'cancelled' &&
    (a.status === 'rescheduled' || a.status === 'pending' || (a.status === 'confirmed' && !a.groomer_confirmed))
  ).length

  // Calendar
  const calYear = calendarMonth.getFullYear()
  const calMonthIdx = calendarMonth.getMonth()
  const daysInMonth = new Date(calYear, calMonthIdx + 1, 0).getDate()
  const firstDayOfWeek = new Date(calYear, calMonthIdx, 1).getDay()
  const apptsByDate: Record<string, Appointment[]> = {}
  appointments.forEach(a => {
    if (!apptsByDate[a.appointment_date]) apptsByDate[a.appointment_date] = []
    apptsByDate[a.appointment_date].push(a)
  })
  Object.values(apptsByDate).forEach(list => list.sort((a, b) => parseApptMins(a.appointment_time) - parseApptMins(b.appointment_time)))
  const selectedDayAppts = calendarSelected
    ? (apptsByDate[calendarSelected] || [])
    : []

  // Earnings
  // Rates come from the server (current + dated history), not the login cache, so a raise applies from its effective date
  const rateOn = (date: string) => ratesOn(myRates ?? { commission_percent: user?.commission_percent ?? 0, tip_percent: user?.tip_percent ?? 0 }, date)
  const commissionPct = rateOn(today).commission
  const tipPct = rateOn(today).tip
  const now = salonNow(); if (now.getHours() < 4) now.setDate(now.getDate() - 1) // salon (LA) time
  const currentYear = now.getFullYear()
  const weekAgo = new Date(now); weekAgo.setDate(now.getDate() - 6)
  const fmtLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const weekAgoStr = fmtLocal(weekAgo)
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
  const yearStart = `${currentYear}-01-01`
  const todayStr = fmtLocal(now)

  // ── Payroll periods (bi-weekly, anchor: 2026-05-10) ───────────────────────
  const PAYROLL_ANCHOR = new Date(2026, 4, 24) // May 24, 2026 (Sunday); periods run Sun→Sat
  const PERIOD_DAYS = 14
  const daysSinceAnchor = Math.floor((now.getTime() - PAYROLL_ANCHOR.getTime()) / (1000 * 60 * 60 * 24))
  const periodsElapsed = Math.floor(daysSinceAnchor / PERIOD_DAYS)
  // "This Pay" = the most recently COMPLETED period (the one being paid now),
  // not the in-progress one — so subtract a period from the current index.
  const thisPayrollStart = new Date(PAYROLL_ANCHOR); thisPayrollStart.setDate(PAYROLL_ANCHOR.getDate() + (periodsElapsed - 1) * PERIOD_DAYS)
  const thisPayrollEnd = new Date(thisPayrollStart); thisPayrollEnd.setDate(thisPayrollStart.getDate() + PERIOD_DAYS - 1)
  const lastPayrollStart = new Date(thisPayrollStart); lastPayrollStart.setDate(thisPayrollStart.getDate() - PERIOD_DAYS)
  const lastPayrollEnd = new Date(thisPayrollStart); lastPayrollEnd.setDate(thisPayrollStart.getDate() - 1)
  const fmt = fmtLocal
  // "Next Pay" = the period currently in progress (accruing, not yet paid).
  const nextPayrollStart = new Date(thisPayrollStart); nextPayrollStart.setDate(thisPayrollStart.getDate() + PERIOD_DAYS)
  const nextPayrollEnd = new Date(nextPayrollStart); nextPayrollEnd.setDate(nextPayrollStart.getDate() + PERIOD_DAYS - 1)
  const thisPayrollStartStr = fmt(thisPayrollStart)
  const thisPayrollEndStr = fmt(thisPayrollEnd)
  const lastPayrollStartStr = fmt(lastPayrollStart)
  const lastPayrollEndStr = fmt(lastPayrollEnd)
  const nextPayrollStartStr = fmt(nextPayrollStart)
  const nextPayrollEndStr = fmt(nextPayrollEnd)

  const paidAppts = appointments.filter(a => {
    // Count as paid if: payment_status is explicitly set, OR appointment is done with an amount recorded (legacy pre-kiosk-fix appts)
    const countAsPaid =
      a.payment_status === 'paid' ||
      a.payment_status === 'cash_pending' ||
      ((a.status === 'completed' || a.grooming_status === 'done') && a.payment_amount && parseFloat(a.payment_amount) > 0)
    if (!countAsPaid) return false
    if (earningsRange === 'today') return a.appointment_date === todayStr
    if (earningsRange === 'week') return a.appointment_date >= weekAgoStr
    if (earningsRange === 'this_payroll') return a.appointment_date >= thisPayrollStartStr && a.appointment_date <= thisPayrollEndStr
    if (earningsRange === 'next_payroll') return a.appointment_date >= nextPayrollStartStr && a.appointment_date <= nextPayrollEndStr
    if (earningsRange === 'last_payroll') return a.appointment_date >= lastPayrollStartStr && a.appointment_date <= lastPayrollEndStr
    if (earningsRange === 'month') return a.appointment_date >= monthStart
    if (earningsRange === 'year') return a.appointment_date >= yearStart
    return true
  })
  const cashPendingCount = paidAppts.filter(a => a.payment_status === 'cash_pending').length
  // Commission base depends on each appointment's discount_bearer (see
  // lib/commission.ts): store-absorbed discounts add back to the base,
  // groomer-absorbed ones don't, split splits the difference.
  const grossRevenue = paidAppts.reduce((s, a) => s + parseFloat(a.payment_amount || '0') + parseFloat((a as { discount_amount?: string | null }).discount_amount || '0'), 0)
  const totalDiscount = paidAppts.reduce((s, a) => s + parseFloat((a as { discount_amount?: string | null }).discount_amount || '0'), 0)
  const netCollected = grossRevenue - totalDiscount
  const totalRevenue = grossRevenue
  const totalTips = paidAppts.reduce((s, a) => s + parseFloat(a.tip_amount || '0'), 0)
  const commissionableTotal = paidAppts.reduce((s, a) => {
    const paymentAmount = parseFloat(a.payment_amount || '0')
    const discountAmount = parseFloat((a as { discount_amount?: string | null }).discount_amount || '0')
    const bearer = (a as { discount_bearer?: string | null }).discount_bearer
    return s + commissionableAmount(paymentAmount, discountAmount, bearer)
  }, 0)
  const ownCommission = paidAppts.reduce((sum, a) => sum + commissionableAmount(parseFloat(a.payment_amount || '0'), parseFloat((a as { discount_amount?: string | null }).discount_amount || '0'), (a as { discount_bearer?: string | null }).discount_bearer) * rateOn(a.appointment_date).commission / 100, 0)
  const ownTipShare = paidAppts.reduce((sum, a) => sum + parseFloat(a.tip_amount || '0') * rateOn(a.appointment_date).tip / 100, 0)
  // Helper (partner) groomer: what I pay out of my share on appointments where I added a helper…
  let helperPaidComm = 0, helperPaidTip = 0
  for (const a of paidAppts) {
    if (!a.helper_groomer) continue
    const c = commissionableAmount(parseFloat(a.payment_amount || '0'), parseFloat((a as { discount_amount?: string | null }).discount_amount || '0'), (a as { discount_bearer?: string | null }).discount_bearer) * rateOn(a.appointment_date).commission / 100
    const t = parseFloat(a.tip_amount || '0') * rateOn(a.appointment_date).tip / 100
    const cut = helperCut(a, c, t)
    helperPaidComm += cut.comm; helperPaidTip += cut.tip
  }
  // …and what I earn as the helper on someone else's appointments (computed server-side from the owner's rates)
  const helperInRange = (d: string) =>
    earningsRange === 'today' ? d === todayStr
    : earningsRange === 'week' ? d >= weekAgoStr
    : earningsRange === 'this_payroll' ? d >= thisPayrollStartStr && d <= thisPayrollEndStr
    : earningsRange === 'next_payroll' ? d >= nextPayrollStartStr && d <= nextPayrollEndStr
    : earningsRange === 'last_payroll' ? d >= lastPayrollStartStr && d <= lastPayrollEndStr
    : earningsRange === 'month' ? d >= monthStart
    : earningsRange === 'year' ? d >= yearStart
    : true
  const helperJobs = helperAppts.filter(a => a.payment_status === 'paid' && a.helper_status !== 'pending' && helperInRange(a.appointment_date))
  const helperUnpaidJobs = helperAppts.filter(a => a.payment_status !== 'paid' && a.helper_status !== 'pending' && helperInRange(a.appointment_date))
  const helperEarnComm = helperJobs.reduce((s, a) => s + Number((a as unknown as { helper_earn?: { comm: number } }).helper_earn?.comm || 0), 0)
  const helperEarnTip = helperJobs.reduce((s, a) => s + Number((a as unknown as { helper_earn?: { tip: number } }).helper_earn?.tip || 0), 0)
  const commission = ownCommission - helperPaidComm + helperEarnComm
  const tipInPaycheck = ownTipShare - helperPaidTip + helperEarnTip
  const rangeLabelMap = {
    today: 'Today',
    week: 'This Week',
    this_payroll: 'This Pay',
    next_payroll: 'Next Pay',
    last_payroll: 'Last Pay',
    month: 'This Month',
    year: String(currentYear),
  }

  // ── Nav items ────────────────────────────────────────────────────────────
  const navItems: { key: NavKey; label: string; badge?: number; icon: React.ReactNode }[] = [
    {
      key: 'today',
      label: 'Today',
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-6 h-6">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      ),
    },
    {
      key: 'pending',
      label: 'Pending',
      badge: (pendingBadge + assistRequests.length) || undefined,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-6 h-6">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 3" />
        </svg>
      ),
    },
    {
      key: 'calendar',
      label: 'Calendar',
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-6 h-6">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" />
        </svg>
      ),
    },
    {
      key: 'earnings',
      label: 'Earnings',
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-6 h-6">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 6.5v1.3M12 16.2v1.3" />
          <path d="M14.6 10c0-1.1-1.2-2-2.6-2s-2.6.8-2.6 1.8c0 2.3 5.2 1 5.2 3.3c0 1-1.2 1.9-2.6 1.9s-2.6-.9-2.6-2" />
        </svg>
      ),
    },
    {
      key: 'payroll',
      label: 'Payroll',
      badge: payrollUnread || undefined,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-6 h-6">
          <path d="M6 3h9l4 4v14H6z" />
          <path d="M15 3v4h4M9 12h7M9 16h7" />
        </svg>
      ),
    },
  ]

  return (
    <div className="min-h-screen bg-gray-50 pb-24">

      {/* ── Header ──────────────────────────────────────────────────────── */}
      {/* Status-bar cover: keeps scrolled content from showing under time/wifi/battery */}
      <div className="fixed top-0 inset-x-0 z-50 bg-white pointer-events-none" style={{ height: 'env(safe-area-inset-top, 0px)' }} />
      <header className="bg-white border-b border-gray-200" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div className="px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Image src="/logo.png" alt="Kokoni" width={34} height={34} className="rounded-full" />
            <div>
              <p className="text-sm font-bold text-gray-800 leading-tight">{displayName(user?.name) || '—'}</p>
              <p className="text-xs text-gray-500 capitalize leading-tight">{user?.role ?? ''}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            <button
              onClick={handleLogout}
              className="text-xs text-gray-500 border border-gray-200 rounded-lg px-3 py-1.5 ml-1"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      {/* ── Toast ───────────────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 bg-yellow-100 border border-yellow-300 text-yellow-800 px-6 py-3 rounded-full shadow-lg z-50 text-sm font-bold whitespace-nowrap text-center">
          {toast}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TODAY TAB                                                          */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'today' && (
        <div className="px-4 pt-5 pb-4 space-y-5">
          {renderAssistPanel(false)}
          <div>
            <h2 className="text-xl font-bold text-gray-800">Today</h2>
            <p className="text-sm text-gray-400">
              {/* Pinned to the salon's timezone so this renders identically on the
                  server and the client — without it, whenever the server (UTC) and
                  the browser (Pacific) are on different calendar days, React throws
                  a hydration mismatch here that can break other interactive elements
                  on the page (e.g. the pet-tag picker) for the rest of the session. */}
              {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Los_Angeles' })}
            </p>
            <p className="text-sm font-bold text-gray-700 mt-1">
              Total: {(showMine ? todayAppts.length : 0) + (showAssist ? todayAssistJobs.length : 0)}
            </p>
            <p className="text-xs font-medium mt-0.5">
              {todayLate.length > 0 && showMine && <><span className="text-rose-600 font-bold">Late: {todayLate.length}</span> · </>}
              <span className="text-orange-700 font-bold">Upcoming: {secCount(todayComingUp, assistUp)}</span>
              {' · '}
              <span className="text-violet-700 font-bold">Waiting: {secCount(todayWaiting, assistWait)}</span>
              {' · '}
              <span className="text-blue-700 font-bold">In Progress: {secCount(todayInProgress, assistProg)}</span>
              {' · '}
              <span className="text-green-700 font-bold">Done: {secCount(todayDone, assistDone)}</span>
            </p>
            {todayAssistJobs.length > 0 && (
              <div className="flex gap-1.5 mt-3">
                {([['all', `All ${todayAppts.length + todayAssistJobs.length}`], ['mine', `Mine ${todayAppts.length}`], ['assist', `Assist ${todayAssistJobs.length}`]] as const).map(([k, label]) => (
                  <button key={k} onClick={() => setTodayFilter(k)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${todayFilter === k ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-200'}`}>{label}</button>
                ))}
              </div>
            )}
          </div>

          {loading ? (
            <div className="text-center py-16 text-gray-400 text-sm">Loading…</div>
          ) : todayAppts.length === 0 && todayAssistJobs.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <div className="text-4xl mb-3">🌿</div>
              <p className="text-sm font-medium">No accepted appointments today</p>
              {todayUnacceptedCount > 0 && (
                <p className="text-xs mt-2 text-amber-600 font-medium">
                  {todayUnacceptedCount} appointment{todayUnacceptedCount !== 1 ? 's' : ''} waiting in Pending — tap to accept
                </p>
              )}
            </div>
          ) : (
            <>
              {/* Late — overdue, not started yet */}
              {todayLate.length > 0 && showMine && (
                <section className="bg-rose-50 border border-rose-200 rounded-2xl p-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-rose-600 mb-2.5 flex items-center gap-1.5">
                    <span className="inline-block w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                    Late · {todayLate.length}
                  </p>
                  <div className="space-y-2">
                    {todayLate.map(a => (
                      <ApptCard
                        key={a.id}
                        appt={a}
                        onAction={handleAction}
                        onTap={(a) => openApptPopup(a)}
                        onReschedule={(a) => { setRescheduleAppt(a); setRescheduleDate(''); setRescheduleTime(''); setRescheduleSlots([]) }}
                        loadingId={updateLoading}
                        showStart
                        showReschedule
                        showNoShow
                        hideCancel={!isVeryLate(a)}
                        serviceLabels={serviceMap}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Coming Up — sorted earliest first */}
              {secCount(todayComingUp, assistUp) > 0 && (
                <section className="bg-orange-100 border-2 border-orange-300 rounded-2xl p-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-orange-700 mb-2.5">
                    Coming Up · {secCount(todayComingUp, assistUp)}
                  </p>
                  <div className="space-y-2">
                    {mixed(todayComingUp, assistUp, a => (
                      <ApptCard
                        key={a.id}
                        appt={a}
                        onAction={handleAction}
                        onTap={(a) => openApptPopup(a)}
                        loadingId={updateLoading}
                        showStart
                        serviceLabels={serviceMap}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Waiting — checked in, not started */}
              {secCount(todayWaiting, assistWait) > 0 && (
                <section className="bg-violet-100 border-2 border-violet-300 rounded-2xl p-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-violet-700 mb-2.5">
                    Waiting · {secCount(todayWaiting, assistWait)}
                  </p>
                  <div className="space-y-2">
                    {mixed(todayWaiting, assistWait, a => (
                      <ApptCard
                        key={a.id}
                        appt={a}
                        onAction={handleAction}
                        onTap={(a) => openApptPopup(a)}
                        loadingId={updateLoading}
                        showStart
                        serviceLabels={serviceMap}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* In Progress */}
              {secCount(todayInProgress, assistProg) > 0 && (
                <section className="bg-blue-100 border-2 border-blue-300 rounded-2xl p-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-blue-700 mb-2.5 flex items-center gap-1.5">
                    <span className="inline-block w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                    In Progress · {secCount(todayInProgress, assistProg)}
                  </p>
                  <div className="space-y-2">
                    {mixed(todayInProgress, assistProg, a => (
                      <ApptCard
                        key={a.id}
                        appt={a}
                        onAction={handleAction}
                        onTap={(a) => openApptPopup(a)}
                        loadingId={updateLoading}
                        showComplete
                        serviceLabels={serviceMap}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Done */}
              {secCount(todayDone, assistDone) > 0 && (
                <section className="bg-green-100 border-2 border-green-300 rounded-2xl p-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-green-700 mb-2.5">
                    Done · {secCount(todayDone, assistDone)}
                  </p>
                  <div className="space-y-2">
                    {mixed(todayDone, assistDone, a => (
                      <ApptCard
                        key={a.id}
                        appt={a}
                        onAction={handleAction}
                        onTap={(a) => openApptPopup(a)}
                        loadingId={updateLoading}
                        serviceLabels={serviceMap}
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* PENDING / UPCOMING TAB                                             */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'pending' && (
        <div className="px-4 pt-5 pb-4 space-y-5">
          {renderAssistPanel(false)}
          <div>
            <h2 className="text-xl font-bold text-gray-800">Pending</h2>
            <p className="text-sm text-gray-400">
              {pendingBadge > 0
                ? `${pendingBadge} appointment${pendingBadge !== 1 ? 's' : ''} need your acceptance`
                : 'All caught up ✓'}
            </p>
          </div>

          {loading ? (
            <div className="text-center py-16 text-gray-400 text-sm">Loading…</div>
          ) : (() => {
            const needsAcceptance = upcomingAppts.filter(
              a => a.status === 'rescheduled' ||
                a.status === 'pending' ||
                (a.status === 'confirmed' && !a.groomer_confirmed)
            )
            return needsAcceptance.length === 0 ? (
              <div className="text-center py-16 text-gray-400">
                <div className="text-4xl mb-3">✨</div>
                <p className="text-sm font-medium">No pending appointments</p>
                <p className="text-xs mt-1">All assignments accepted</p>
              </div>
            ) : (
              <div className="space-y-2">
                {needsAcceptance.map(a => (
                  <ApptCard
                    key={a.id}
                    appt={a}
                    onAction={handleAction}
                    onAccept={handleAccept}
                    onDecline={handleDecline}
                    loadingId={updateLoading}
                    showAccept
                    showDateBadge
                    serviceLabels={serviceMap}
                  />
                ))}
              </div>
            )
          })()}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* CALENDAR TAB                                                       */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'calendar' && (
        <div className="px-4 pt-5 pb-4">

          {/* View toggle */}
          <div className="flex gap-1.5 mb-4">
            {(['3day', 'week', 'month'] as const).map(v => (
              <button
                key={v}
                onClick={() => { setCalView(v); setCalendarSelected(null) }}
                className={`flex-1 py-1.5 rounded-full text-xs font-semibold border transition-colors
                  ${calView === v
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-gray-600 border-gray-200'
                  }`}
              >
                {v === '3day' ? '3 Days' : v === 'week' ? 'Week' : 'Month'}
              </button>
            ))}
          </div>

          {/* Navigation */}
          {(() => {
            // Derive title and nav step based on view
            let title = ''
            if (calView === 'month') {
              title = calendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
            } else if (calView === 'week') {
              const sow = new Date(calendarMonth)
              sow.setDate(calendarMonth.getDate() - calendarMonth.getDay())
              const eow = new Date(sow); eow.setDate(sow.getDate() + 6)
              title = `${sow.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${eow.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
            } else {
              const end = new Date(calendarMonth); end.setDate(calendarMonth.getDate() + 2)
              title = `${calendarMonth.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
            }
            const goBack = () => {
              setCalendarMonth(m => {
                const d = new Date(m)
                if (calView === 'month') d.setMonth(d.getMonth() - 1)
                else if (calView === 'week') d.setDate(d.getDate() - 7)
                else d.setDate(d.getDate() - 3)
                return d
              })
              setCalendarSelected(null)
            }
            const goFwd = () => {
              setCalendarMonth(m => {
                const d = new Date(m)
                if (calView === 'month') d.setMonth(d.getMonth() + 1)
                else if (calView === 'week') d.setDate(d.getDate() + 7)
                else d.setDate(d.getDate() + 3)
                return d
              })
              setCalendarSelected(null)
            }
            return (
              <div className="flex items-center justify-between mb-4">
                <button onClick={goBack} className="w-9 h-9 flex items-center justify-center rounded-full bg-gray-100 text-gray-600 text-lg font-light">‹</button>
                <span className="text-sm font-bold text-gray-800">{title}</span>
                <button onClick={goFwd} className="w-9 h-9 flex items-center justify-center rounded-full bg-gray-100 text-gray-600 text-lg font-light">›</button>
              </div>
            )
          })()}

          {/* ── MONTH VIEW ──────────────────────────────────────────────── */}
          {calView === 'month' && (
            <>
              <div className="grid grid-cols-7 mb-1">
                {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
                  <div key={d} className="text-center text-xs font-semibold text-gray-400 py-1">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-x-0.5 gap-y-1">
                {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                  <div key={`blank-${i}`} />
                ))}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const day = i + 1
                  const dateStr = `${calYear}-${String(calMonthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                  const dayAppts = apptsByDate[dateStr] || []
                  const isToday = dateStr === today
                  const isSelected = dateStr === calendarSelected
                  const closed = isStoreClosed(dateStr)
                  return (
                    <button
                      key={day}
                      onClick={() => setCalendarSelected(isSelected ? null : dateStr)}
                      className={`flex flex-col items-start p-0.5 rounded-lg text-left transition-colors min-h-[52px] border
                        ${isSelected ? 'bg-sky-50 border-sky-300 ring-2 ring-sky-400' : isToday ? 'bg-sky-50 border-sky-200' : closed ? 'bg-gray-100 border-gray-200' : 'border-gray-100 hover:bg-gray-50 hover:border-gray-200'}`}
                    >
                      <span className={`text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full mb-0.5 self-center
                        ${isToday ? 'bg-sky-500 text-white' : isSelected ? 'text-sky-600' : 'text-gray-600'}`}>
                        {day}
                      </span>
                      {closed && <span className="w-full text-center text-[9px] font-semibold text-gray-400 leading-tight">Closed</span>}
                      {dayAppts.slice(0, 3).map((a, idx) => {
                        const timeStr = formatTime(a.appointment_time).replace(':00', '').replace(' AM', 'a').replace(' PM', 'p')
                        const svcLabel = serviceMap[a.service] ?? a.service
                        const svcShort = a.service === 'bath_brush' ? 'B&B' : a.service === 'asian_fusion' ? 'AF' : a.service === 'simply_cute' ? 'SC' : svcLabel.slice(0, 3).toUpperCase()
                        const chipColor = a.is_new_client ? 'bg-amber-100 text-amber-700' : a.service === 'bath_brush' ? 'bg-teal-100 text-teal-700' : a.service === 'asian_fusion' ? 'bg-pink-100 text-pink-700' : a.service === 'simply_cute' ? 'bg-sky-100 text-sky-700' : 'bg-gray-100 text-gray-600'
                        return (
                          <span key={idx} className={`w-full text-[10px] font-semibold rounded px-0.5 py-px mb-px truncate leading-tight ${chipColor}`}>
                            {a.is_new_client && '⭐'}{timeStr} {svcShort}
                          </span>
                        )
                      })}
                      {dayAppts.length > 3 && <span className="text-[10px] text-gray-400 font-medium px-0.5">+{dayAppts.length - 3}</span>}
                    </button>
                  )
                })}
              </div>
            </>
          )}

          {/* ── WEEK VIEW ───────────────────────────────────────────────── */}
          {calView === 'week' && (() => {
            const sow = new Date(calendarMonth)
            sow.setDate(calendarMonth.getDate() - calendarMonth.getDay())
            const weekDays = Array.from({ length: 7 }, (_, i) => {
              const d = new Date(sow); d.setDate(sow.getDate() + i); return d
            })
            const dayNames = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
            return (
              <div className="flex gap-1 mb-2">
                {weekDays.map((d, i) => {
                  const dateStr = d.toISOString().split('T')[0]
                  const dayAppts = apptsByDate[dateStr] || []
                  const isToday = dateStr === today
                  const isSelected = dateStr === calendarSelected
                  const closed = isStoreClosed(dateStr)
                  return (
                    <button
                      key={i}
                      onClick={() => setCalendarSelected(isSelected ? null : dateStr)}
                      className={`flex-1 flex flex-col items-center py-2 px-0.5 rounded-xl transition-colors
                        ${isSelected ? 'bg-sky-50 ring-2 ring-sky-400' : isToday ? 'bg-sky-50' : closed ? 'bg-gray-100 border border-gray-200' : 'bg-white border border-gray-100 hover:bg-gray-50'}`}
                    >
                      <span className="text-[10px] font-semibold text-gray-400 mb-0.5">{dayNames[d.getDay()]}</span>
                      <span className={`text-sm font-bold w-7 h-7 flex items-center justify-center rounded-full
                        ${isToday ? 'bg-sky-500 text-white' : isSelected ? 'text-sky-600' : 'text-gray-700'}`}>
                        {d.getDate()}
                      </span>
                      {closed && <span className="text-[9px] font-semibold text-gray-400 mt-0.5">Closed</span>}
                      <div className="flex flex-wrap justify-center gap-0.5 mt-1.5">
                        {dayAppts.slice(0, 3).map((a, idx) => {
                          const dotColor = a.is_new_client ? 'bg-amber-400' : a.service === 'bath_brush' ? 'bg-teal-400' : a.service === 'asian_fusion' ? 'bg-pink-400' : 'bg-sky-400'
                          return <span key={idx} className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                        })}
                        {dayAppts.length > 3 && <span className="text-[8px] text-gray-400 leading-none">+{dayAppts.length - 3}</span>}
                      </div>
                    </button>
                  )
                })}
              </div>
            )
          })()}

          {/* ── 3-DAY VIEW ──────────────────────────────────────────────── */}
          {calView === '3day' && (() => {
            const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
            const threeDays = Array.from({ length: 3 }, (_, i) => {
              const d = new Date(calendarMonth); d.setDate(calendarMonth.getDate() + i); return d
            })
            return (
              <div className="grid grid-cols-3 gap-2 mb-2">
                {threeDays.map((d, i) => {
                  const dateStr = d.toISOString().split('T')[0]
                  const dayAppts = apptsByDate[dateStr] || []
                  const isToday = dateStr === today
                  const isSelected = dateStr === calendarSelected
                  const closed = isStoreClosed(dateStr)
                  return (
                    <button
                      key={i}
                      onClick={() => setCalendarSelected(isSelected ? null : dateStr)}
                      className={`flex flex-col items-start p-2 rounded-xl transition-colors min-h-[110px]
                        ${isSelected ? 'bg-sky-50 ring-2 ring-sky-400' : isToday ? 'bg-sky-50' : closed ? 'bg-gray-100 border border-gray-200' : 'bg-white border border-gray-100 hover:bg-gray-50'}`}
                    >
                      <div className="flex items-center justify-between w-full mb-1.5">
                        <span className="text-[10px] font-semibold text-gray-400">{dayNames[d.getDay()]}</span>
                        <span className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full
                          ${isToday ? 'bg-sky-500 text-white' : isSelected ? 'text-sky-600' : 'text-gray-700'}`}>
                          {d.getDate()}
                        </span>
                      </div>
                      {closed && <span className="text-[10px] font-semibold text-gray-400 mb-1">Closed</span>}
                      {dayAppts.slice(0, 4).map((a, idx) => {
                        const timeStr = formatTime(a.appointment_time).replace(':00', '').replace(' AM', 'a').replace(' PM', 'p')
                        const svcLabel = serviceMap[a.service] ?? a.service
                        const svcShort = a.service === 'bath_brush' ? 'B&B' : a.service === 'asian_fusion' ? 'AF' : a.service === 'simply_cute' ? 'SC' : svcLabel.slice(0, 3).toUpperCase()
                        const chipColor = a.is_new_client ? 'bg-amber-100 text-amber-700' : a.service === 'bath_brush' ? 'bg-teal-100 text-teal-700' : a.service === 'asian_fusion' ? 'bg-pink-100 text-pink-700' : a.service === 'simply_cute' ? 'bg-sky-100 text-sky-700' : 'bg-gray-100 text-gray-600'
                        return (
                          <span key={idx} className={`w-full text-[10px] font-semibold rounded px-0.5 py-px mb-0.5 truncate leading-tight ${chipColor}`}>
                            {a.is_new_client && '⭐'}{timeStr} {svcShort}
                          </span>
                        )
                      })}
                      {dayAppts.length > 4 && <span className="text-[10px] text-gray-400 font-medium">+{dayAppts.length - 4}</span>}
                    </button>
                  )
                })}
              </div>
            )
          })()}

          {/* Legend */}
          <div className="flex items-center gap-3 mt-3 flex-wrap">
            <span className="flex items-center gap-1 text-[11px] text-gray-500"><span className="w-2.5 h-2.5 rounded bg-sky-100 border border-sky-300 inline-block"/>SC</span>
            <span className="flex items-center gap-1 text-[11px] text-gray-500"><span className="w-2.5 h-2.5 rounded bg-teal-100 border border-teal-300 inline-block"/>B&B</span>
            <span className="flex items-center gap-1 text-[11px] text-gray-500"><span className="w-2.5 h-2.5 rounded bg-pink-100 border border-pink-300 inline-block"/>AF</span>
            <span className="flex items-center gap-1 text-[11px] text-gray-500"><span className="text-amber-500">⭐</span>First Visit</span>
          </div>

          {/* Selected day — time-slot view */}
          {calendarSelected && (
            <div ref={selectedDayPanelRef} className="mt-4 bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              {/* Day header */}
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <p className="text-sm font-bold text-gray-800">
                  {new Date(calendarSelected + 'T12:00:00').toLocaleDateString('en-US', {
                    weekday: 'long', month: 'long', day: 'numeric',
                  })}
                </p>
                <button onClick={() => setCalendarSelected(null)} className="text-gray-400 text-lg leading-none">×</button>
              </div>

              {selectedDayAppts.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-8">No appointments this day</p>
              ) : (
                <div className="divide-y divide-gray-50">
                  {selectedDayAppts.map(appt => {
                    return (
                      <div
                        key={appt.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => openApptPopup(appt)}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') openApptPopup(appt) }}
                        className="w-full min-w-0 flex items-stretch min-h-[64px] text-left hover:bg-gray-50 active:bg-gray-100 transition-colors cursor-pointer"
                      >
                        {/* Time column */}
                        <div className="w-16 flex-shrink-0 flex items-center justify-end pr-3 py-3">
                          <span className="text-xs font-semibold text-gray-400">{formatTime(appt.appointment_time)}</span>
                        </div>
                        {/* Appointment card */}
                        <div className={`flex-1 min-w-0 border-l border-gray-100 my-2 mr-3 rounded-xl px-3 py-2 flex items-center gap-3 overflow-hidden ${
                          appt.is_new_client ? 'bg-amber-50 border-2 border-amber-300' :
                          appt.service === 'simply_cute' ? 'bg-sky-50 border border-sky-200' :
                          appt.service === 'bath_brush'  ? 'bg-teal-50 border border-teal-200' :
                          appt.service === 'asian_fusion'? 'bg-pink-50 border border-pink-200' :
                          'bg-gray-50 border border-gray-200'
                        }`}>
                          {/* Photo — has one: tap enlarges it; no photo yet: tap uploads directly */}
                          <div className="relative group flex-shrink-0">
                            {appt.pets?.photo_url
                              ? <img src={appt.pets.photo_url} className="w-10 h-10 rounded-full object-cover flex-shrink-0" alt="" />
                              : <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-xl flex-shrink-0">🐾</div>
                            }
                            {appt.pets?.id && (
                              appt.pets.photo_url ? (
                                <button
                                  type="button"
                                  onClick={e => { e.stopPropagation(); setPetPhotoLightbox({ petId: appt.pets!.id!, url: appt.pets!.photo_url!, name: appt.pets?.name }) }}
                                  className="absolute inset-0 rounded-full flex items-center justify-center cursor-pointer transition-all bg-black/0 group-hover:bg-black/30"
                                >
                                  <span className="text-white text-[10px] opacity-0 group-hover:opacity-100">🔍</span>
                                </button>
                              ) : (
                                <label
                                  onClick={e => e.stopPropagation()}
                                  className={`absolute inset-0 rounded-full flex items-center justify-center cursor-pointer transition-all
                                    ${uploadingPetId===appt.pets.id ? 'bg-black/50' : uploadDonePetId===appt.pets.id ? 'bg-green-500/80' : 'bg-black/0 group-hover:bg-black/40 active:bg-black/40'}`}
                                >
                                  <input type="file" accept="image/*" className="hidden"
                                    onChange={e => { const f = e.target.files?.[0]; if (f && appt.pets?.id) uploadPetPhotoPopup(appt.pets.id, f) }} />
                                  {uploadingPetId===appt.pets.id
                                    ? <svg className="w-3.5 h-3.5 text-white animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                                    : uploadDonePetId===appt.pets.id
                                      ? <span className="text-white text-sm font-bold">✓</span>
                                      : <span className="text-white text-[10px] opacity-0 group-hover:opacity-100">📷</span>}
                                </label>
                              )
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="font-semibold text-gray-800 text-sm truncate">{appt.pets?.name}{appt.payment_amount ? <span className="ml-1 inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-400 text-white text-[10px] font-bold leading-none">$</span> : null}</p>
                              {appt.is_new_client && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-400 text-white font-bold flex-shrink-0">⭐ First Visit</span>
                              )}
                            </div>
                            <p className="text-xs text-gray-500 truncate">{serviceMap[appt.service] ?? appt.service}</p>
                            {appt.clients?.name && <p className="text-xs text-gray-400 truncate">{appt.clients.name}</p>}
                          </div>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${
                            appt.status === 'pending'   ? 'bg-amber-100 text-amber-700' :
                            appt.status === 'confirmed' ? 'bg-emerald-100 text-emerald-700' :
                            appt.status === 'completed' ? 'bg-gray-100 text-gray-500' :
                            'bg-red-100 text-red-500'
                          }`}>{appt.status}</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* EARNINGS TAB                                                       */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'earnings' && (
        <div className="px-4 pt-5 pb-4 space-y-4">
          <h2 className="text-xl font-bold text-gray-800">My Earnings</h2>

          {/* Payroll period info */}
          {(() => {
            const fmtDate = (s: string) => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            const payday = (endStr: string) => {
              const d = new Date(endStr + 'T12:00:00'); d.setDate(d.getDate() + 6)
              return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            }
            return (
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-gray-100 border border-gray-200 rounded-2xl px-3 py-2.5">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wide">This Pay Period</p>
                  <p className="text-sm font-bold text-gray-800 mt-0.5">
                    {fmtDate(thisPayrollStartStr)} – {fmtDate(thisPayrollEndStr)}
                  </p>
                  <p className="text-[11px] text-gray-500 mt-1">💰 Payday: {payday(thisPayrollEndStr)}</p>
                </div>
                <div className="bg-gray-50 border border-gray-100 rounded-2xl px-3 py-2.5">
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">Next Pay Period</p>
                  <p className="text-sm font-bold text-gray-600 mt-0.5">
                    {fmtDate(nextPayrollStartStr)} – {fmtDate(nextPayrollEndStr)}
                  </p>
                  <p className="text-[11px] text-gray-400 mt-1">🗓️ Payday: {payday(nextPayrollEndStr)}</p>
                </div>
              </div>
            )
          })()}

          {/* Range selector */}
          <div className="grid grid-cols-5 gap-1.5">
            {(['today', 'next_payroll', 'this_payroll', 'last_payroll', 'month'] as const).map(r => (
              <button
                key={r}
                onClick={() => setEarningsRange(r)}
                className={`py-1.5 rounded-full text-xs font-semibold border transition-colors
                  ${earningsRange === r
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-gray-600 border-gray-200'
                  }`}
              >
                {rangeLabelMap[r]}
              </button>
            ))}
          </div>

          {/* Revenue & Commission */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-sky-50 rounded-2xl p-4 border border-sky-100">
              <p className="text-xl font-bold text-sky-700">${totalRevenue.toFixed(2)}</p>
              <p className="text-xs text-sky-600 font-medium mt-1">Service Revenue</p>
              <p className="text-xs text-sky-400 mt-0.5">{paidAppts.length} appt{paidAppts.length !== 1 ? 's' : ''}{cashPendingCount > 0 ? ` · ${cashPendingCount} cash pending` : ''}{totalDiscount > 0 ? ' · before discount' : ''}</p>
            </div>
            <div className="bg-violet-50 rounded-2xl p-4 border border-violet-100">
              <p className="text-xl font-bold text-violet-700">${ownCommission.toFixed(2)}</p>
              <p className="text-xs text-violet-600 font-medium mt-1">Commission</p>
              <p className="text-xs text-violet-400 mt-0.5">{commissionPct}% commission rate</p>
            </div>
          </div>

          {/* Revenue breakdown */}
          <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-1">Revenue Breakdown</p>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Original price (before discount)</span>
              <span className="font-semibold text-gray-700">${grossRevenue.toFixed(2)}</span>
            </div>
            {totalDiscount > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-pink-500">Discounts given</span>
                <span className="font-semibold text-pink-500">−${totalDiscount.toFixed(2)}</span>
              </div>
            )}
            {totalDiscount > 0 && (
              <div className="flex justify-between text-sm border-t border-gray-100 pt-1.5">
                <span className="text-gray-500">Collected by salon</span>
                <span className="font-semibold text-gray-700">${netCollected.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm border-t border-gray-100 pt-1.5">
              <span className="text-violet-600 font-semibold">Your commission</span>
              <span className="font-bold text-violet-700">${ownCommission.toFixed(2)}</span>
            </div>
            {totalDiscount > 0 && <p className="text-[11px] text-gray-400 pt-1">Your commission base reflects each coupon&apos;s discount settings — store-covered discounts don&apos;t reduce your commission, groomer-covered ones do.</p>}
          </div>

          {/* Tips — groomer gets tipPct%, store keeps the rest */}
          <div className="bg-emerald-50 rounded-2xl border border-emerald-100 p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-bold text-emerald-800">Total Tips</p>
              <p className="text-xl font-bold text-emerald-700">${totalTips.toFixed(2)}</p>
            </div>
            <div className="flex items-center justify-between bg-white rounded-xl px-3 py-2">
              <div>
                <p className="text-xs font-semibold text-gray-700">Average tip{netCollected > 0 ? ` (${(totalTips / netCollected * 100).toFixed(1)}%)` : ''}</p>
              </div>
              <p className="text-base font-bold text-emerald-700">${ownTipShare.toFixed(2)}</p>
            </div>
          </div>

          {/* My own dogs subtotal (shown when assists are involved, so it doesn't get lost in the total) */}
          {(helperPaidComm > 0 || helperPaidTip > 0 || helperJobs.length > 0) && (
            <div className="bg-violet-50 rounded-2xl border border-violet-100 p-4 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-violet-800">My Dogs Total · {paidAppts.length} appt{paidAppts.length !== 1 ? 's' : ''}</p>
                <p className="text-xs text-violet-500">
                  <span className="font-semibold text-emerald-600">Commission ${ownCommission.toFixed(2)}</span> + <span className="font-semibold text-sky-600">Tips ${ownTipShare.toFixed(2)}</span> · before assist
                </p>
              </div>
              <p className="text-2xl font-bold text-violet-700">${(ownCommission + ownTipShare).toFixed(2)}</p>
            </div>
          )}

          {/* Helper adjustments */}
          {(helperPaidComm > 0 || helperPaidTip > 0 || helperJobs.length > 0) && (
            <div className="bg-amber-50 rounded-2xl border border-amber-100 p-4 space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-widest text-amber-600 mb-1">🤝 Assist</p>
              {(helperPaidComm > 0 || helperPaidTip > 0) && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Paid to my assists (deducted from Take-Home)</span>
                  <span className="font-semibold text-red-500">−${(helperPaidComm + helperPaidTip).toFixed(2)}</span>
                </div>
              )}
              {(helperPaidComm > 0 || helperPaidTip > 0) && (
                <div className="border-t border-amber-100 pt-1.5 mt-1 space-y-1">
                  {paidAppts.filter(a => a.helper_groomer).map(a => {
                    const c = commissionableAmount(parseFloat(a.payment_amount || '0'), parseFloat((a as { discount_amount?: string | null }).discount_amount || '0'), (a as { discount_bearer?: string | null }).discount_bearer) * rateOn(a.appointment_date).commission / 100
                    const cut = helperCut(a, c, parseFloat(a.tip_amount || '0') * rateOn(a.appointment_date).tip / 100)
                    return (
                      <div key={a.id} className="flex justify-between gap-3 text-xs">
                        <span className="text-gray-500 min-w-0 truncate">{formatDate(a.appointment_date)} · {a.pets?.name ?? 'Pet'} · Assist by {displayName(a.helper_groomer)}</span>
                        <span className="font-semibold text-red-500 whitespace-nowrap">−${(cut.comm + cut.tip).toFixed(2)}</span>
                      </div>
                    )
                  })}
                </div>
              )}
              {helperJobs.length > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Earned assisting others · {helperJobs.length} appt{helperJobs.length !== 1 ? 's' : ''} (added to Take-Home)</span>
                  <span className="font-semibold text-emerald-600">+${(helperEarnComm + helperEarnTip).toFixed(2)}</span>
                </div>
              )}
              {helperJobs.length > 0 && (
                <div className="border-t border-amber-100 pt-1.5 mt-1 space-y-1">
                  {helperJobs.map(a => {
                    const e = (a as unknown as { helper_earn?: { comm: number; tip: number } }).helper_earn
                    return (
                      <div key={a.id} className="text-xs">
                        <div className="flex justify-between gap-3">
                          <span className="text-gray-500 min-w-0 truncate">{formatDate(a.appointment_date)} · {a.pets?.name ?? 'Pet'} · Assist for {displayName(a.assigned_groomer) || '—'}</span>
                          <span className="font-semibold text-emerald-600 whitespace-nowrap">+${((e?.comm || 0) + (e?.tip || 0)).toFixed(2)}</span>
                        </div>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {a.payment_status === 'paid' ? <>Paid ${parseFloat(a.payment_amount || '0').toFixed(2)} · <span className="font-semibold text-sky-600">Tip ${parseFloat(a.tip_amount || '0').toFixed(2)}</span></> : 'Not paid yet'}
                          {' · '}
                          {a.helper_pay_type === 'flat'
                            ? <span className="font-semibold text-amber-700">Flat ${Number(a.helper_flat_amount || 0).toFixed(2)}</span>
                            : <span className="font-semibold text-amber-700">You get {Number(a.helper_commission_percent || 0)}% of commission + {Number(a.helper_tip_percent || 0)}% of tip share</span>}
                        </p>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Take-home total */}
          <div className="bg-indigo-50 rounded-2xl border border-indigo-200 p-4">
            <div className={`flex items-center justify-between ${earningsRange === 'today' ? 'cursor-pointer' : ''}`} onClick={() => { if (earningsRange === 'today') setShowEarnDetail(v => !v) }}>
              <div>
                <p className="text-sm font-bold text-indigo-800">Total Earnings{earningsRange === 'today' && <span className="ml-1.5 inline-flex items-center justify-center w-6 h-6 rounded-full bg-violet-100 text-violet-600 text-sm font-bold align-middle">{showEarnDetail ? '▲' : '▼'}</span>}</p>
                <p className="text-xs text-gray-400">
                  {earningsRange === 'this_payroll'
                    ? `${thisPayrollStartStr} – ${thisPayrollEndStr}`
                    : earningsRange === 'next_payroll'
                    ? `${nextPayrollStartStr} – ${nextPayrollEndStr}`
                    : earningsRange === 'last_payroll'
                    ? `${lastPayrollStartStr} – ${lastPayrollEndStr}`
                    : rangeLabelMap[earningsRange]}
                </p>
              </div>
              <p className="text-3xl font-bold text-indigo-700">${(commission + tipInPaycheck).toFixed(2)}</p>
            </div>
            <p className="text-xs text-indigo-500 mt-2">
              Commission ${ownCommission.toFixed(2)} + Tips ${ownTipShare.toFixed(2)}
              {(helperPaidComm + helperPaidTip) > 0 && <span className="font-semibold text-red-500"> − Assist ${(helperPaidComm + helperPaidTip).toFixed(2)}</span>}
              {(helperEarnComm + helperEarnTip) > 0 && <span className="font-semibold text-emerald-600"> + Assisting ${(helperEarnComm + helperEarnTip).toFixed(2)}</span>}
            </p>
            {earningsRange === 'today' && showEarnDetail && (
              <div className="mt-3 pt-3 border-t border-gray-100 space-y-2">
                {paidAppts.length === 0 && helperJobs.length === 0 && helperUnpaidJobs.length === 0 && <p className="text-xs text-gray-400">No appointments.</p>}
                {[...paidAppts].sort((x, y) => (x.appointment_date + (x.appointment_time || '')).localeCompare(y.appointment_date + (y.appointment_time || ''))).map(a => {
                  const pay = parseFloat(a.payment_amount || '0')
                  const disc = parseFloat((a as { discount_amount?: string | null }).discount_amount || '0')
                  const c = commissionableAmount(pay, disc, (a as { discount_bearer?: string | null }).discount_bearer)
                  const comm = c * rateOn(a.appointment_date).commission / 100
                  const tipShare = parseFloat(a.tip_amount || '0') * rateOn(a.appointment_date).tip / 100
                  const cut = a.helper_groomer ? helperCut(a, comm, tipShare) : { comm: 0, tip: 0 }
                  const net = comm + tipShare - cut.comm - cut.tip
                  return (
                    <div key={a.id} className="flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-700 truncate">{a.pets?.name ?? 'Pet'}</p>
                        <p className="text-gray-400">Service ${(pay + disc).toFixed(2)}{disc > 0 ? ` − disc $${disc.toFixed(2)}` : ''} · <span className="font-semibold text-emerald-600">Comm ${comm.toFixed(2)}</span> · <span className="font-semibold text-sky-600">Tip ${tipShare.toFixed(2)}</span>{a.helper_groomer && <span className="font-semibold text-red-500"> · Assist −${(cut.comm + cut.tip).toFixed(2)}</span>}</p>
                      </div>
                      <span className="font-bold text-gray-800 whitespace-nowrap">${net.toFixed(2)}</span>
                    </div>
                  )
                })}
                {helperJobs.map(a => {
                  const e = (a as unknown as { helper_earn?: { comm: number; tip: number } }).helper_earn
                  return (
                    <div key={a.id} className="flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-700 truncate">{a.pets?.name ?? 'Pet'}</p>
                        <p className="text-gray-400">Assist for {displayName(a.assigned_groomer) || '—'}</p>
                      </div>
                      <span className="font-bold text-emerald-600 whitespace-nowrap">+${((e?.comm || 0) + (e?.tip || 0)).toFixed(2)}</span>
                    </div>
                  )
                })}
                {helperUnpaidJobs.map(a => (
                  <div key={a.id} className="flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-700 truncate">{a.pets?.name ?? 'Pet'}</p>
                      <p className="text-gray-400">Assist for {displayName(a.assigned_groomer) || '—'}</p>
                    </div>
                    <span className="text-gray-400 whitespace-nowrap">not paid yet</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {paidAppts.length === 0 && helperUnpaidJobs.length === 0 && (
            <p className="text-center text-sm text-gray-400 py-2">No completed appointments in this period.</p>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* RESCHEDULE MODAL                                                   */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {rescheduleAppt && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setRescheduleAppt(null)} />
          <div className="relative bg-white rounded-t-3xl w-full max-w-lg px-5 pt-5 pb-8 shadow-2xl max-h-[90vh] overflow-y-auto">
            {/* Handle bar */}
            <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mb-4" />

            <h3 className="text-base font-bold text-gray-800 mb-0.5">🔄 Reschedule Appointment</h3>
            <p className="text-xs text-gray-400 mb-4">
              {rescheduleAppt.pets?.name} · {rescheduleAppt.appointment_time} · {rescheduleAppt.appointment_date}
            </p>

            {/* Date picker */}
            <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">New Date</p>
            <input
              type="date"
              value={rescheduleDate}
              min={new Date().toISOString().split('T')[0]}
              onChange={async e => {
                const d = e.target.value
                setRescheduleDate(d)
                setRescheduleTime('')
                if (d) {
                  const res = await fetch(`/api/slots?date=${d}&t=${Date.now()}`)
                  const data = await res.json()
                  setRescheduleSlots(Array.isArray(data.slots) ? data.slots : [])
                }
              }}
              className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />

            {/* Time picker — available slots */}
            {rescheduleDate && (
              <>
                <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">New Time</p>
                {rescheduleSlots.length === 0 ? (
                  <p className="text-sm text-gray-400 italic mb-4">No available slots on this date.</p>
                ) : (
                  <div className="grid grid-cols-3 gap-2 mb-4">
                    {rescheduleSlots.map(t => (
                      <button
                        key={t}
                        onClick={() => setRescheduleTime(t)}
                        className={`py-2 text-sm font-medium rounded-xl border-2 transition-all ${
                          rescheduleTime === t
                            ? 'bg-amber-500 text-white border-amber-500'
                            : 'border-gray-100 text-gray-700 hover:border-amber-300'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Confirm button */}
            <button
              disabled={!rescheduleDate || !rescheduleTime || rescheduleLoading}
              onClick={async () => {
                if (!rescheduleDate || !rescheduleTime) return
                setRescheduleLoading(true)
                try {
                  const res = await fetch(`/api/admin/appointments/${rescheduleAppt.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'reschedule', appointment_date: rescheduleDate, appointment_time: rescheduleTime }),
                  })
                  if (res.ok) {
                    showToast('✓ Appointment rescheduled!')
                    setAppointments(prev => prev.map(a =>
                      a.id === rescheduleAppt.id
                        ? { ...a, appointment_date: rescheduleDate, appointment_time: rescheduleTime, status: 'pending', groomer_confirmed: false }
                        : a
                    ))
                    setRescheduleAppt(null)
                  } else {
                    showToast('Failed to reschedule')
                  }
                } catch { showToast('Failed to reschedule') }
                finally { setRescheduleLoading(false) }
              }}
              className="w-full py-3 rounded-2xl text-sm font-bold bg-amber-500 text-white disabled:opacity-40 active:bg-amber-600 transition-colors"
            >
              {rescheduleLoading ? 'Saving…' : rescheduleDate && rescheduleTime ? `Confirm — ${rescheduleTime} on ${rescheduleDate}` : 'Pick a date & time above'}
            </button>

            <button
              onClick={() => setRescheduleAppt(null)}
              className="w-full mt-2 py-2.5 rounded-2xl text-sm font-semibold text-gray-500 bg-gray-100 active:bg-gray-200 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* CLIENT PROFILE MODAL                                               */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {selectedAppt && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => closeApptPopup()} />
          {/* Sheet */}
          <div className="relative bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            {/* Drag handle */}
            <div className="flex justify-center pt-3 pb-1 sm:hidden">
              <div className="w-10 h-1 bg-gray-200 rounded-full" />
            </div>
            {/* Header */}
            <div className={`px-5 py-4 border-b border-gray-100 flex items-center justify-between flex-shrink-0 ${
              selectedAppt.service === 'simply_cute' ? 'bg-sky-50'
              : selectedAppt.service === 'bath_brush' ? 'bg-teal-50'
              : selectedAppt.service === 'asian_fusion' ? 'bg-pink-50'
              : 'bg-gray-50'
            }`}>
              <div>
                <h3 className="font-bold text-gray-800 text-base">{selectedAppt.pets?.name ?? 'Appointment'}</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {formatDate(selectedAppt.appointment_date)} · {formatTime(selectedAppt.appointment_time)}
                </p>
              </div>
              <button onClick={() => closeApptPopup()}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-white/70 text-gray-500 text-lg font-light hover:bg-white">×</button>
            </div>

            {popupReadOnly && (
              <div className={`px-5 py-2.5 border-b flex items-center justify-between gap-2 flex-shrink-0 ${selectedAppt.helper_groomer && !sameStaffName(user?.name, selectedAppt.assigned_groomer) ? 'bg-amber-400 border-amber-500' : 'bg-indigo-600 border-indigo-700'}`}>
                <span className="text-sm font-bold text-white">{selectedAppt.helper_groomer && !sameStaffName(user?.name, selectedAppt.assigned_groomer) ? `🤝 Assist for ${(selectedAppt.assigned_groomer ?? '').trim().split(/\s+/)[0]} · view only` : '🕘 Past visit · view only'}</span>
                {popupHomeAppt && popupHomeAppt.id !== selectedAppt.id && (
                  <button onClick={() => openApptPopup(popupHomeAppt)}
                    className="text-xs font-bold text-white underline underline-offset-2 flex-shrink-0">
                    ← Back to current visit
                  </button>
                )}
              </div>
            )}

            {/* Body */}
            <div ref={apptPopupBodyRef} className="overflow-y-auto flex-1 p-4 space-y-4">

              {/* ── Service & Pricing card (admin-desk style) ── */}
              {(() => {
                const svcDef = serviceDefs.find(s => s.id === popupServiceVal)
                const svcName = svcDef?.name ?? serviceMap[popupServiceVal] ?? popupServiceVal
                const tiers = (svcDef?.tiers ?? []).filter(t => t.label)
                // A saved size_tier only counts as "real" if it matches one of the
                // service's CURRENT tier labels — if tier pricing/labels were edited
                // since this appointment was saved, the stale label shouldn't block the
                // price-based fallback match below (previously it did: a mismatched but
                // non-empty popupBaseTier hid both the tier highlight AND the custom
                // price field, so reopening the popup showed neither as selected).
                const tierLabelMatches = !!popupBaseTier && tiers.some(t => t.label === popupBaseTier)
                const addOnPriority = ['flea shampoo', 'hand stripping']
                const otherServices = serviceDefs.filter(s => s.id !== popupServiceVal && inferServiceCategory(s) === 'addon').slice().sort((a, b) => {
                  const ai = addOnPriority.indexOf((a.name ?? '').trim().toLowerCase())
                  const bi = addOnPriority.indexOf((b.name ?? '').trim().toLowerCase())
                  if (ai !== -1 && bi !== -1) return ai - bi
                  if (ai !== -1) return -1
                  if (bi !== -1) return 1
                  return 0
                })
                const addOnTotal = popupAddOns.reduce((sum, a) => sum + (parseFloat(a.price) || 0), 0)
                const baseAmt = parseFloat(popupBasePrice) || 0
                const subtotal = baseAmt + addOnTotal
                const selectedCoupon = availableCoupons.find(c => c.id === popupCouponId) ?? null
                const selectedCoupon2 = selectedCoupon ? (availableCoupons.find(c => c.id === popupCouponId2) ?? null) : null
                const couponStack = stackedCoupons([selectedCoupon, selectedCoupon2], subtotal)
                const discountAmt = selectedCoupon
                  ? couponStack.amount
                  : popupDiscount ? Math.round(subtotal * 0.20 * 100) / 100 : 0
                const grandTotal = subtotal - discountAmt
                // 100%-off coupon (e.g. Collab) → $0 is a real total, not "no size"
                const canSaveTotal = grandTotal > 0 || (subtotal > 0 && discountAmt > 0)

                // Groomers save the price so the cashier has it ready at checkout —
                // they don't record HOW it was paid; that's the cashier's own step
                // (Cashier tab), which is also what actually marks it Paid.
                const savePrice = async () => {
                  if (!selectedAppt || !canSaveTotal) return
                  const amount = grandTotal.toString()
                  // Guard: this appointment was already marked paid at a specific
                  // amount. Tier prices can be edited later (e.g. a routine price
                  // update), and this popup always recalculates its total from
                  // CURRENT tier pricing — so re-saving here could silently overwrite
                  // an already-collected payment with a different number. Confirm
                  // before letting that happen instead of doing it silently.
                  if (selectedAppt.payment_status === 'paid' && selectedAppt.payment_amount && parseFloat(selectedAppt.payment_amount) !== grandTotal) {
                    const ok = confirm(`This appointment was already paid $${parseFloat(selectedAppt.payment_amount).toFixed(2)}. The price shown here now comes out to $${grandTotal.toFixed(2)} (pricing may have changed since checkout). Save $${grandTotal.toFixed(2)} anyway and overwrite the paid amount?`)
                    if (!ok) return
                  }
                  setSavingPopupPayment(true)
                  try {
                    const res = await fetch(`/api/admin/appointments/${selectedAppt.id}`, {
                      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'record-payment', payment_amount: amount, addons: popupAddOns,
                        discount_label: selectedCoupon ? couponStack.label : (popupDiscount && discountAmt > 0 ? 'First-time customer 20% off' : null),
                        discount_percent: selectedCoupon ? couponStack.percent : (popupDiscount && discountAmt > 0 ? '20' : null),
                        discount_amount: discountAmt > 0 ? discountAmt.toFixed(2) : null,
                        // Who absorbs this discount for commission purposes (lib/commission.ts).
                        discount_bearer: discountAmt > 0 ? (selectedCoupon ? couponStack.bearer : 'store') : null,
                        size_tier: popupBaseTier || null,
                      }),
                    })
                    const data = await res.json()
                    if (data.success) {
                      const addonNotes = popupAddOns.map(a => ({ id: a.id, text: a.name, price: a.price, is_addon: true as const, author: 'system', created_at: new Date().toISOString() }))
                      const nonAddonNotes = (selectedAppt.notes_list ?? []).filter(n => !n.is_addon)
                      const dLabel = selectedCoupon ? couponStack.label : (popupDiscount && discountAmt > 0 ? 'First-time customer 20% off' : null)
                      const dPct = selectedCoupon ? couponStack.percent : (popupDiscount && discountAmt > 0 ? '20' : null)
                      const dAmt = discountAmt > 0 ? discountAmt.toFixed(2) : null
                      const dBearer = discountAmt > 0 ? (selectedCoupon ? couponStack.bearer : 'store') : null
                      const updated = { ...selectedAppt, payment_amount: amount, size_tier: popupBaseTier || null, discount_label: dLabel, discount_percent: dPct, discount_amount: dAmt, discount_bearer: dBearer, notes_list: [...nonAddonNotes, ...addonNotes] } as typeof selectedAppt
                      setAppointments(prev => prev.map(a => a.id === selectedAppt.id ? updated : a))
                      setPopupTotalSaved(true)
                      showToast('✓ Price saved!')
                      setTimeout(() => setSelectedAppt(null), 800)
                    } else {
                      showToast('❌ Save failed — please try again')
                    }
                  } catch {
                    showToast('❌ Save failed — check connection')
                  }
                  finally { setSavingPopupPayment(false) }
                }

                // Assist view: the assistant only sees the service and THEIR OWN share — never the owner's price, tip or total
                if (selectedAppt.helper_groomer && !sameStaffName(user?.name, selectedAppt.assigned_groomer)) {
                  const he = (selectedAppt as unknown as { helper_earn?: { comm: number; tip: number } }).helper_earn
                  const share = Number(he?.comm || 0) + Number(he?.tip || 0)
                  return (
                    <div className="rounded-2xl p-4 border border-amber-200 bg-amber-50">
                      <p className="font-bold text-gray-800">{svcName}</p>
                      <p className="text-sm font-semibold text-amber-800 mt-1">
                        {selectedAppt.payment_status === 'paid' ? `Your assist share: $${share.toFixed(2)}` : 'Your assist share: not paid yet'}
                      </p>
                    </div>
                  )
                }

                return (
                  <div className="rounded-2xl p-4 border border-gray-200 bg-white">
                    {/* Header: service name + payment badge + change button */}
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-bold text-gray-800">{svcName}</p>
                        {popupChangingService ? (
                          <div className="flex items-center gap-1.5">
                            <select
                              defaultValue=""
                              onChange={async e => {
                                const newId = e.target.value
                                if (!newId || !selectedAppt) return
                                setSavingPopupServiceChange(true)
                                const res = await fetch(`/api/admin/appointments/${selectedAppt.id}`, {
                                  method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ action: 'change-service', service: newId }),
                                })
                                if (res.ok) {
                                  const updated = { ...selectedAppt, service: newId }
                                  setSelectedAppt(updated)
                                  setAppointments(prev => prev.map(a => a.id === selectedAppt.id ? updated : a))
                                  setPopupServiceVal(newId)
                                  setPopupBasePrice('')
                                  showToast('✓ Service updated')
                                }
                                setSavingPopupServiceChange(false)
                                setPopupChangingService(false)
                              }}
                              className="text-xs border border-sky-300 rounded-lg px-2 py-1 bg-white focus:outline-none"
                            >
                              <option value="" disabled>Select service…</option>
                              {serviceDefs.filter(s => s.visible !== false && inferServiceCategory(s) === 'main').map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                              ))}
                            </select>
                            <button onClick={() => setPopupChangingService(false)} className="text-xs text-gray-400">✕</button>
                          </div>
                        ) : !popupReadOnly ? (
                          <button onClick={() => setPopupChangingService(true)}
                            className="text-xs text-gray-400 hover:text-sky-600 font-medium border border-gray-200 hover:border-sky-300 px-2 py-0.5 rounded-lg transition-colors">
                            {savingPopupServiceChange ? '…' : '🔄 Change'}
                          </button>
                        ) : null}
                      </div>
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                        selectedAppt.payment_status === 'paid'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}>
                        {selectedAppt.payment_status === 'paid' ? `✓ Paid${selectedAppt.payment_amount ? ` · $${selectedAppt.payment_amount}` : ''}` : 'Unpaid'}
                      </span>
                    </div>

                    {/* Size tier buttons */}
                    {tiers.length > 0 && !popupReadOnly && (
                      <>
                        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2">Select Size</p>
                        <div className={`grid gap-2 mb-3 ${tiers.length <= 2 ? 'grid-cols-2' : tiers.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                          {tiers.map((tier, i) => {
                            const explicitMatch = tierLabelMatches && popupBaseTier === tier.label && !!tier.price
                            // On reopen the chosen tier label isn't saved (or is stale); highlight when the price uniquely matches one tier.
                            const uniquePriceMatch = !!tier.price && !tierLabelMatches && popupBasePrice === tier.price
                              && tiers.filter(t => t.price === tier.price).length === 1
                            const isSelected = explicitMatch || uniquePriceMatch
                            return (
                              <button key={i}
                                onClick={() => { if (tier.price) { setPopupBasePrice(isSelected ? '' : tier.price); setPopupBaseTier(isSelected ? '' : tier.label); setPopupTotalSaved(false) } }}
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

                    {/* Custom price input */}
                    {!popupReadOnly && (
                      <>
                        {popupBasePrice && !tierLabelMatches && !selectedAppt.payment_amount && (
                          <p className="text-[11px] text-sky-500 font-medium mb-1 px-1">📋 Last payment — confirm or adjust before saving</p>
                        )}
                        {popupBasePrice && !tierLabelMatches && selectedAppt.payment_amount && popupTotalSaved && (
                          <p className="text-[11px] text-emerald-600 font-medium mb-1 px-1">✓ Price saved — tap to update if needed</p>
                        )}
                        <div className={`flex items-center rounded-2xl border-2 overflow-hidden mb-3 transition-all ${
                          popupBasePrice && !tierLabelMatches
                            ? 'border-emerald-400 bg-emerald-50'
                            : 'border-gray-200 bg-gray-50'
                        }`}>
                          <span className={`text-base font-black px-4 py-3 border-r-2 ${
                            popupBasePrice && !tierLabelMatches
                              ? 'border-emerald-300 text-emerald-600'
                              : 'border-gray-200 text-gray-400'
                          }`}>$</span>
                          <input
                            type="text" inputMode="numeric" pattern="[0-9]*"
                            placeholder={tiers.length > 0 ? 'or enter custom…' : 'enter price…'}
                            value={tierLabelMatches ? '' : popupBasePrice}
                            onChange={e => { const v = e.target.value.replace(/[^0-9.]/g, ''); setPopupBasePrice(v); setPopupBaseTier(''); setPopupTotalSaved(false) }}
                            onFocus={() => { if (tierLabelMatches) { setPopupBasePrice(''); setPopupTotalSaved(false) } }}
                            className={`flex-1 text-xl font-black py-3 px-4 bg-transparent focus:outline-none placeholder:text-gray-300 ${
                              popupBasePrice && !tierLabelMatches ? 'text-emerald-700' : 'text-gray-700'
                            }`}
                          />
                        </div>
                      </>
                    )}

                    {/* Add-on Services */}
                    {(otherServices.length > 0 || popupAddOns.length > 0) && (
                      <div className="border-t border-gray-100 pt-3 mt-1 mb-3">
                        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2">Add-on Services</p>

                        {/* Selected add-ons */}
                        {popupAddOns.length > 0 && (
                          <div className="space-y-2 mb-2">
                            {popupAddOns.map(addon => (
                              popupReadOnly ? (
                                <div key={addon.id} className="flex items-center gap-2 bg-sky-50 border-2 border-sky-200 rounded-2xl px-4 py-2.5">
                                  <span className="text-sm font-bold text-sky-800 flex-1">{addon.name}</span>
                                  <span className="text-sm font-black text-sky-700">${addon.price || '0'}</span>
                                </div>
                              ) : (
                                <div key={addon.id} className="flex items-center gap-2 bg-sky-50 border-2 border-sky-200 rounded-2xl px-4 py-2.5">
                                  <span className="text-sm font-bold text-sky-800 flex-1">{addon.name}</span>
                                  <div className={`flex items-center rounded-xl border-2 border-sky-300 bg-white overflow-hidden`}>
                                    <span className="text-sm font-black px-3 py-1.5 border-r-2 border-sky-200 text-sky-500">$</span>
                                    <input
                                      type="number" min="0" step="1"
                                      value={addon.price}
                                      onChange={e => { setPopupAddOns(prev => prev.map(a => a.id === addon.id ? { ...a, price: e.target.value } : a)); setPopupTotalSaved(false) }}
                                      className="w-14 text-base font-black text-sky-700 bg-transparent focus:outline-none text-center py-1.5 px-2"
                                    />
                                  </div>
                                  <button onClick={() => { setPopupAddOns(prev => prev.filter(a => a.id !== addon.id)); setPopupTotalSaved(false) }}
                                    className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 text-rose-400 hover:text-rose-600 flex items-center justify-center text-sm font-bold transition-colors">✕</button>
                                </div>
                              )
                            ))}
                          </div>
                        )}

                        {!popupReadOnly && (
                          <>
                            {/* Available add-on chips */}
                            <div className="flex flex-wrap gap-1.5 mb-2">
                              {otherServices
                                .filter(s => !popupAddOns.find(a => a.id === s.id))
                                .map(s => {
                                  const label = s.name ?? serviceMap[s.id] ?? s.id
                                  const defaultPrice = s.tiers?.find(t => t.price)?.price ?? ''
                                  const priceSuffix = defaultPrice && !/\$/.test(label) ? ` · $${defaultPrice}` : ''
                                  return (
                                    <button key={s.id}
                                      onClick={() => {
                                        setPopupAddOns(prev => [...prev, { id: s.id, name: label, price: defaultPrice }])
                                        setPopupTotalSaved(false)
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
                                value={popupAddonDraft.text}
                                onChange={e => setPopupAddonDraft(prev => ({ ...prev, text: e.target.value }))}
                                onKeyDown={e => {
                                  if (e.key === 'Enter' && popupAddonDraft.text.trim()) {
                                    setPopupAddOns(prev => [...prev, { id: Date.now().toString(), name: popupAddonDraft.text.trim(), price: popupAddonDraft.price }])
                                    setPopupAddonDraft({ text: '', price: '' })
                                    setPopupTotalSaved(false)
                                  }
                                }}
                                placeholder="Custom add-on…"
                                className="flex-1 border border-gray-200 rounded-xl px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300"
                              />
                              <input
                                value={popupAddonDraft.price}
                                onChange={e => { const v = e.target.value.replace(/[^0-9.]/g, ''); setPopupAddonDraft(prev => ({ ...prev, price: v })) }}
                                placeholder="$" type="text" inputMode="numeric"
                                className="w-14 border border-gray-200 rounded-xl px-2 py-1.5 text-sm text-center bg-white focus:outline-none focus:ring-2 focus:ring-sky-300"
                              />
                              <button
                                onClick={() => {
                                  if (!popupAddonDraft.text.trim()) return
                                  setPopupAddOns(prev => [...prev, { id: Date.now().toString(), name: popupAddonDraft.text.trim(), price: popupAddonDraft.price }])
                                  setPopupAddonDraft({ text: '', price: '' })
                                  setPopupTotalSaved(false)
                                }}
                                disabled={!popupAddonDraft.text.trim()}
                                className="px-3 py-1.5 bg-sky-500 text-white text-sm font-bold rounded-xl disabled:opacity-40">+</button>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {/* Coupon / Discount selector */}
                    {subtotal > 0 && !popupReadOnly && (
                      <div className="mb-3">
                        {availableCoupons.length > 0 ? (
                          <div className={`rounded-2xl border-2 transition-all overflow-hidden ${popupCouponId ? 'border-pink-300 bg-pink-50' : 'border-gray-200 bg-gray-50'}`}>
                            <div className="flex items-center px-4 py-2.5 gap-3">
                              <span className="text-sm">🎟️</span>
                              <select
                                value={popupCouponId ?? ''}
                                onChange={e => { setPopupCouponId(e.target.value || null); setPopupCouponId2(null); setPopupDiscount(false); setPopupTotalSaved(false) }}
                                className={`flex-1 text-sm font-semibold bg-transparent focus:outline-none ${popupCouponId ? 'text-pink-700' : 'text-gray-400'}`}
                              >
                                <option value="">Apply coupon…</option>
                                {availableCoupons.map(c => {
                                  const blocked = c.first_visit_only && !popupIsFirstTime
                                  return (
                                    <option key={c.id} value={c.id} disabled={blocked}>
                                      {c.name} — {c.discount_type === 'percent' ? `${c.discount_value}% off` : `$${c.discount_value} off`}
                                      {c.code ? ` (${c.code})` : ''}{blocked ? ' · first visit only' : ''}
                                    </option>
                                  )
                                })}
                              </select>
                              {popupCouponId && (
                                <button onClick={() => { setPopupCouponId(null); setPopupCouponId2(null); setPopupTotalSaved(false) }}
                                  className="text-pink-400 hover:text-pink-600 text-lg leading-none">✕</button>
                              )}
                            </div>
                            {popupCouponId && (
                              <div className="flex items-center px-4 py-2.5 gap-3 border-t border-pink-200">
                                <span className="text-sm">➕</span>
                                <select
                                  value={popupCouponId2 ?? ''}
                                  onChange={e => { setPopupCouponId2(e.target.value || null); setPopupTotalSaved(false) }}
                                  className={`flex-1 text-sm font-semibold bg-transparent focus:outline-none ${popupCouponId2 ? 'text-pink-700' : 'text-gray-400'}`}
                                >
                                  <option value="">Add a second coupon (optional)…</option>
                                  {availableCoupons.map(c => {
                                    const blocked = (c.first_visit_only && !popupIsFirstTime) || (c.discount_bearer || 'store') !== (selectedCoupon?.discount_bearer || 'store')
                                    return (
                                      <option key={c.id} value={c.id} disabled={blocked}>
                                        {c.name} — {c.discount_type === 'percent' ? `${c.discount_value}% off` : `$${c.discount_value} off`}
                                        {c.first_visit_only && !popupIsFirstTime ? ' · first visit only' : (c.discount_bearer || 'store') !== (selectedCoupon?.discount_bearer || 'store') ? ' · different "who pays"' : ''}
                                      </option>
                                    )
                                  })}
                                </select>
                                {popupCouponId2 && (
                                  <button onClick={() => { setPopupCouponId2(null); setPopupTotalSaved(false) }}
                                    className="text-pink-400 hover:text-pink-600 text-lg leading-none">✕</button>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          // Fallback: no coupons configured — show manual 20% toggle
                          <button
                            onClick={() => { setPopupDiscount(d => !d); setPopupTotalSaved(false) }}
                            className={`w-full flex items-center justify-between rounded-2xl px-4 py-2.5 border-2 transition-all ${
                              popupDiscount
                                ? 'bg-pink-50 border-pink-300 text-pink-700'
                                : 'bg-gray-50 border-gray-200 text-gray-400 hover:border-pink-200 hover:text-pink-500'
                            }`}>
                            <span className="font-bold text-sm">🎉 First-time customer 20% off</span>
                            <span className={`text-xs font-black px-2.5 py-1 rounded-full ${popupDiscount ? 'bg-pink-500 text-white' : 'bg-gray-200 text-gray-400'}`}>
                              {popupDiscount ? 'ON' : 'OFF'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Total breakdown */}
                    {(popupBasePrice || popupAddOns.length > 0) && (
                      <div className="bg-gray-50 rounded-2xl border border-gray-100 px-4 py-3 mb-3 space-y-1.5">
                        {popupBasePrice && (
                          <div className="flex justify-between items-center text-sm">
                            <span className="text-gray-500">{svcName}</span>
                            <span className="font-bold text-gray-700">${popupBasePrice}</span>
                          </div>
                        )}
                        {popupAddOns.map(a => (
                          <div key={a.id} className="flex justify-between items-center text-sm">
                            <span className="text-gray-500">{a.name}</span>
                            <span className="font-bold text-gray-700">${a.price || '0'}</span>
                          </div>
                        ))}
                        {discountAmt > 0 && (
                          <div className="flex justify-between items-center text-sm">
                            <span className="text-pink-500 font-semibold">
                              🎟️ {selectedCoupon ? couponStack.label : '20% discount'}
                              {selectedCoupon2 ? '' : selectedCoupon?.discount_type === 'percent' ? ` (${selectedCoupon.discount_value}%)` : selectedCoupon?.discount_type === 'fixed' ? ` ($${selectedCoupon.discount_value} off)` : ''}
                            </span>
                            <span className="font-bold text-pink-500">−${discountAmt.toFixed(2)}</span>
                          </div>
                        )}
                        <div className="flex justify-between items-center pt-2 border-t border-gray-200">
                          <span className="font-bold text-gray-800">Total</span>
                          <div className="text-right">
                            {popupDiscount && subtotal > 0 && (
                              <span className="text-xs text-gray-400 line-through mr-2">${subtotal.toFixed(2)}</span>
                            )}
                            <span className={`text-xl font-black ${popupTotalSaved && grandTotal > 0 ? 'text-emerald-600' : popupDiscount ? 'text-pink-600' : 'text-gray-700'}`}>${grandTotal.toFixed(2)}</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Save the price — the cashier records how it was actually paid
                        at checkout (Cashier tab); this just locks in what's owed. */}
                    {popupReadOnly ? (
                      <div className="w-full py-2.5 text-center text-sm font-bold rounded-xl bg-emerald-50 text-emerald-700">
                        ✓ Paid · ${grandTotal.toFixed(2)}
                      </div>
                    ) : (
                    <button
                      disabled={!canSaveTotal || savingPopupPayment}
                      onClick={() => savePrice()}
                      className={`w-full py-3 rounded-xl font-bold text-sm border transition-colors disabled:opacity-40 ${
                        popupTotalSaved && canSaveTotal
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                          : 'bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100'
                      }`}>
                      {savingPopupPayment
                        ? 'Saving…'
                        : !canSaveTotal
                          ? 'Select a size first'
                          : popupTotalSaved
                            ? `✓ Saved · $${grandTotal.toFixed(2)} — tap to update`
                            : `💾 Save Price · $${grandTotal.toFixed(2)}`}
                    </button>
                    )}
                  </div>
                )
              })()}

              {/* ── Past Visits (service + price history for this pet) ── */}
              {selectedAppt.pets?.id && (
                <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50 p-4 min-w-0 overflow-hidden">
                  <button type="button" onClick={() => setShowPastVisits(v => !v)} className="w-full flex items-center justify-between">
                    <p className="text-xs font-bold uppercase tracking-widest text-indigo-700">🕘 Past Visits{!loadingHistory && petHistory.length > 0 ? ` (${petHistory.length})` : ''}</p>
                    <span className="text-xs font-bold text-indigo-600">{showPastVisits ? '▲ Hide' : '▼ Show'}</span>
                  </button>
                  {!showPastVisits ? null : loadingHistory ? (
                    <p className="text-sm text-gray-400 text-center py-3">Loading…</p>
                  ) : petHistory.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-3">No previous paid visits yet</p>
                  ) : (
                    <div className="space-y-2 mt-3 min-w-0 overflow-hidden">
                      {petHistory.map(v => {
                        const addOns = (v.notes_list ?? []).filter(n => n.is_addon)
                        const groomerName = v.assigned_groomer || v.assigned_bather
                        const diaryNote = v.grooming_quality?.groomer_diary
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => openApptPopup(v, { readOnly: true })}
                            className="w-full min-w-0 overflow-hidden flex flex-col gap-1.5 rounded-xl bg-gray-50 hover:bg-gray-100 active:bg-gray-200 transition-colors px-3 py-2 text-left"
                          >
                          <div className="flex items-start justify-between gap-3 w-full min-w-0">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-gray-800 truncate">{serviceMap[v.service] ?? v.service}</p>
                              <p className="text-xs text-gray-400">
                                {formatDate(v.appointment_date)}
                                {groomerName ? ` · ${groomerName}` : ''}
                              </p>
                              {addOns.length > 0 && (
                                <p className="text-xs text-gray-400 truncate">+ {addOns.map(a => a.text).join(', ')}</p>
                              )}
                            </div>
                            <div className="text-right flex-shrink-0 whitespace-nowrap">
                              {(v.status === 'no_show' || (parseFloat(v.payment_amount || '0') === 0 && !v.checked_in_at && !v.grooming_started_at)) ? (
                                <p className="text-sm font-bold text-rose-500 whitespace-nowrap">No show</p>
                              ) : (
                              <p className="text-sm font-bold text-gray-700 whitespace-nowrap">${v.payment_amount}</p>
                              )}
                              {v.tip_amount && parseFloat(v.tip_amount) > 0 ? (
                                <p className="text-[11px] text-emerald-600 whitespace-nowrap">+${v.tip_amount} tip</p>
                              ) : (
                                <p className="text-[11px] text-gray-300 whitespace-nowrap">no tip</p>
                              )}
                            </div>
                          </div>
                          {diaryNote ? (
                            <p className="text-xs text-purple-600 bg-purple-50 rounded-lg px-2 py-1.5 whitespace-pre-wrap break-words">
                              📓 {diaryNote}
                            </p>
                          ) : (v.status === 'no_show' || (parseFloat(v.payment_amount || '0') === 0 && !v.checked_in_at && !v.grooming_started_at)) ? (
                            <p className="text-xs text-rose-400 bg-rose-50 rounded-lg px-2 py-1.5">Client did not show up for this appointment</p>
                          ) : (
                            <p className="text-xs text-gray-300 bg-gray-50 rounded-lg px-2 py-1.5">
                              📓 Groomer Notes — none saved for this visit
                            </p>
                          )}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Pet Info — read-only with edit pencil */}
              <div className="rounded-2xl border border-gray-200 bg-white p-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Pet Info</p>
                  {!editingPetInfo && !popupReadOnly && (
                    <button onClick={() => setEditingPetInfo(true)}
                      className="text-xs font-semibold text-gray-400 hover:text-emerald-600 flex items-center gap-1">✏️ Edit</button>
                  )}
                </div>

                {/* Photo — tap to view/upload */}
                {selectedAppt.pets?.id && (
                  <div className="flex items-center gap-3 mb-3">
                    <div className="relative group flex-shrink-0">
                      {selectedAppt.pets?.photo_url
                        ? <img src={selectedAppt.pets.photo_url} className="w-14 h-14 rounded-2xl object-cover border-2 border-white shadow-sm" alt={selectedAppt.pets?.name || ''} />
                        : <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center text-2xl border-2 border-white shadow-sm">🐶</div>}
                      {selectedAppt.pets?.photo_url ? (
                        // Has a photo already — tap enlarges it, replace happens from the lightbox
                        <button
                          type="button"
                          onClick={() => setPetPhotoLightbox({ petId: selectedAppt.pets!.id!, url: selectedAppt.pets!.photo_url!, name: selectedAppt.pets?.name })}
                          className="absolute inset-0 rounded-2xl flex items-center justify-center cursor-pointer transition-all bg-black/0 group-hover:bg-black/30"
                        >
                          <span className="text-white text-sm opacity-0 group-hover:opacity-100">🔍</span>
                        </button>
                      ) : (
                        // No photo yet — tap goes straight to the file picker
                        <label className={`absolute inset-0 rounded-2xl flex items-center justify-center cursor-pointer transition-all
                          ${uploadingPetId===selectedAppt.pets?.id ? 'bg-black/50' : uploadDonePetId===selectedAppt.pets?.id ? 'bg-green-500/80' : 'bg-black/0 group-hover:bg-black/40'}`}>
                          <input type="file" accept="image/*" className="hidden"
                            onChange={e => { const f = e.target.files?.[0]; if (f && selectedAppt.pets?.id) uploadPetPhotoPopup(selectedAppt.pets.id, f) }} />
                          {uploadingPetId===selectedAppt.pets?.id
                            ? <svg className="w-5 h-5 text-white animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                            : uploadDonePetId===selectedAppt.pets?.id
                              ? <span className="text-white text-lg font-bold">✓</span>
                              : <span className="text-white text-xs opacity-0 group-hover:opacity-100">📷</span>}
                        </label>
                      )}
                    </div>
                    <p className="text-xs text-gray-400">{selectedAppt.pets?.photo_url ? 'Tap photo to view or replace' : 'Tap photo to add a picture'}</p>
                  </div>
                )}

                {!editingPetInfo ? (
                  <div className="text-sm text-gray-700 space-y-0.5">
                    <p className="font-semibold">{popupPetName || selectedAppt.pets?.name || '—'}</p>
                    <p className="text-gray-500">
                      {popupBreed || <span className="text-gray-300 italic">no breed</span>}
                      <span className="text-gray-300 mx-1.5">·</span>
                      {popupWeight || <span className="text-gray-300 italic">no size</span>}
                    </p>
                  </div>
                ) : (
                  <>
                    <input value={popupPetName} onChange={e => setPopupPetName(e.target.value)} placeholder="Pet name"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm mb-2 focus:outline-none focus:ring-2 focus:ring-emerald-300" />
                    <div className="flex gap-2 mb-2">
                      <BreedInputG value={popupBreed} onChange={setPopupBreed}
                        className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-300 w-full" />
                      <select value={popupWeight} onChange={e => setPopupWeight(e.target.value)}
                        className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-300">
                        <option value="">Size…</option>
                        {WEIGHT_OPTIONS.map(w => <option key={w} value={w}>{w}</option>)}
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={async () => {
                          if (!selectedAppt.pets?.id) return
                          const newName = popupPetName.trim()
                          setSavingPetInfo(true)
                          await fetch(`/api/admin/pets/${selectedAppt.pets.id}`, {
                            method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ name: newName || undefined, breed: popupBreed || null, weight: popupWeight || null }),
                          })
                          setAppointments(prev => prev.map(a =>
                            a.id === selectedAppt.id ? { ...a, pets: a.pets ? { ...a.pets, name: newName || a.pets.name, breed: popupBreed || null, weight: popupWeight || null } : a.pets } : a
                          ))
                          setSelectedAppt(prev => prev ? { ...prev, pets: prev.pets ? { ...prev.pets, name: newName || prev.pets.name, breed: popupBreed || null, weight: popupWeight || null } : prev.pets } : prev)
                          setSavingPetInfo(false)
                          setEditingPetInfo(false)
                          showToast('✓ Pet info saved')
                        }}
                        disabled={savingPetInfo}
                        className="flex-1 py-2 rounded-xl text-sm font-semibold bg-emerald-500 hover:bg-emerald-600 text-white transition-colors disabled:opacity-40"
                      >
                        {savingPetInfo ? 'Saving…' : 'Save'}
                      </button>
                      <button
                        onClick={() => { setEditingPetInfo(false); setPopupPetName(selectedAppt.pets?.name ?? ''); setPopupBreed(selectedAppt.pets?.breed ?? ''); setPopupWeight(selectedAppt.pets?.weight ?? '') }}
                        disabled={savingPetInfo}
                        className="px-4 py-2 rounded-xl text-sm font-medium text-gray-500 border border-gray-200 hover:bg-gray-50 transition-colors disabled:opacity-40"
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}

                {/* Tags */}
                {selectedAppt.pets?.id && (
                  <div className="mt-3 pt-3 border-t border-gray-100">
                    <p className="text-xs font-semibold text-gray-500 mb-1.5">🏷️ Tags</p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {popupPetTags.map(t => (
                        <TagPill
                          key={t.id}
                          tag={t}
                          onRemove={async () => {
                            await fetch('/api/admin/pet-tags', {
                              method: 'DELETE', headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ pet_id: selectedAppt.pets!.id, tag_id: t.id }),
                            })
                            setPopupPetTags(prev => prev.filter(x => x.id !== t.id))
                          }}
                        />
                      ))}
                      <TagPicker
                        petId={selectedAppt.pets.id}
                        currentTags={popupPetTags}
                        onChange={setPopupPetTags}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Owner */}
              <div className="space-y-1 px-1">
                <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Owner</p>
                <p className="font-semibold text-gray-800">{selectedAppt.clients?.name}</p>
              </div>

              {/* Staff Assignment — read-only for groomers */}
              {(selectedAppt.assigned_groomer || selectedAppt.assigned_bather) && (
                <div className="space-y-2 px-1">
                  <p className="text-xs font-bold uppercase tracking-widest text-indigo-400">Staff</p>
                  <div className="flex gap-2 flex-wrap">
                    {selectedAppt.assigned_groomer && (
                      <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-100 rounded-xl px-3 py-2">
                        <span className="text-xs font-semibold text-indigo-400">✂️ Groomer</span>
                        <span className="text-sm font-semibold text-gray-800">{displayName(selectedAppt.assigned_groomer)}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ─── HELPER (partner) GROOMER — owner keeps the appointment; helper is paid out of the owner's share ─── */}
              {(sameStaffName(user?.name, selectedAppt.assigned_groomer) || selectedAppt.helper_groomer) && (
                <div className="space-y-2 px-1">
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-500">🤝 Assist</p>
                  {selectedAppt.helper_groomer && !helperEditing && (
                    <div className="bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-gray-800">{displayName(selectedAppt.helper_groomer)}{' '}
                          {selectedAppt.helper_status === 'pending'
                            ? <span className="text-[11px] font-semibold text-amber-600 bg-amber-100 rounded-full px-2 py-0.5">⏳ Waiting for confirmation</span>
                            : <span className="text-[11px] font-semibold text-emerald-600 bg-emerald-100 rounded-full px-2 py-0.5">✓ Confirmed</span>}
                        </p>
                        <p className="text-xs text-amber-700">
                          {selectedAppt.helper_pay_type === 'flat'
                            ? `One-time $${Number(selectedAppt.helper_flat_amount || 0).toFixed(2)}`
                            : `${Number(selectedAppt.helper_commission_percent || 0)}% of commission · ${Number(selectedAppt.helper_tip_percent || 0)}% of tip share`}
                        </p>
                      </div>
                      {sameStaffName(user?.name, selectedAppt.assigned_groomer) && (
                        <button
                          onClick={() => {
                            setHelperName(selectedAppt.helper_groomer || '')
                            setHelperPayType(selectedAppt.helper_pay_type === 'flat' ? 'flat' : 'percent')
                            setHelperFlat(selectedAppt.helper_flat_amount ? String(selectedAppt.helper_flat_amount) : '')
                            setHelperCommPct(selectedAppt.helper_commission_percent ? String(selectedAppt.helper_commission_percent) : '')
                            setHelperTipPct(selectedAppt.helper_tip_percent ? String(selectedAppt.helper_tip_percent) : '')
                            setHelperEditing(true)
                          }}
                          className="text-xs font-semibold text-amber-700 px-2.5 py-1 rounded-lg hover:bg-amber-100">✏️ Edit</button>
                      )}
                    </div>
                  )}
                  {!selectedAppt.helper_groomer && !helperEditing && sameStaffName(user?.name, selectedAppt.assigned_groomer) && (
                    <button
                      onClick={() => { setHelperName(''); setHelperPayType('percent'); setHelperFlat(''); setHelperCommPct(''); setHelperTipPct(''); setHelperEditing(true) }}
                      className="w-full text-sm font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl py-2.5 hover:bg-amber-100">
                      ＋ Add assist
                    </button>
                  )}
                  {helperEditing && (
                    <div className="bg-white rounded-2xl border border-amber-200 p-4 space-y-3">
                      <div>
                        <label className="text-xs font-semibold text-gray-500">Assist groomer</label>
                        <select value={helperName} onChange={e => setHelperName(e.target.value)}
                          className="mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white">
                          <option value="">— Select —</option>
                          {allStaff.filter(n => n !== selectedAppt.assigned_groomer).map(n => <option key={n} value={n}>{displayName(n)}</option>)}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button onClick={() => setHelperPayType('flat')}
                          className={`py-2 rounded-xl text-sm font-semibold border ${helperPayType === 'flat' ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-gray-600 border-gray-200'}`}>
                          One-time $
                        </button>
                        <button onClick={() => setHelperPayType('percent')}
                          className={`py-2 rounded-xl text-sm font-semibold border ${helperPayType === 'percent' ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-gray-600 border-gray-200'}`}>
                          Percent %
                        </button>
                      </div>
                      {helperPayType === 'flat' ? (
                        <div>
                          <label className="text-xs font-semibold text-gray-500">Amount ($)</label>
                          <input type="number" inputMode="decimal" min="0" step="0.01" value={helperFlat} onChange={e => setHelperFlat(e.target.value)}
                            className="mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" placeholder="10" />
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-xs font-semibold text-gray-500">% of my commission</label>
                            <input type="number" inputMode="decimal" min="0" max="100" value={helperCommPct} onChange={e => setHelperCommPct(e.target.value)}
                              className="mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" placeholder="20" />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-gray-500">% of my tip share</label>
                            <input type="number" inputMode="decimal" min="0" max="100" value={helperTipPct} onChange={e => setHelperTipPct(e.target.value)}
                              className="mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" placeholder="20" />
                          </div>
                        </div>
                      )}
                      <p className="text-[11px] text-gray-400">The assist&apos;s pay is taken out of your earnings on this appointment.</p>
                      <div className="flex gap-2">
                        <button onClick={() => saveHelper(false)} disabled={savingHelper}
                          className="flex-1 bg-amber-500 text-white font-semibold text-sm py-2.5 rounded-xl disabled:opacity-50">{savingHelper ? 'Saving…' : 'Save'}</button>
                        {selectedAppt.helper_groomer && (
                          <button onClick={() => saveHelper(true)} disabled={savingHelper}
                            className="px-4 text-sm font-semibold text-red-500 border border-red-200 rounded-xl disabled:opacity-50">Remove</button>
                        )}
                        <button onClick={() => setHelperEditing(false)} className="px-4 text-sm font-semibold text-gray-500 border border-gray-200 rounded-xl">Cancel</button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ─── GROOMER NOTES (internal diary) — editable even after checkout, for 72 hrs ─── */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <p className="text-xs font-bold uppercase tracking-widest text-purple-500">📓 Groomer Notes</p>
                  {!editingGroomerDiary && isGroomerNoteEditable(selectedAppt.checked_out_at) && (
                    <button
                      onClick={() => {
                        if (popupGroomerDiaryTimerRef.current) clearTimeout(popupGroomerDiaryTimerRef.current)
                        setEditingGroomerDiary(true)
                        setPopupGroomerDiaryText(selectedAppt.grooming_quality?.groomer_diary || '')
                        setPopupGroomerDiaryTranslations(null)
                      }}
                      className="text-xs font-semibold text-purple-600 hover:text-purple-700 px-2.5 py-1 rounded-lg hover:bg-purple-50">✏️ Edit</button>
                  )}
                  {!editingGroomerDiary && !isGroomerNoteEditable(selectedAppt.checked_out_at) && (
                    <span className="text-[11px] text-gray-300">🔒 Locked after 72 hrs</span>
                  )}
                </div>
                {editingGroomerDiary ? (
                  <div className="bg-white rounded-2xl border border-purple-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-gray-700">✏️ Edit Groomer Notes</p>
                      <span className="text-xs text-gray-400 flex items-center gap-1">
                        {translatingPopupGroomerDiary && <span className="inline-block w-3 h-3 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />}
                        {translatingPopupGroomerDiary ? 'Translating…' : popupGroomerDiaryTranslations ? '✨ Translated' : 'Type in any language'}
                      </span>
                    </div>
                    <textarea
                      autoFocus
                      placeholder="Internal grooming notes (type any language)..."
                      value={popupGroomerDiaryText}
                      onChange={e => {
                        const text = e.target.value
                        setPopupGroomerDiaryText(text)
                        if (popupGroomerDiaryTimerRef.current) clearTimeout(popupGroomerDiaryTimerRef.current)
                        if (!text.trim()) { setPopupGroomerDiaryTranslations(null); return }
                        popupGroomerDiaryTimerRef.current = setTimeout(async () => {
                          setTranslatingPopupGroomerDiary(true)
                          try {
                            const res = await fetch('/api/translate', {
                              method: 'POST', headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ text }),
                            })
                            const data = await res.json()
                            if (data.english !== undefined || data.traditional !== undefined) {
                              setPopupGroomerDiaryTranslations({ english: data.english || '', traditional: data.traditional || '', simplified: data.simplified || '', detected: data.detected || 'unknown' })
                            }
                          } catch { /* silent */ } finally { setTranslatingPopupGroomerDiary(false) }
                        }, 800)
                      }}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300 resize-none"
                      rows={3}
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => { setEditingGroomerDiary(false); if (popupGroomerDiaryTimerRef.current) clearTimeout(popupGroomerDiaryTimerRef.current) }}
                        className="flex-1 py-2 text-sm font-semibold text-gray-500 border border-gray-200 rounded-xl hover:bg-gray-50">Cancel</button>
                      <button
                        onClick={saveGroomerDiary}
                        disabled={savingPopupGroomerDiary || translatingPopupGroomerDiary}
                        className="flex-1 py-2 bg-purple-500 hover:bg-purple-600 text-white text-sm font-semibold rounded-xl disabled:opacity-50">
                        {savingPopupGroomerDiary ? 'Saving…' : '💾 Save'}
                      </button>
                    </div>
                  </div>
                ) : selectedAppt.grooming_quality?.groomer_diary ? (
                  <div className="bg-purple-50 rounded-2xl px-4 py-3 space-y-1">
                    <p className="text-sm text-purple-700 whitespace-pre-wrap">
                      {selectedAppt.grooming_quality.groomer_diary}
                    </p>
                    {selectedAppt.grooming_quality.groomer_diary_author && (
                      <p className="text-[11px] text-purple-400">— {selectedAppt.grooming_quality.groomer_diary_author}</p>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-gray-300 bg-gray-50 rounded-2xl px-4 py-3">
                    None saved for this visit
                  </p>
                )}
              </div>

              {/* ─── SUPERVISOR NOTE — read-only. Only admin can write/edit this, from
                    admin/desk or admin/mobile; the groomer just sees it here. ─── */}
              {selectedAppt.grooming_quality?.supervisor_note && (
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-widest text-sky-500 px-1">👔 Supervisor Note / 店長備註</p>
                  <div className="bg-sky-50 rounded-2xl px-4 py-3 space-y-1">
                    <p className="text-sm text-sky-700 whitespace-pre-wrap">
                      {selectedAppt.grooming_quality.supervisor_note}
                    </p>
                    {selectedAppt.grooming_quality.supervisor_note_author && (
                      <p className="text-[11px] text-sky-400">— {selectedAppt.grooming_quality.supervisor_note_author}</p>
                    )}
                  </div>
                </div>
              )}

              {/* ─── CUSTOMER REQUESTS ─── */}
              {(() => {
                const apptAny = selectedAppt as unknown as { notes?: string | null; notes_english?: string | null; notes_chinese?: string | null }
                const hasCustomerReq = !!(apptAny.notes && apptAny.notes.trim())
                const isEditingCustomerReq = editingPopupNote && noteEditorMode === 'customer-edit'
                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <p className="text-xs font-bold uppercase tracking-widest text-amber-500">📋 Customer Requests</p>
                      {hasCustomerReq && !isEditingCustomerReq && !popupReadOnly && (
                        <button
                          onClick={() => {
                            if (noteTranslateTimerRef.current) clearTimeout(noteTranslateTimerRef.current)
                            noteIsComposingRef.current = false
                            setNoteEditorMode('customer-edit')
                            setEditingPopupNote(true)
                            setPopupNoteText(apptAny.notes || '')
                            setPopupNoteTranslations(null)
                            setTimeout(() => { if (noteInputRef.current) noteInputRef.current.value = apptAny.notes || '' }, 0)
                          }}
                          className="text-xs font-semibold text-amber-600 hover:text-amber-700 px-2.5 py-1 rounded-lg hover:bg-amber-50">✏️ Edit</button>
                      )}
                    </div>
                    {isEditingCustomerReq ? (
                      <div className="bg-white rounded-2xl border border-amber-200 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-bold text-gray-700">✏️ Edit Customer Request</p>
                          <span className="text-xs text-gray-400 flex items-center gap-1">
                            {translatingPopupNote && <span className="inline-block w-3 h-3 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />}
                            {translatingPopupNote ? 'Translating…' : popupNoteTranslations ? '✨ Translated' : 'Type in any language'}
                          </span>
                        </div>
                        <textarea
                          ref={noteInputRef}
                          defaultValue={apptAny.notes || ''}
                          onChange={e => { if (!noteIsComposingRef.current) triggerAutoTranslate(e.target.value) }}
                          onCompositionStart={() => { noteIsComposingRef.current = true }}
                          onCompositionEnd={e => { noteIsComposingRef.current = false; triggerAutoTranslate((e.target as HTMLTextAreaElement).value) }}
                          placeholder="What did the customer request?"
                          rows={3}
                          autoFocus
                          className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-300 resize-none"
                        />
                        {popupNoteTranslations && (
                          <div className="bg-amber-50 border border-amber-100 rounded-xl p-3 space-y-1.5">
                            <p className="text-xs font-semibold text-amber-600">✨ Will save in all languages</p>
                            {popupNoteTranslations.detected !== 'english' && popupNoteTranslations.english && (
                              <div className="text-xs text-gray-600"><span className="font-semibold text-gray-400">🇺🇸 </span>{popupNoteTranslations.english}</div>
                            )}
                            {popupNoteTranslations.detected !== 'traditional' && popupNoteTranslations.traditional && (
                              <div className="text-xs text-gray-600"><span className="font-semibold text-gray-400">🇹🇼 </span>{popupNoteTranslations.traditional}</div>
                            )}
                            {popupNoteTranslations.detected !== 'simplified' && popupNoteTranslations.simplified && (
                              <div className="text-xs text-gray-600"><span className="font-semibold text-gray-400">🇨🇳 </span>{popupNoteTranslations.simplified}</div>
                            )}
                          </div>
                        )}
                        <div className="flex gap-2">
                          <button onClick={saveCustomerRequest} disabled={savingPopupNote || translatingPopupNote}
                            className="flex-1 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold rounded-xl disabled:opacity-50">
                            {savingPopupNote ? 'Saving…' : translatingPopupNote ? '✨ Translating…' : '💾 Save'}
                          </button>
                          <button onClick={() => { setEditingPopupNote(false); setNoteEditorMode('none'); setPopupNoteTranslations(null); setPopupNoteText(''); if (noteInputRef.current) noteInputRef.current.value = '' }}
                            className="px-4 py-2 text-gray-500 text-sm font-medium rounded-xl border border-gray-200 hover:bg-gray-50">Cancel</button>
                        </div>
                      </div>
                    ) : hasCustomerReq ? (
                      <div className="bg-amber-50/60 rounded-2xl border border-amber-200 overflow-hidden">
                        <div className="px-4 py-3">
                          <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap font-medium">{apptAny.notes}</p>
                          {(apptAny.notes_english || apptAny.notes_chinese) && (
                            <div className="border-t border-amber-100 pt-2 mt-3 space-y-1.5">
                              {apptAny.notes_english && (
                                <div className="flex gap-2 items-start">
                                  <span className="text-base leading-tight flex-shrink-0">🇺🇸</span>
                                  <p className="text-xs text-gray-600 leading-relaxed">{apptAny.notes_english}</p>
                                </div>
                              )}
                              {apptAny.notes_chinese && (
                                <div className="flex gap-2 items-start">
                                  <span className="text-base leading-tight flex-shrink-0">🇹🇼</span>
                                  <p className="text-xs text-gray-600 leading-relaxed">{apptAny.notes_chinese}</p>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : !popupReadOnly ? (
                      <button
                        onClick={() => {
                          if (noteTranslateTimerRef.current) clearTimeout(noteTranslateTimerRef.current)
                          noteIsComposingRef.current = false
                          setNoteEditorMode('customer-edit'); setEditingPopupNote(true); setPopupNoteText(''); setPopupNoteTranslations(null)
                        }}
                        className="w-full py-2.5 rounded-xl text-xs font-semibold border-2 border-dashed border-amber-200 text-amber-500 hover:border-amber-400 hover:text-amber-600 hover:bg-amber-50">
                        + Add Customer Request
                      </button>
                    ) : null}
                  </div>
                )
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* PAYROLL TAB — statements the admin has sent to me                  */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'payroll' && (
        <div className="px-4 pt-5 pb-4 space-y-4">
          <h2 className="text-xl font-bold text-gray-800">My Payroll</h2>
          <p className="text-xs text-gray-400 -mt-2">Your pay statements, newest first. They appear here once the office sends them.</p>
          {sentLoading && sentStatements.length === 0 && <p className="text-sm text-gray-400">Loading…</p>}
          {sentError && <p className="text-sm text-red-500">{sentError}</p>}
          {!sentLoading && !sentError && sentStatements.length === 0 && (
            <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center">
              <p className="text-3xl mb-2">🧾</p>
              <p className="text-sm text-gray-500">No payroll statements yet.</p>
            </div>
          )}
          {sentStatements.map(st => {
            const fd = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
            const fs = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            const sm = st.summary
            const open = openStatementId === st.id
            return (
              <div key={st.id} className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                <button onClick={() => setOpenStatementId(open ? null : st.id)} className="w-full px-4 py-3.5 flex items-center justify-between text-left">
                  <div>
                    <p className="text-sm font-bold text-gray-800">
                      {st.pay_date ? `Pay date ${fd(st.pay_date)}` : `Period ending ${fd(st.period_end)}`}
                      {newPayrollIds.includes(st.id) && <span className="ml-2 align-middle text-[10px] font-bold text-white bg-red-500 rounded-full px-1.5 py-0.5">NEW</span>}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">Pay period {fs(st.period_start)} – {fs(st.period_end)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-gray-400">Total pay</p>
                    <p className="text-lg font-bold text-indigo-700">${Number(st.total_pay || 0).toFixed(2)}</p>
                  </div>
                </button>
                {open && (
                  <div className="border-t border-gray-100 px-4 py-3 space-y-2">
                    {sm && (
                      <div className="text-sm space-y-1.5">
                        <div className="flex justify-between"><span className="text-gray-500">Appointments</span><span className="font-semibold text-gray-800">{sm.appts ?? 0}</span></div>
                        <div className="flex justify-between"><span className="text-gray-500">Revenue</span><span className="font-semibold text-gray-800">${Number(sm.revenue || 0).toFixed(2)}</span></div>
                        <div className="flex justify-between"><span className="text-gray-500">Commission{sm.commRate != null ? ` (${sm.commRate}%)` : ''}</span><span className="font-semibold text-sky-700">${Number(sm.commission || 0).toFixed(2)}</span></div>
                        <div className="flex justify-between"><span className="text-gray-500">Tips collected</span><span className="font-semibold text-gray-800">${Number(sm.tips || 0).toFixed(2)}</span></div>
                        <div className="flex justify-between"><span className="text-gray-500">Tip share{sm.tipRate != null ? ` (${sm.tipRate}%)` : ''}</span><span className="font-semibold text-emerald-700">${Number(sm.tipShare || 0).toFixed(2)}</span></div>
                        {Number(sm.assistOut || 0) > 0 && <div className="flex justify-between"><span className="text-gray-500">Assist paid to others <span className="text-gray-400">(already deducted)</span></span><span className="font-semibold text-red-500">−${Number(sm.assistOut).toFixed(2)}</span></div>}
                        {Number(sm.assistIn || 0) > 0 && <div className="flex justify-between"><span className="text-gray-500">Assist earned <span className="text-gray-400">(already included)</span></span><span className="font-semibold text-emerald-600">+${Number(sm.assistIn).toFixed(2)}</span></div>}
                        <div className="flex justify-between border-t border-gray-100 pt-2"><span className="font-bold text-gray-800">Total pay</span><span className="font-bold text-indigo-700">${Number(st.total_pay || 0).toFixed(2)}</span></div>
                      </div>
                    )}
                    <button
                      disabled={pdfBusyId === st.id}
                      onClick={async () => {
                        setPdfBusyId(st.id)
                        try {
                          const res = await fetch(`/api/groomer/payroll-statements?staff_name=${encodeURIComponent(user?.name || '')}&id=${encodeURIComponent(st.id)}`, { cache: 'no-store' })
                          const data = await res.json()
                          if (data.url) { if (!window.open(data.url, '_blank')) window.location.href = data.url }
                          else alert(data.error || 'Could not open the PDF')
                        } catch { alert('Could not open the PDF') }
                        finally { setPdfBusyId(null) }
                      }}
                      className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm py-2.5 rounded-xl">
                      {pdfBusyId === st.id ? 'Opening…' : '📄 View full statement (PDF)'}
                    </button>
                    <p className="text-[11px] text-gray-400 text-center">Sent {new Date(st.sent_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* BOTTOM NAV                                                         */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-gray-200 z-40 safe-area-pb">
        <div className="grid grid-cols-5">
          {navItems.map(({ key, label, icon, badge }) => {
            const isActive = activeTab === key
            return (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className="relative flex flex-col items-center pt-2 pb-3 gap-0.5"
              >
                {/* Active indicator bar */}
                {isActive && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-10 h-[3px] bg-sky-500 rounded-b-full" />
                )}
                {/* Icon */}
                <span className={isActive ? 'text-sky-600' : 'text-gray-400'}>
                  {icon}
                </span>
                {/* Label */}
                <span className={`text-xs font-medium leading-none ${isActive ? 'text-sky-600' : 'text-gray-400'}`}>
                  {label}
                </span>
                {/* Badge */}
                {badge !== undefined && badge > 0 && (
                  <span className="absolute top-1 right-5 bg-rose-500 text-white text-[10px] leading-none rounded-full min-w-[16px] h-4 flex items-center justify-center font-bold px-1">
                    {badge}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </nav>

      {/* ── PET PHOTO LIGHTBOX ───────────────────────────────*/}
      {petPhotoLightbox && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-[9999]" onClick={() => setPetPhotoLightbox(null)}>
          <div className="bg-white rounded-2xl shadow-lg max-w-sm w-full overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <p className="font-bold text-gray-800 min-w-0 truncate">{petPhotoLightbox.name || 'Pet Photo'}</p>
              <div className="flex items-center gap-1 flex-shrink-0">
                <label title="Replace photo" className="w-9 h-9 flex items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 text-base cursor-pointer">
                  {uploadingPetId === petPhotoLightbox.petId ? '…' : '✏️'}
                  <input type="file" accept="image/*" className="hidden" disabled={uploadingPetId === petPhotoLightbox.petId}
                    onChange={e => {
                      const f = e.target.files?.[0]
                      if (f) { uploadPetPhotoPopup(petPhotoLightbox.petId, f); setPetPhotoLightbox(null) }
                    }} />
                </label>
                <button onClick={() => setPetPhotoLightbox(null)} aria-label="Close" className="w-9 h-9 flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700 text-2xl leading-none">×</button>
              </div>
            </div>
            <img src={petPhotoLightbox.url} alt={petPhotoLightbox.name || ''} className="w-full max-h-[70vh] object-contain bg-gray-50" />
          </div>
        </div>
      )}

      {/* ── HEALTH CHECK MODAL ────────────────────────────── */}
      {healthCheckAppt && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-[9999]">
          <div className="bg-white rounded-2xl shadow-lg max-w-md w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 p-5">
              <h2 className="text-xl font-bold text-gray-800">Health Check 健康檢查</h2>
              <p className="text-sm text-gray-500 mt-0.5">{healthCheckAppt.pets?.name ?? 'Dog'}</p>
              <p className="text-xs text-gray-400 mt-1">勾選有問題的選項 · Check any issues found</p>
            </div>

            <div className="p-5 space-y-3">
              {/* All-clear / issues-found summary banner */}
              {(() => {
                const total = Object.values(healthChecks).reduce((sum, arr) => sum + arr.length, 0)
                const allSectionsCleared = healthClearSections.size === HEALTH_CHECK_SECTIONS.length
                return total === 0 && !allSectionsCleared ? null : allSectionsCleared && total === 0 ? (
                  <div className="flex items-center gap-3 bg-green-50 border-2 border-green-300 rounded-2xl px-4 py-3">
                    <span className="text-2xl">✅</span>
                    <div>
                      <p className="text-sm font-bold text-green-700">All Normal — No Issues Found</p>
                      <p className="text-xs text-green-600">一切正常，沒有發現問題</p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 bg-rose-50 border-2 border-rose-300 rounded-2xl px-4 py-3">
                    <span className="text-2xl">⚠️</span>
                    <div>
                      <p className="text-sm font-bold text-rose-700">{total} Issue{total > 1 ? 's' : ''} Found</p>
                      <p className="text-xs text-rose-600">發現 {total} 個問題</p>
                    </div>
                  </div>
                )
              })()}

              {HEALTH_CHECK_SECTIONS.map(section => {
                const sectionKey = section.key as HealthCheckKey
                const selected = healthChecks[sectionKey]
                const isCleared = healthClearSections.has(sectionKey)
                const hasIssue = selected.length > 0

                const toggleClear = () => {
                  const next = new Set(healthClearSections)
                  if (isCleared) {
                    next.delete(sectionKey)
                  } else {
                    next.add(sectionKey)
                    // Uncheck any issues when marking all clear
                    setHealthChecks(prev => ({ ...prev, [sectionKey]: [] }))
                  }
                  setHealthClearSections(next)
                }

                const toggleIssue = (issueKey: string) => {
                  const current = healthChecks[sectionKey]
                  const next = current.includes(issueKey)
                    ? current.filter(k => k !== issueKey)
                    : [...current, issueKey]
                  setHealthChecks(prev => ({ ...prev, [sectionKey]: next }))
                  // Uncheck "all clear" if an issue is selected
                  if (!current.includes(issueKey)) {
                    const cleared = new Set(healthClearSections)
                    cleared.delete(sectionKey)
                    setHealthClearSections(cleared)
                  }
                }

                return (
                  <div key={section.key} className={`rounded-xl border-2 overflow-hidden transition-all ${hasIssue ? 'border-rose-300' : isCleared ? 'border-green-300' : 'border-gray-100'}`}>
                    {/* Section header */}
                    <div className={`flex items-center gap-2 px-4 py-3 ${hasIssue ? 'bg-rose-100' : isCleared ? 'bg-green-50' : 'bg-gray-100'}`}>
                      <span className="text-lg">{section.emoji}</span>
                      <div className="flex-1">
                        <p className="font-semibold text-gray-800 text-sm">{section.label}</p>
                        <p className="text-xs text-gray-500">{section.labelZh}</p>
                      </div>
                      {/* Normal toggle */}
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isCleared}
                          onChange={toggleClear}
                          className="w-4 h-4 accent-green-500 cursor-pointer"
                        />
                        <span className={`text-xs font-semibold ${isCleared ? 'text-green-600' : 'text-gray-400'}`}>
                          {isCleared ? '✓ Normal' : 'Normal'}
                        </span>
                      </label>
                      {hasIssue && (
                        <span className="text-xs font-bold text-rose-600 bg-rose-200 rounded-full px-2 py-0.5 ml-1">
                          {selected.length}
                        </span>
                      )}
                    </div>

                    {/* Issue checkboxes — hidden when marked all clear */}
                    {!isCleared && (
                      <div className="px-4 py-2 space-y-2 bg-white">
                        {section.issues.map(issue => {
                          const checked = selected.includes(issue.key)
                          return (
                            <label key={issue.key} className="flex items-center gap-3 cursor-pointer py-1">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleIssue(issue.key)}
                                className="w-5 h-5 accent-rose-500 cursor-pointer flex-shrink-0"
                              />
                              <div>
                                <p className="text-sm text-gray-800">{issue.en}</p>
                                <p className="text-xs text-gray-500">{issue.zh}</p>
                              </div>
                            </label>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}

              {/* Groomer Notes with AI translation */}
              <div className="pt-2 border-t border-gray-200">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-gray-700">🏥 Health Concerns / 健康狀況 <span className="text-gray-400 font-normal">(optional)</span></label>
                  <span className="text-xs text-gray-400 flex items-center gap-1">
                    {translatingHealthNotes && <span className="inline-block w-3 h-3 border-2 border-violet-400 border-t-transparent rounded-full animate-spin" />}
                    {translatingHealthNotes ? 'Translating…' : healthNotesTranslations ? '✨ Translated' : 'Type in any language'}
                  </span>
                </div>
                <textarea
                  placeholder="Any observations or concerns... / 任何觀察或問題..."
                  value={groomerNotes}
                  onChange={e => {
                    const text = e.target.value
                    setGroomerNotes(text)
                    // Auto-translate with 800ms debounce
                    if (healthNotesTimerRef.current) clearTimeout(healthNotesTimerRef.current)
                    if (!text.trim()) { setHealthNotesTranslations(null); return }
                    healthNotesTimerRef.current = setTimeout(async () => {
                      setTranslatingHealthNotes(true)
                      try {
                        const res = await fetch('/api/translate', {
                          method: 'POST', headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ text }),
                        })
                        const data = await res.json()
                        if (data.english !== undefined || data.traditional !== undefined) {
                          setHealthNotesTranslations({ english: data.english || '', traditional: data.traditional || '', simplified: data.simplified || '', detected: data.detected || 'unknown' })
                        }
                      } catch { /* silent */ } finally { setTranslatingHealthNotes(false) }
                    }, 800)
                  }}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300 resize-none"
                  rows={3}
                />
                {healthNotesTranslations && (
                  <div className="mt-2 bg-violet-50 border border-violet-100 rounded-xl p-3 space-y-1.5">
                    <p className="text-xs font-semibold text-violet-500">✨ Will save in all languages</p>
                    {healthNotesTranslations.detected !== 'english' && healthNotesTranslations.english && (
                      <div className="text-xs text-gray-600"><span className="font-semibold text-gray-400">🇺🇸 </span>{healthNotesTranslations.english}</div>
                    )}
                    {healthNotesTranslations.detected !== 'traditional' && healthNotesTranslations.traditional && (
                      <div className="text-xs text-gray-600"><span className="font-semibold text-gray-400">🇹🇼 </span>{healthNotesTranslations.traditional}</div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 pt-2">
                <button onClick={() => { setHealthCheckAppt(null); if (healthNotesTimerRef.current) clearTimeout(healthNotesTimerRef.current) }} className="flex-1 px-4 py-2 text-gray-600 font-semibold rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors">Cancel</button>
                <button onClick={submitHealthCheck} disabled={submittingHealthCheck} className="flex-1 px-4 py-2 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-semibold rounded-lg transition-colors">{submittingHealthCheck ? '⏳ Starting...' : '▶ Start Grooming'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Quality Check Modal ──────────────────────────────────────────────────── */}
      {qualityCheckAppt && (() => {
        const doneCount = Object.values(qualityChecks).filter(Boolean).length
        const total = QUALITY_CHECK_ITEMS.length
        const allDone = doneCount === total
        return (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999]">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto">
              <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 rounded-t-3xl">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-gray-800">🎯 Grooming Quality Check</h2>
                    <p className="text-sm text-gray-500 mt-0.5">勾選每個檢查好的項目 · {qualityCheckAppt.pets?.name ?? 'Dog'}</p>
                  </div>
                  {/* Progress pill */}
                  <span className={`text-sm font-bold px-3 py-1 rounded-full ${allDone ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                    {doneCount}/{total}
                  </span>
                </div>
                {/* Progress bar */}
                <div className="mt-3 h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 rounded-full transition-all duration-300"
                    style={{ width: `${(doneCount / total) * 100}%` }}
                  />
                </div>
              </div>

              <div className="px-6 py-4 space-y-3">
                {/* All-done banner */}
                {allDone && (
                  <div className="flex items-center gap-3 bg-emerald-50 border-2 border-emerald-300 rounded-2xl px-4 py-3">
                    <span className="text-2xl">🎉</span>
                    <div>
                      <p className="text-sm font-bold text-emerald-700">All Done! Ready for Pickup</p>
                      <p className="text-xs text-emerald-600">全部完成，可以通知主人來接了</p>
                    </div>
                  </div>
                )}

                {/* Checklist */}
                <div className="space-y-2">
                  {QUALITY_CHECK_ITEMS.map(item => {
                    const checked = qualityChecks[item.key]
                    return (
                      <label
                        key={item.key}
                        className={`flex items-center gap-4 p-3 rounded-xl border-2 cursor-pointer transition-all ${checked ? 'border-emerald-300 bg-emerald-50' : 'border-gray-100 bg-gray-50 hover:border-emerald-200'}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={e => setQualityChecks({ ...qualityChecks, [item.key]: e.target.checked })}
                          className="w-5 h-5 accent-emerald-500 cursor-pointer flex-shrink-0"
                        />
                        <span className="text-xl">{item.emoji}</span>
                        <div className="flex-1">
                          <p className={`text-sm font-semibold ${checked ? 'text-emerald-700 line-through decoration-emerald-400' : 'text-gray-800'}`}>{item.en}</p>
                          <p className={`text-xs ${checked ? 'text-emerald-500' : 'text-gray-500'}`}>{item.zh}</p>
                        </div>
                        {checked && <span className="text-emerald-500 text-lg">✓</span>}
                      </label>
                    )
                  })}
                </div>

                {/* Notes section */}
                <div className="pt-2 border-t border-gray-200 space-y-4">
                  {/* Groomer Notes (internal, bilingual) */}
                  <div>
                    <label className="block text-sm font-semibold text-purple-700 mb-1">📓 Groomer Notes / 美容師工作日記 <span className="text-gray-400 font-normal text-xs">internal · 中英文一起 (auto-translated)</span></label>
                    <textarea
                      placeholder="工作日記，內部記錄... / Internal grooming notes (type any language)..."
                      value={groomerDiary}
                      onChange={e => {
                        const val = e.target.value
                        setGroomerDiary(val)
                        setGroomerDiaryTranslations(null)
                        if (groomerDiaryTimerRef.current) clearTimeout(groomerDiaryTimerRef.current)
                        if (val.trim()) {
                          setTranslatingGroomerDiary(true)
                          groomerDiaryTimerRef.current = setTimeout(async () => {
                            try {
                              const r = await fetch('/api/translate', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ text: val }),
                              })
                              const d = await r.json()
                              if (d.english && d.traditional) setGroomerDiaryTranslations(d)
                            } catch {}
                            setTranslatingGroomerDiary(false)
                          }, 800)
                        } else {
                          setTranslatingGroomerDiary(false)
                        }
                      }}
                      className="w-full border border-purple-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300 resize-none bg-purple-50 placeholder-purple-300"
                      rows={3}
                    />
                    {translatingGroomerDiary && (
                      <p className="text-xs text-gray-400 mt-1 animate-pulse">⏳ Translating...</p>
                    )}
                    {groomerDiaryTranslations && !translatingGroomerDiary && (
                      <div className="mt-2 bg-white border border-purple-100 rounded-xl px-3 py-2 space-y-1">
                        <p className="text-xs text-gray-500"><span className="font-medium text-gray-700">EN:</span> {groomerDiaryTranslations.english}</p>
                        <p className="text-xs text-gray-500"><span className="font-medium text-gray-700">繁:</span> {groomerDiaryTranslations.traditional}</p>
                      </div>
                    )}
                  </div>

                  {/* Note to Customer */}
                  <div>
                    <label className="block text-sm font-semibold text-emerald-700 mb-1">💌 Note to Customer / 給客戶的留言 <span className="text-gray-400 font-normal text-xs">customer gets the English version</span></label>
                    {/* Quick presets — tap to fill (already translated, no waiting). Groomer can still edit or type their own below. */}
                    <div className="grid grid-cols-2 gap-1.5 mb-2">
                      {([
                        { raw: '您的寶貝今天表現非常好，乖巧又聽話，是個小天使！🐾', english: 'Your pup was wonderful today — so well-behaved and sweet, a little angel! 🐾', traditional: '您的寶貝今天表現非常好，乖巧又聽話，是個小天使！🐾', simplified: '您的宝贝今天表现非常好，乖巧又听话，是个小天使！🐾' },
                        { raw: '已經洗香香、剪得美美的，隨時可以接走囉～感謝您選擇我們！', english: 'All freshly bathed and groomed to look adorable — ready for pickup! Thank you for choosing us!', traditional: '已經洗香香、剪得美美的，隨時可以接走囉～感謝您選擇我們！', simplified: '已经洗香香、剪得美美的，随时可以接走啰～感谢您选择我们！' },
                        { raw: '寶貝一開始有點緊張，但整體很配合、表現很棒，期待下次再見！', english: 'Your pup was a little nervous at first but cooperated beautifully and did great. See you next time!', traditional: '寶貝一開始有點緊張，但整體很配合、表現很棒，期待下次再見！', simplified: '宝贝一开始有点紧张，但整体很配合、表现很棒，期待下次再见！' },
                        { raw: '寶貝今天有些部位比較敏感，我們選擇不強迫，讓整個過程保持輕鬆無壓力。請別擔心，我們會在接下來幾次慢慢幫牠完成。', english: "Your pup got a little sensitive around some areas today, so we chose not to push to keep the experience calm and stress-free. Nothing to worry about — we'll work on it gradually over the next few visits.", traditional: '寶貝今天有些部位比較敏感，我們選擇不強迫，讓整個過程保持輕鬆無壓力。請別擔心，我們會在接下來幾次慢慢幫牠完成。', simplified: '宝贝今天有些部位比较敏感，我们选择不强迫，让整个过程保持轻松无压力。请别担心，我们会在接下来几次慢慢帮它完成。' },
                      ] as const).map((p, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            if (customerNoteTimerRef.current) clearTimeout(customerNoteTimerRef.current)
                            setTranslatingCustomerNote(false)
                            setCustomerNote(p.raw)
                            setCustomerNoteTranslations({ english: p.english, traditional: p.traditional, simplified: p.simplified })
                          }}
                          className="text-left text-[11px] leading-snug px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50 transition-colors"
                        >
                          {p.english}
                        </button>
                      ))}
                    </div>
                    <textarea
                      placeholder="e.g. Your pup did great today! / 您的狗狗今天表現很棒！"
                      value={customerNote}
                      onChange={e => {
                        const val = e.target.value
                        setCustomerNote(val)
                        setCustomerNoteTranslations(null)
                        if (customerNoteTimerRef.current) clearTimeout(customerNoteTimerRef.current)
                        if (val.trim()) {
                          setTranslatingCustomerNote(true)
                          customerNoteTimerRef.current = setTimeout(async () => {
                            try {
                              const r = await fetch('/api/translate', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ text: val }),
                              })
                              const d = await r.json()
                              if (d.english && d.traditional) setCustomerNoteTranslations(d)
                            } catch {}
                            setTranslatingCustomerNote(false)
                          }, 800)
                        } else {
                          setTranslatingCustomerNote(false)
                        }
                      }}
                      className="w-full border border-emerald-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-300 resize-none bg-emerald-50 placeholder-emerald-300"
                      rows={3}
                    />
                    {translatingCustomerNote && (
                      <p className="text-xs text-gray-400 mt-1 animate-pulse">⏳ Translating...</p>
                    )}
                    {customerNoteTranslations && !translatingCustomerNote && (
                      <div className="mt-2 bg-white border border-emerald-100 rounded-xl px-3 py-2 space-y-1">
                        <p className="text-xs text-gray-500"><span className="font-medium text-gray-700">EN:</span> {customerNoteTranslations.english}</p>
                        <p className="text-xs text-gray-500"><span className="font-medium text-gray-700">繁:</span> {customerNoteTranslations.traditional}</p>
                        <p className="text-xs text-gray-500"><span className="font-medium text-gray-700">简:</span> {customerNoteTranslations.simplified}</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex gap-2 pt-2">
                  <button onClick={() => setQualityCheckAppt(null)} className="flex-1 px-4 py-2 text-gray-600 font-semibold rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors">Cancel</button>
                  <button onClick={submitQualityCheck} disabled={submittingQualityCheck} className="flex-1 px-4 py-2 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-semibold rounded-lg transition-colors">
                    {submittingQualityCheck ? '⏳ Completing...' : '✓ Ready for Pickup'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

    </div>
  )
}

// ── Appointment card ─────────────────────────────────────────────────────────
function ApptCard({
  appt,
  onAction,
  onAccept,
  onDecline,
  onTap,
  onReschedule,
  loadingId,
  showStart,
  showComplete,
  showConfirm,
  showAccept,
  showDateBadge,
  showNoShow,
  hideCancel,
  showReschedule,
  serviceLabels,
  assistFor,
}: {
  appt: Appointment
  onAction: (id: string, action: string) => void
  onAccept?: (appt: Appointment) => void
  onDecline?: (appt: Appointment) => void
  onTap?: (appt: Appointment) => void
  onReschedule?: (appt: Appointment) => void
  loadingId: string | null
  showStart?: boolean
  showComplete?: boolean
  showConfirm?: boolean
  showAccept?: boolean
  showDateBadge?: boolean
  showNoShow?: boolean
  hideCancel?: boolean
  showReschedule?: boolean
  serviceLabels?: Record<string, string>
  assistFor?: string
}) {
  const [showPhoto, setShowPhoto] = useState(false)
  const isLoading = loadingId === appt.id
  const hasActions = showStart || showComplete || showConfirm || showAccept || showNoShow || showReschedule

  return (
    <div className={`${assistFor ? 'bg-amber-100 border-l-4 border-l-amber-400' : 'bg-white'} rounded-2xl border shadow-sm overflow-hidden ${
      assistFor ? 'border-amber-300' : appt.grooming_status === 'incare' ? 'border-sky-200' : appt.status === 'pending' && appt.confirmed_at ? 'border-orange-300' : 'border-gray-100'
    }`}>
      <div className="flex">
        {/* Time column — left, standalone (only for Today tab; hidden when showing date badge) */}
        {!showDateBadge && (
          <div className="w-16 shrink-0 flex flex-col items-center justify-start pt-3 pb-3 px-1 ${assistFor ? 'bg-amber-50 border-r border-amber-200' : 'bg-gray-50 border-r border-gray-100'} gap-1">
            {/* Scheduled time */}
            <span className={`text-xs font-bold tabular-nums text-center leading-tight ${appt.grooming_status === 'incare' ? 'text-sky-600' : 'text-gray-500'}`}>
              {formatTime(appt.appointment_time).replace(' ', '\n')}
            </span>
            {/* Check-in time */}
            {appt.checked_in_at && (
              <span className="text-[10px] text-emerald-600 font-semibold text-center leading-tight" title="Checked in">
                in {new Date(appt.checked_in_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Los_Angeles' }).replace(' ', '\n')}
              </span>
            )}
            {/* Total grooming duration (start → finish) */}
            {appt.grooming_started_at && appt.grooming_finished_at && (() => {
              const t = Math.round((new Date(appt.grooming_finished_at).getTime() - new Date(appt.grooming_started_at).getTime()) / 60000)
              const h = Math.floor(t / 60), m = t % 60
              const label = h > 0 ? `${h}hr${m > 0 ? ` ${m}min` : ''}` : `${m}min`
              return (
                <span className="text-[10px] text-violet-600 font-bold text-center leading-tight" title="Grooming time">
                  ⏱{label}
                </span>
              )
            })()}
            {/* In progress — show elapsed since start */}
            {appt.grooming_started_at && !appt.grooming_finished_at && (() => {
              const t = Math.round((Date.now() - new Date(appt.grooming_started_at).getTime()) / 60000)
              const h = Math.floor(t / 60), m = t % 60
              const label = h > 0 ? `${h}hr${m > 0 ? ` ${m}min` : ''}` : `${m}min`
              return (
                <span className="text-[10px] text-sky-600 font-bold text-center leading-tight animate-pulse" title="Time since grooming started">
                  ⏱{label}
                </span>
              )
            })()}
          </div>
        )}

        <div className={`flex-1 flex items-start gap-3 p-3 ${onTap ? 'cursor-pointer active:bg-gray-50' : ''}`}
          onClick={() => onTap?.(appt)}>
          {/* Pet photo */}
          {appt.pets?.photo_url ? (
            <img src={appt.pets.photo_url} alt={appt.pets.name} onClick={e => { e.stopPropagation(); setShowPhoto(true) }} className="w-10 h-10 rounded-xl object-cover flex-shrink-0 mt-0.5 cursor-zoom-in" />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-sky-50 flex items-center justify-center flex-shrink-0 text-lg mt-0.5">🐾</div>
          )}

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              {/* Pet name bold */}
              <p className="font-bold text-gray-900 text-sm leading-tight">
                {appt.pets?.name ?? 'Unknown Pet'}
                {appt.payment_amount ? <span className="ml-1 inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-400 text-white text-[10px] font-bold leading-none">$</span> : null}
                {appt.is_new_client && <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-amber-400 text-white font-bold align-middle">⭐ First Visit</span>}
              </p>
              {/* Date badge (Upcoming tab only) or tap-to-view indicator */}
              {showDateBadge ? (
                <div className="flex flex-col items-end gap-0.5 flex-shrink-0">
                  <span className="text-xs bg-sky-50 text-sky-600 px-2 py-0.5 rounded-full font-medium">
                    {formatDate(appt.appointment_date)}
                  </span>
                  {appt.status === 'pending' && appt.confirmed_at && (
                    <span className="text-xs bg-orange-100 text-orange-600 px-2 py-0.5 rounded-full font-semibold">
                      🔄 Rescheduled
                    </span>
                  )}
                </div>
              ) : appt.status === 'pending' && appt.confirmed_at ? (
                <span className="text-xs bg-orange-100 text-orange-600 px-2 py-0.5 rounded-full font-semibold flex-shrink-0">
                  🔄 Rescheduled
                </span>
              ) : onTap ? (
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {assistFor && <span className="bg-amber-500 text-white text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap">🤝 ASSIST · {assistFor}</span>}
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 text-gray-300 flex-shrink-0 mt-0.5">
                    <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                  </svg>
                </div>
              ) : null}
            </div>
            {/* Owner name */}
            <p className="text-xs text-gray-400 mt-0.5">{appt.clients?.name}</p>

            {/* Service chip */}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                {(serviceLabels ?? SERVICE_LABELS)[appt.service] || appt.service}
              </span>
              {appt.pets?.breed && <span className="text-xs text-gray-400">{appt.pets.breed}</span>}
              {showComplete && (
                <span className="text-xs bg-sky-100 text-sky-700 px-2 py-0.5 rounded-full font-semibold">
                  ✂️ In Progress
                </span>
              )}
            </div>

            {/* Time under date badge (Upcoming tab) */}
            {showDateBadge && (
              <p className="text-xs text-gray-400 mt-1">{formatTime(appt.appointment_time)}</p>
            )}

            {/* Requested at — shown on pending acceptance cards */}
            {showAccept && appt.created_at && (
              <p className="text-xs text-gray-400 mt-1">📨 Requested {formatRequestedAt(appt.created_at)}</p>
            )}

            {/* Customer request from booking — shown right on the card so groomers don't miss it */}
            {appt.notes && appt.notes.trim() && (() => {
              const zh = (appt as unknown as { notes_chinese?: string | null }).notes_chinese
              return (
                <div className="mt-1.5 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-2 py-1.5">
                  <p className="font-bold text-amber-700 mb-0.5">📝 客人備註 Customer note</p>
                  <p className="whitespace-pre-wrap">{appt.notes}</p>
                  {zh && zh.trim() && zh.trim() !== appt.notes.trim() && (
                    <p className="whitespace-pre-wrap text-amber-800/80 mt-1 flex gap-1 items-start"><span className="inline-flex items-center justify-center w-4 h-4 rounded bg-red-500 text-white text-[10px] font-bold leading-none flex-shrink-0 mt-px">中</span><span>{zh}</span></p>
                  )}
                </div>
              )
            })()}

            {/* Notes chips (exclude add-on entries) */}
            {appt.notes_list && appt.notes_list.filter((n: {is_addon?: boolean}) => !n.is_addon).length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {appt.notes_list.filter((n: {is_addon?: boolean}) => !n.is_addon).slice(0, 3).map((note: {text?: string}, i: number) => (
                  <span key={i} className="text-xs bg-violet-50 text-violet-700 px-2 py-0.5 rounded-full border border-violet-100">
                    {(note.text ?? '').slice(0, 40)}{(note.text ?? '').length > 40 ? '…' : ''}
                  </span>
                ))}
              </div>
            )}

          {/* Completed: show payment */}
          {appt.status === 'completed' && (
            <div className="mt-1.5">
              {appt.payment_status === 'paid' ? (
                <span className="text-xs text-emerald-600 font-semibold">
                  {assistFor
                    ? `✓ Paid · Your share $${(((appt as unknown as { helper_earn?: { comm: number; tip: number } }).helper_earn?.comm || 0) + ((appt as unknown as { helper_earn?: { comm: number; tip: number } }).helper_earn?.tip || 0)).toFixed(2)}`
                    : <>✓ Paid{appt.payment_amount ? ` $${appt.payment_amount}` : ''}
                  {appt.tip_amount && parseFloat(appt.tip_amount) > 0 ? ` + $${appt.tip_amount} tip` : ' + $0 tip'}</>}
                </span>
              ) : appt.payment_status === 'cash_pending' ? (
                <span className="text-xs text-sky-500 font-medium">💵 Cash — pending collection</span>
              ) : null}
            </div>
          )}

          {/* Action buttons — single row */}
          {hasActions && (
            <div className="mt-3 flex gap-1.5 flex-wrap" onClick={e => e.stopPropagation()}>
              {showAccept && onAccept && (
                <button onClick={() => onAccept(appt)} disabled={isLoading}
                  className="flex-1 py-2 text-sm font-semibold rounded-xl bg-emerald-500 text-white disabled:opacity-50 active:bg-emerald-600 transition-colors shadow-sm">
                  {isLoading ? '…' : '✓ Accept'}
                </button>
              )}
              {showAccept && onDecline && (
                <button onClick={() => onDecline(appt)} disabled={isLoading}
                  className="px-4 py-2 text-sm font-semibold rounded-xl bg-red-50 text-red-500 border border-red-200 disabled:opacity-50 active:bg-red-100 transition-colors">
                  {isLoading ? '…' : 'Decline'}
                </button>
              )}
              {showConfirm && (
                <button onClick={() => onAction(appt.id, 'confirm')} disabled={isLoading}
                  className="flex-1 py-2 text-xs font-semibold rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 disabled:opacity-50 active:bg-emerald-100 transition-colors">
                  {isLoading ? '…' : '✓ Confirm'}
                </button>
              )}
              {showStart && (
                <button onClick={() => onAction(appt.id, 'start')} disabled={isLoading}
                  className="flex-1 py-2 text-xs font-semibold rounded-xl bg-sky-50 text-sky-700 border border-sky-200 disabled:opacity-50 active:bg-sky-100 transition-colors">
                  {isLoading ? '…' : '▶ Start'}
                </button>
              )}
              {showComplete && (
                <button onClick={() => onAction(appt.id, 'complete')} disabled={isLoading}
                  className="flex-1 py-2 text-xs font-semibold rounded-xl bg-emerald-500 text-white disabled:opacity-50 active:bg-emerald-600 transition-colors">
                  {isLoading ? '…' : '✓ Done'}
                </button>
              )}
              {showReschedule && onReschedule && (
                <button onClick={() => onReschedule(appt)} disabled={isLoading}
                  className="flex-1 py-2 text-xs font-semibold rounded-xl bg-amber-50 text-amber-700 border border-amber-200 disabled:opacity-50 active:bg-amber-100 transition-colors">
                  🔄 Reschedule
                </button>
              )}
              {showNoShow && !hideCancel && (
                <button onClick={() => onAction(appt.id, 'cancel-today')} disabled={isLoading}
                  className="flex-1 py-2 text-xs font-semibold rounded-xl bg-gray-100 text-gray-600 border border-gray-200 disabled:opacity-50 active:bg-gray-200 transition-colors">
                  {isLoading ? '…' : '✕ Cancel'}
                </button>
              )}
              {showNoShow && (
                <button onClick={() => onAction(appt.id, 'no-show')} disabled={isLoading}
                  className="flex-1 py-2 text-xs font-semibold rounded-xl bg-rose-50 text-rose-600 border border-rose-200 disabled:opacity-50 active:bg-rose-100 transition-colors">
                  {isLoading ? '…' : '👻 No Show'}
                </button>
              )}
            </div>
          )}
          </div>{/* end content */}
        </div>{/* end flex-1 + photo */}
      </div>{/* end outer flex */}
      {showPhoto && appt.pets?.photo_url && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-6" onClick={e => { e.stopPropagation(); setShowPhoto(false) }}>
          <div className="relative bg-white rounded-2xl p-2 shadow-2xl" style={{ width: 'min(300px, 80vw)' }}>
            <img src={appt.pets.photo_url} alt={appt.pets.name} className="w-full rounded-xl object-cover" style={{ maxHeight: '60vh' }} />
            <p className="text-center text-sm font-semibold text-gray-700 pt-2 pb-1">{appt.pets.name}</p>
            <button onClick={e => { e.stopPropagation(); setShowPhoto(false) }} aria-label="Close" className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-white text-gray-500 shadow text-lg leading-none">×</button>
          </div>
        </div>
      )}
    </div>
  )
}
