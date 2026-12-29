'use client'

// 回訪整理: one row per dog, so the weeks can be set quickly without opening every profile.
import { useMemo, useState } from 'react'
import { BATH_OPTIONS, GROOM_OPTIONS, apptsForPet, cycleText, fmtMD, fmtMoney, recallInfo, type RecallAppt, type RecallInfo, type SmsLang } from '@/lib/recall'
import { AutoTextSwitch, SMS_LANGS, StatusChip, sexFrame, type PetSettings } from '@/components/PetRecall'

type Pet = PetSettings & { id: string; name: string; breed: string | null; photo_url: string | null }
type Client = { name: string; phone: string; sms_consent?: boolean | null; sms_language?: string | null; recall_sms_enabled?: boolean | null; pets: Pet[]; appointments: RecallAppt[] }
type Row = { client: Client; pet: Pet; info: RecallInfo }
type View = 'unset' | 'soon' | 'overdue' | 'winback' | 'booked' | 'all'

const VIEWS: { key: View; label: string; empty: string }[] = [
  { key: 'unset', label: '待整理', empty: '全部整理完了 🎉' },
  { key: 'soon', label: '本週該回來', empty: '這 7 天沒有該回來的狗狗' },
  { key: 'overdue', label: '已逾期', empty: '沒有逾期的狗狗' },
  { key: 'winback', label: '挽回名單（60 天以上）', empty: '沒有需要挽回的客人' },
  { key: 'booked', label: '已預約', empty: '沒有已預約的狗狗' },
  { key: 'all', label: '全部', empty: '沒有資料' },
]
const PAGE = 50

function WeeksSelect({ label, value, options, onChange }: { label: string; value?: number | null; options: number[]; onChange: (w: number | null) => void }) {
  const opts = value && !options.includes(value) ? [...options, value].sort((a, b) => a - b) : options
  return (
    <select aria-label={label} value={value == null ? '' : String(value)} onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))}
      className={`w-28 h-10 border rounded-xl px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300 ${value == null ? 'border-violet-300 text-gray-500' : 'border-gray-200 text-gray-700'}`}>
      <option value="">請選擇</option>
      {opts.map(w => <option key={w} value={w}>{w} 週</option>)}
      <option value="0">不需要</option>
    </select>
  )
}

export default function RecallList({ clients, loading, ready, serviceName, onSavePet, onSaveLang, onSaveAuto, onOpenClient }: {
  clients: Client[]; loading: boolean; ready: boolean; serviceName: (id: string) => string
  onSavePet: (phone: string, petId: string, patch: PetSettings) => void
  onSaveLang: (phone: string, lang: SmsLang) => void
  onSaveAuto: (phone: string, on: boolean) => void
  onOpenClient: (phone: string, petId?: string) => void
}) {
  const [view, setView] = useState<View>('unset')
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE)
  // Dogs changed while on this view stay visible until the view changes, so rows don't jump away mid-edit.
  const [keep, setKeep] = useState<Set<string>>(new Set())

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = []
    for (const client of clients) {
      if (client.phone.replace(/\D/g, '') === '0000000000') continue // shared walk-in placeholder
      const byName = new Map<string, Row>()
      for (const pet of client.pets) {
        const appts = apptsForPet(pet, client.pets, client.appointments)
        const row = { client, pet, info: recallInfo(pet, appts, serviceName) }
        // Same dog saved twice under one owner → show it once, preferring the profile that has settings.
        const k = pet.name.trim().toLowerCase() || pet.id
        const prev = byName.get(k)
        if (!prev || (prev.info.status === 'unset' && row.info.status !== 'unset')) byName.set(k, row)
      }
      out.push(...Array.from(byName.values()))
    }
    return out.filter(r => r.info.status !== 'new')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients])

  const counts = useMemo(() => {
    const c: Record<View, number> = { unset: 0, soon: 0, overdue: 0, winback: 0, booked: 0, all: rows.length }
    rows.forEach(r => { if (r.info.status in c) c[r.info.status as View]++ })
    return c
  }, [rows])

  const q = search.trim().toLowerCase()
  const shown = rows
    .filter(r => view === 'all' || r.info.status === view || keep.has(r.pet.id))
    .filter(r => !q || r.pet.name.toLowerCase().includes(q) || (r.client.name || '').toLowerCase().includes(q) || r.client.phone.includes(q))
    .sort((a, b) => (view === 'overdue' || view === 'winback' || view === 'soon') && a.info.plan[0] && b.info.plan[0]
      ? a.info.plan[0].date.localeCompare(b.info.plan[0].date)
      : (b.info.lastVisit ?? '').localeCompare(a.info.lastVisit ?? ''))

  const save = (r: Row, patch: PetSettings) => { setKeep(prev => new Set(prev).add(r.pet.id)); onSavePet(r.client.phone, r.pet.id, patch) }
  const th = 'text-left text-xs font-semibold text-gray-500 px-3 py-3 whitespace-nowrap'

  return (
    <div>
      <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800">🔁 狗狗回訪整理</h2>
          <p className="text-sm text-gray-500 mt-0.5">每一行直接選，選完自動儲存。自動提醒預設全部關閉。</p>
        </div>
        {!loading && ready && <p role="status" className="text-sm font-bold text-emerald-700">已整理 {rows.length - counts.unset} / {rows.length} 隻</p>}
      </div>

      {!ready && !loading && (
        <div className="mb-4 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-sm">
          還差一步：請先在 Supabase 執行 <span className="font-mono text-xs">20261229_recall_settings.sql</span>，才能儲存設定。
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {VIEWS.map(v => (
          <button key={v.key} type="button" aria-pressed={view === v.key} onClick={() => { setView(v.key); setKeep(new Set()); setLimit(PAGE) }}
            className={`min-h-[40px] px-4 rounded-full text-sm font-semibold border ${view === v.key ? 'bg-sky-700 border-sky-700 text-white' : 'bg-white border-gray-200 text-gray-600 hover:border-sky-400'}`}>
            {v.label} {counts[v.key]}
          </button>
        ))}
        <input type="text" aria-label="搜尋" placeholder="🔍 狗狗、主人或電話" value={search} onChange={e => { setSearch(e.target.value); setLimit(PAGE) }}
          className="min-w-[200px] flex-1 max-w-xs border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300" />
      </div>

      {loading ? <p className="text-gray-400 text-sm">Loading...</p> : shown.length === 0 ? (
        <p className="text-gray-500 text-sm">{q ? '找不到符合的狗狗' : VIEWS.find(v => v.key === view)?.empty}</p>
      ) : (
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-x-auto">
          <table className="w-full min-w-[1110px]">
            <thead className="bg-gray-50 border-b border-gray-200"><tr>
              <th className={th}>狗狗 / 主人</th><th className={th}>上次到店</th><th className={th}>累計消費</th>
              <th className={th}>洗澡 Bath &amp; Brush</th><th className={th}>美容 Simply Cute</th><th className={th}>下次</th><th className={th}>簡訊語言</th><th className={th}>自動提醒</th><th className={th}>狀態</th>
            </tr></thead>
            <tbody>
              {shown.slice(0, limit).map(r => {
                const { client, pet, info } = r
                return (
                  <tr key={pet.id} className="border-b border-gray-100 last:border-b-0 align-top">
                    <td className="px-3 py-3">
                      <button type="button" onClick={() => onOpenClient(client.phone, pet.id)} title="打開客戶檔案" className="flex items-center gap-2.5 text-left group">
                        {pet.photo_url
                          ? <img src={pet.photo_url} alt="" className={`w-10 h-10 rounded-xl object-cover flex-shrink-0 ${sexFrame(pet.sex)}`} />
                          : <span aria-hidden="true" className={`w-10 h-10 rounded-xl bg-sky-100 flex items-center justify-center flex-shrink-0 ${sexFrame(pet.sex)}`}>🐶</span>}
                        <span className="min-w-0">
                          <span className="block text-sm font-bold text-gray-800 group-hover:text-sky-700">{pet.name}</span>
                          <span className="block text-xs text-gray-500">{[pet.breed, client.name].filter(Boolean).join(' · ')}</span>
                          {pet.booking_note && <span className="block text-xs text-amber-800 max-w-[220px]">📝 {pet.booking_note}</span>}
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-sm text-gray-700 whitespace-nowrap">{info.lastVisit ? fmtMD(info.lastVisit) : '—'}{info.avgWeeks !== null && <span className="block text-xs text-gray-500">平均每 {info.avgWeeks} 週</span>}</td>
                    <td className="px-3 py-3 text-sm font-bold text-gray-700 whitespace-nowrap">{fmtMoney(info.totalSpent)}<span className="block text-xs font-normal text-gray-500">{info.visits.length} 次</span></td>
                    <td className="px-3 py-3"><WeeksSelect label={`${pet.name} 洗澡週期`} value={pet.bath_weeks} options={BATH_OPTIONS} onChange={w => save(r, { bath_weeks: w })} /><span className="block text-xs text-gray-500 mt-1">目前：{cycleText(info.bathCycle)}</span></td>
                    <td className="px-3 py-3"><WeeksSelect label={`${pet.name} 美容週期`} value={pet.groom_weeks} options={GROOM_OPTIONS} onChange={w => save(r, { groom_weeks: w })} /><span className="block text-xs text-gray-500 mt-1">目前：{cycleText(info.groomCycle)}</span></td>
                    <td className="px-3 py-3 text-sm text-gray-700 whitespace-nowrap">{info.plan[0] ? <><span className="font-bold">{fmtMD(info.plan[0].date)}</span><span className="block text-xs text-gray-500">{info.plan[0].kind === 'groom' ? '✂️ 美容' : '🛁 洗澡'}</span></> : '—'}</td>
                    <td className="px-3 py-3">
                      <select aria-label={`${client.name} 簡訊語言`} value={client.sms_language ?? 'en'} onChange={e => onSaveLang(client.phone, e.target.value as SmsLang)}
                        className="w-28 h-10 border border-gray-200 rounded-xl px-2 text-sm text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-sky-300">
                        {SMS_LANGS.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
                      </select>
                      {!client.sms_consent && <span className="block text-xs text-rose-600 mt-1">未同意簡訊</span>}
                    </td>
                    <td className="px-3 py-4"><AutoTextSwitch on={!!client.recall_sms_enabled} optedIn={!!client.sms_consent} label={`${client.name} 自動提醒`} onChange={on => onSaveAuto(client.phone, on)} /></td>
                    <td className="px-3 py-3"><StatusChip info={info} />{(view === 'winback' || view === 'overdue') && <a href={`tel:${client.phone}`} className="block text-xs text-sky-700 underline mt-1.5 whitespace-nowrap">📞 {client.phone}</a>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {shown.length > limit && (
            <button type="button" onClick={() => setLimit(l => l + PAGE)} className="w-full py-3 text-sm font-semibold text-sky-700 hover:bg-sky-50">再顯示 {Math.min(PAGE, shown.length - limit)} 隻（還有 {shown.length - limit} 隻）</button>
          )}
        </div>
      )}
    </div>
  )
}
